const LiveSession = require('../models/LiveSession');
const Attendance = require('../models/Attendance');
const Student = require('../models/Student');
const { isClassTarget } = require('./streamTarget');

// Live in-memory metadata per room+identity (for instant 3-dot menu display of IP/phone/role)
const liveMeta = new Map(); // `${channel}:${identity}` -> { ip, phone, isGuest, username, displayName, joinedAt, userAgent }

function setParticipantMeta(channel, identity, meta) {
  const key = `${String(channel).toLowerCase()}:${identity}`;
  liveMeta.set(key, { ...(liveMeta.get(key) || {}), ...meta, updatedAt: Date.now() });
  if (liveMeta.size > 10000) {
    const oldest = [...liveMeta.entries()].sort((a, b) => a[1].updatedAt - b[1].updatedAt).slice(0, 2000);
    for (const [k] of oldest) liveMeta.delete(k);
  }
}

function getParticipantMeta(channel, identity) {
  return liveMeta.get(`${String(channel).toLowerCase()}:${identity}`) || null;
}

async function ensureActiveLiveSession(classDoc) {
  if (!classDoc || !isClassTarget(classDoc)) return null;
  let session = await LiveSession.findOne({ classId: classDoc._id, status: 'live' }).sort({ startedAt: -1 });
  if (!session) {
    session = await LiveSession.create({
      classId: classDoc._id,
      status: 'live',
      startedAt: new Date(),
      metadata: { mode: classDoc.mode || 'desktop' },
    });
  }
  return session;
}

async function recordSessionJoin({ target, externalUserId, userId = null, displayName = '', isGuest = false, phone = '', ip = '', userAgent = '' }) {
  if (!target || !isClassTarget(target)) return;
  try {
    const session = await ensureActiveLiveSession(target);
    if (!session) return;
    let studentId = null;
    if (userId) {
      const student = await Student.findOne({ userId, organizationId: target.organizationId }).select('_id phone');
      if (student) {
        studentId = student._id;
        if (!phone && student.phone) phone = student.phone;
      }
    }
    const existing = studentId
      ? await Attendance.findOne({ sessionId: session._id, studentId, leftAt: null })
      : await Attendance.findOne({ sessionId: session._id, externalUserId, leftAt: null });

    if (existing) {
      if (ip) existing.ip = ip;
      if (phone) existing.phone = phone;
      if (displayName) existing.displayName = displayName;
      if (userAgent) existing.userAgent = userAgent;
      await existing.save();
      return;
    }

    await Attendance.create({
      sessionId: session._id,
      studentId,
      externalUserId: String(externalUserId || ''),
      displayName: String(displayName || ''),
      isGuest: Boolean(isGuest),
      phone: String(phone || ''),
      ip: String(ip || ''),
      userAgent: String(userAgent || '').slice(0, 300),
      joinedAt: new Date(),
    });
  } catch { /* never block room join if attendance bookkeeping fails */ }
}

module.exports = {
  setParticipantMeta,
  getParticipantMeta,
  ensureActiveLiveSession,
  recordSessionJoin,
};
