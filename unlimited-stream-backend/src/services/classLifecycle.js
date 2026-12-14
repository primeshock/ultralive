const { DataPacket_Kind } = require('livekit-server-sdk');
const Class = require('../models/Class');
const { roomService, roomName } = require('./livekit');

const EMPTY_TIMEOUT_MS = 30 * 60 * 1000; // 30 consecutive minutes with 0 participants
const RECONCILE_INTERVAL_MS = 60 * 1000; // check every 60s

const endingChannels = new Set();
let watchdogTimer = null;

function isRealParticipant(identity = '') {
  const id = String(identity || '');
  if (!id) return false;
  return !id.startsWith('ingress:') && !id.startsWith('monitor:');
}

function isStaffIdentity(identity = '') {
  return String(identity || '').startsWith('staff:');
}

function evaluateEmptyTimeout(classDoc, nowMs = Date.now()) {
  if (!classDoc || !classDoc.sessionActive || !classDoc.emptySince) return false;
  const emptyAt = new Date(classDoc.emptySince).getTime();
  if (!Number.isFinite(emptyAt)) return false;
  return nowMs - emptyAt >= EMPTY_TIMEOUT_MS;
}

async function withEndLock(channel, fn) {
  const key = String(channel || '').toLowerCase();
  if (!key || endingChannels.has(key)) return false;
  endingChannels.add(key);
  try {
    await fn();
    return true;
  } finally {
    endingChannels.delete(key);
  }
}

async function broadcastSessionActive(channel, classStartedAt) {
  try {
    const payload = new TextEncoder().encode(JSON.stringify({
      type: 'session-active',
      active: true,
      classStartedAt: classStartedAt || Date.now(),
      serverNow: Date.now(),
    }));
    await roomService().sendData(roomName(channel), payload, DataPacket_Kind.RELIABLE, {
      topic: 'class',
      destinationIdentities: [],
    });
  } catch {
    // Room may not exist yet; state is persisted in DB and read on join.
  }
}

async function markSessionActive(channel) {
  const slug = String(channel || '').toLowerCase();
  if (!slug) return null;
  const now = new Date();
  const updated = await Class.findOneAndUpdate(
    { slug },
    {
      $set: { sessionActive: true, emptySince: null },
    },
    { new: true }
  ).catch(() => null);
  if (!updated) return null;
  if (!updated.sessionOpenedAt) {
    updated.sessionOpenedAt = now;
    await updated.save().catch(() => {});
  }
  const startedAtMs = new Date(updated.sessionOpenedAt).getTime();
  await broadcastSessionActive(slug, startedAtMs);
  return startedAtMs;
}

async function clearEmptySince(channel) {
  const slug = String(channel || '').toLowerCase();
  if (!slug) return;
  await Class.updateOne({ slug, sessionActive: true, emptySince: { $ne: null } }, { $set: { emptySince: null } }).catch(() => {});
}

async function onParticipantJoined(channel, identity) {
  const slug = String(channel || '').toLowerCase();
  if (!slug || !isRealParticipant(identity)) return;
  if (isStaffIdentity(identity)) {
    await markSessionActive(slug);
  } else {
    await clearEmptySince(slug);
  }
}

async function onParticipantLeft(channel) {
  const slug = String(channel || '').toLowerCase();
  if (!slug) return;
  try {
    const classDoc = await Class.findOne({ slug }).select('sessionActive emptySince');
    if (!classDoc || !classDoc.sessionActive) return;
    const participants = await roomService().listParticipants(roomName(slug)).catch(() => []);
    const realCount = participants.filter((p) => isRealParticipant(p.identity)).length;
    if (realCount === 0) {
      // Only set emptySince if it's currently null so repeated leave events never reset the 30m clock.
      await Class.updateOne({ slug, sessionActive: true, emptySince: null }, { $set: { emptySince: new Date() } }).catch(() => {});
    } else if (classDoc.emptySince) {
      await Class.updateOne({ slug, sessionActive: true }, { $set: { emptySince: null } }).catch(() => {});
    }
  } catch (err) {
    console.warn('[lifecycle] onParticipantLeft check failed:', err.message);
  }
}

async function reconcileActiveClasses(finishFn) {
  if (typeof finishFn !== 'function') return;
  const activeClasses = await Class.find({ sessionActive: true }).select('slug sessionActive emptySince').lean().catch(() => []);
  const nowMs = Date.now();
  for (const cls of activeClasses) {
    try {
      const participants = await roomService().listParticipants(roomName(cls.slug)).catch(() => []);
      const realCount = participants.filter((p) => isRealParticipant(p.identity)).length;
      if (realCount > 0) {
        if (cls.emptySince) {
          await Class.updateOne({ slug: cls.slug }, { $set: { emptySince: null } }).catch(() => {});
        }
        continue;
      }
      if (!cls.emptySince) {
        await Class.updateOne({ slug: cls.slug, sessionActive: true, emptySince: null }, { $set: { emptySince: new Date(nowMs) } }).catch(() => {});
        continue;
      }
      if (evaluateEmptyTimeout(cls, nowMs)) {
        await withEndLock(cls.slug, async () => {
          // Double-check live participant count right before terminating to eliminate join/leave race conditions.
          const latest = await roomService().listParticipants(roomName(cls.slug)).catch(() => []);
          if (latest.some((p) => isRealParticipant(p.identity))) {
            await Class.updateOne({ slug: cls.slug }, { $set: { emptySince: null } }).catch(() => {});
            return;
          }
          console.log(`[lifecycle] auto-ending empty classroom "${cls.slug}" after 30 minutes of inactivity`);
          await finishFn(cls.slug, null);
        });
      }
    } catch (err) {
      console.warn(`[lifecycle] reconcile failed for ${cls.slug}:`, err.message);
    }
  }
}

function startLifecycleWatchdog(finishFn) {
  if (watchdogTimer) return;
  watchdogTimer = setInterval(() => {
    reconcileActiveClasses(finishFn).catch(() => {});
  }, RECONCILE_INTERVAL_MS);
  if (typeof watchdogTimer.unref === 'function') watchdogTimer.unref();
}

module.exports = {
  EMPTY_TIMEOUT_MS,
  isRealParticipant,
  isStaffIdentity,
  evaluateEmptyTimeout,
  withEndLock,
  markSessionActive,
  clearEmptySince,
  onParticipantJoined,
  onParticipantLeft,
  reconcileActiveClasses,
  startLifecycleWatchdog,
};
