const { DataPacket_Kind } = require('livekit-server-sdk');
const Moderation = require('../models/Moderation');
const RoomSession = require('../models/RoomSession');
const Student = require('../models/Student');
const User = require('../models/User');
const { findStreamTarget, streamName, isClassTarget } = require('../utils/streamTarget');
const { getParticipantMeta } = require('../utils/participantMeta');

function targetFilter(target) {
  const channels = [...new Set([streamName(target), target.channel].filter(Boolean))];
  const alternatives = [{ channel: { $in: channels } }];
  if (isClassTarget(target)) alternatives.push({ classId: target._id });
  return { $or: alternatives };
}

function formatBanMessage(ban) {
  if (!ban) return 'شما از این کلاس مسدود شده‌اید.';
  if (ban.scope === 'timed' && ban.expiresAt) {
    const mins = Math.max(1, Math.ceil((new Date(ban.expiresAt).getTime() - Date.now()) / 60000));
    return `شما به مدت ${mins} دقیقه از این کلاس مسدود شده‌اید.`;
  }
  return 'شما به‌صورت دائم از این کلاس مسدود شده‌اید.';
}

async function resolveStudent(target, identity) {
  const organizationId = target.organizationId || null;
  let student = await Student.findOne({ organizationId, externalId: String(identity) });
  if (!student) {
    const user = await User.findOne({ organizationId, username: String(identity) }).select('_id');
    if (user) student = await Student.findOne({ organizationId, userId: user._id });
  }
  return student;
}

async function list(target) {
  const now = new Date();
  const rows = await Moderation.find({
    $and: [
      targetFilter(target),
      { $or: [{ scope: 'permanent' }, { scope: 'timed', expiresAt: { $gt: now } }] },
    ],
  }).sort({ createdAt: -1 }).populate('studentId', 'externalId name').lean();
  for (const row of rows) {
    const student = row.studentId || await resolveStudent(target, row.externalUserId);
    row.identities = [row.externalUserId];
    if (student) {
      row.studentId = student;
      row.externalUserId = student.externalId;
      if (!row.displayName && student.name) row.displayName = student.name;
      row.identities.push(student.externalId);
      const fullStudent = student.userId ? student : await Student.findById(student._id).select('userId');
      if (fullStudent?.userId) {
        const user = await User.findById(fullStudent.userId).select('username');
        if (user) row.identities.push(user.username);
      }
    }
  }
  return rows;
}

async function restrict(target, identity, payload, actor) {
  const channel = streamName(target);
  const student = await resolveStudent(target, identity);
  const externalUserId = student?.externalId || String(identity);
  const lkIdentity = externalUserId.startsWith('student:') ? externalUserId : `student:${externalUserId}`;
  const meta = getParticipantMeta(channel, lkIdentity) || {};
  const session = await RoomSession.findOne({ channel, externalUserId }).lean().catch(() => null);
  const ip = String(payload.ip || meta.ip || session?.ip || '').trim();
  const displayName = String(payload.displayName || meta.displayName || session?.displayName || student?.name || externalUserId).trim();
  const durationMinutes = payload.scope === 'timed' ? Math.max(1, Number(payload.minutes) || 10) : null;
  const expiresAt = durationMinutes ? new Date(Date.now() + durationMinutes * 60000) : null;

  const doc = await Moderation.create({
    channel,
    classId: isClassTarget(target) ? target._id : undefined,
    studentId: student?._id,
    externalUserId,
    displayName,
    ip,
    type: payload.type,
    scope: payload.scope,
    expiresAt,
    reason: String(payload.reason || '').trim(),
    createdBy: String(actor),
  });

  if (payload.type === 'ban') {
    await RoomSession.deleteMany({ channel, externalUserId }).catch(() => {});
    // Broadcast immediate ejection notice over LiveKit data channel before removing participant
    try {
      const { roomService, roomName } = require('./livekit');
      const data = new TextEncoder().encode(JSON.stringify({
        type: 'kicked',
        banned: true,
        scope: payload.scope,
        durationMinutes,
        expiresAt: expiresAt ? expiresAt.toISOString() : null,
      }));
      await roomService().sendData(roomName(channel), data, DataPacket_Kind.RELIABLE, {
        destinationIdentities: [lkIdentity],
        topic: 'class',
      }).catch(() => {});
    } catch { /* livekit may be disabled */ }

    require('./chat').disconnectModeratedUser(channel, externalUserId);
    require('./livekit').disconnectStudent(channel, externalUserId).catch((error) => {
      if (!/not found|does not exist|no room/i.test(String(error.message || error))) {
        console.error('[moderation] disconnect failed', error.message);
      }
    });
  }
  return doc.populate('studentId', 'externalId name');
}

async function remove(target, doc) {
  const student = await resolveStudent(target, doc.externalUserId);
  const identities = [doc.externalUserId, student?.externalId].filter(Boolean);
  if (student?.userId) {
    const user = await User.findById(student.userId).select('username');
    if (user) identities.push(user.username);
  }
  const matchers = [
    { externalUserId: { $in: identities } },
    ...(student ? [{ studentId: student._id }] : []),
    ...(doc.ip ? [{ ip: doc.ip }] : []),
  ];
  // Remove all duplicate restrictions of this type (including IP match), so an older row cannot reappear.
  await Moderation.deleteMany({ $and: [targetFilter(target), { type: doc.type }, { $or: matchers }] });
}

async function active(channel, identity, type) {
  const target = await findStreamTarget(channel);
  if (!target) return null;
  const student = await resolveStudent(target, identity);
  const identities = [String(identity), student?.externalId].filter(Boolean);
  if (student?.userId) {
    const user = await User.findById(student.userId).select('username');
    if (user) identities.push(user.username);
  }
  return Moderation.findOne({
    $and: [
      targetFilter(target),
      { type },
      { $or: [{ externalUserId: { $in: identities } }, ...(student ? [{ studentId: student._id }] : [])] },
      { $or: [{ scope: 'permanent' }, { scope: 'timed', expiresAt: { $gt: new Date() } }] },
    ],
  });
}

async function activeByIp(channel, ip, type = 'ban') {
  const cleanIp = String(ip || '').trim();
  if (!cleanIp) return null;
  const target = await findStreamTarget(channel);
  if (!target) return null;
  return Moderation.findOne({
    $and: [
      targetFilter(target),
      { type, ip: cleanIp },
      { $or: [{ scope: 'permanent' }, { scope: 'timed', expiresAt: { $gt: new Date() } }] },
    ],
  });
}

module.exports = { targetFilter, list, restrict, remove, active, activeByIp, formatBanMessage };
