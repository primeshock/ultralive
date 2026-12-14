const express = require('express');
const { TrackSource } = require('livekit-server-sdk');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireRole } = require('../middleware/requireRole');
const { checkStudentAccess } = require('../utils/checkStudentAccess');
const { canAccessClass } = require('../utils/classAccess');
const { COOKIE_NAME, verifyToken } = require('../utils/jwt');
const crypto = require('crypto');
const { createStudentToken, createStaffToken, ensureIngress, deleteIngress, roomName, roomService } = require('../services/livekit');
const { livekitEnabled, livekitWsUrl, cookieSecure } = require('../config/env');
const RoomSession = require('../models/RoomSession');
const SiteSettings = require('../models/SiteSettings');
const User = require('../models/User');
const { withLivekitSettings } = require('../utils/livekitSettings');
const { loadOrganizationContext } = require('../utils/organizationScope');
const { loadOrganizationPlan, isStudioAllowed } = require('../utils/orgPlan');
const { getClientIp } = require('../utils/clientIp');
const { setParticipantMeta, recordSessionJoin } = require('../utils/participantMeta');
const { buildDeviceIdentity, allocateDisplayName } = require('../utils/multiDevice');
const { markSessionActive, clearEmptySince } = require('../services/classLifecycle');
const { findStreamTarget, findScopedStreamTarget, canManageStreamTarget, isClassTarget, streamName } = require('../utils/streamTarget');

function isSecureRequest(req) {
  if (req?.secure) return true;
  const proto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  if (proto === 'http') return false;
  return cookieSecure;
}

const router = express.Router();

// Public status check — the frontend uses this to decide whether to even
// attempt a LiveKit connection before falling back to HLS.
router.get('/status', async (_req, res) => {
  const settings = await SiteSettings.get();
  res.json({ enabled: livekitEnabled, playbackMode: settings.playbackMode || 'auto', livekit: withLivekitSettings(settings).livekit });
});

// Either a real staff login (owner/admin) or a valid student room-session
// cookie can get a subscribe-only token. Staff never gets publish rights
// here — publishing is a separate, explicit endpoint below.
router.get('/token', async (req, res) => {
  if (!livekitEnabled) return res.status(503).json({ error: 'LiveKit فعال نیست.' });
  const channel = String(req.query.channel || '').toLowerCase();
  if (!/^[a-z0-9_]{3,24}$/.test(channel)) return res.status(400).json({ error: 'کلاس نامعتبر است.' });
  const target = await findStreamTarget(channel);
  if (!target) return res.status(404).json({ error: 'کلاس پیدا نشد.' });

  const ip = getClientIp(req);
  const userAgent = String(req.headers['user-agent'] || '').slice(0, 300);
  const siteSettings = await SiteSettings.get().catch(() => ({ allowMultipleDevices: false }));
  const allowMultipleDevices = Boolean(siteSettings?.allowMultipleDevices);
  const deviceCookieOpts = { httpOnly: true, sameSite: 'lax', secure: isSecureRequest(req), maxAge: 6 * 60 * 60 * 1000 };
  // If an explicit per-channel room_session_<channel> cookie exists (e.g. Guest or link join),
  // skip the global staff auth cookie so Guest mode never leaks Admin privileges from another tab.
  let hasExplicitRoomSession = false;
  if (req.cookies?.[`room_session_${channel}`]) {
    try {
      await checkStudentAccess(channel, req.cookies || {});
      hasExplicitRoomSession = true;
    } catch { /* invalid/expired room session */ }
  }
  const rawToken = hasExplicitRoomSession ? null : req.cookies?.[COOKIE_NAME];
  if (rawToken) {
    try {
      const payload = verifyToken(rawToken);
      const user = await User.findById(payload.sub);
      req.user = user;
      await new Promise((resolve, reject) => loadOrganizationContext(req, res, (error) => error ? reject(error) : resolve()));
      const canAccess = user && (isClassTarget(target)
        ? canManageStreamTarget(req, target)
        : user.role === 'owner' || (user.role === 'admin' && String(target.managedBy) === String(user._id)));
      if (user && canAccess) {
        const deviceId = req.cookies?.[`device_${channel}`] || crypto.randomUUID();
        if (allowMultipleDevices) res.cookie(`device_${channel}`, deviceId, deviceCookieOpts);
        const staffSubId = buildDeviceIdentity(user._id.toString(), deviceId, allowMultipleDevices);
        const fullStaffId = `staff:${staffSubId}`;
        const existingParticipants = allowMultipleDevices
          ? await roomService().listParticipants(roomName(channel)).catch(() => [])
          : [];
        const baseStaffName = user.displayName || user.username;
        const staffDisplayName = allowMultipleDevices
          ? allocateDisplayName({ channel, baseName: baseStaffName, identity: fullStaffId, existingParticipants })
          : baseStaffName;
        setParticipantMeta(channel, fullStaffId, {
          ip,
          isGuest: false,
          username: user.username,
          displayName: staffDisplayName,
          userAgent,
        });
        if (isClassTarget(target)) {
          await markSessionActive(channel).catch(() => {});
        }
        const participantToken = await createStaffToken({
          channel,
          identity: staffSubId,
          name: staffDisplayName,
          publish: target.mode === 'desktop',
        });
        return res.json({ serverUrl: livekitWsUrl, participantToken, roomName: roomName(channel), role: user.role });
      }
    } catch {
      /* not a valid staff login — fall through to the student check */
    }
  }

  if (await canAccessClass(channel, req.cookies || {})) {
    const presenterList = Array.isArray(target.settings?.presenters) ? target.settings.presenters : [];
    const presenterUsers = Array.isArray(target.presenterUserIds) ? target.presenterUserIds.map(String) : [];
    const allowAllMics = Boolean(target.settings?.allowAllMicrophones);
    const ALL_PUBLISH_SOURCES = [TrackSource.CAMERA, TrackSource.MICROPHONE, TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO];

    const issueForStudent = async ({ who, whoName, userId = null, isGuest = false, phone = '', username = '' }) => {
      const modService = require('../services/moderation');
      const activeBan = (await modService.active(channel, who, 'ban')) || (await modService.activeByIp(channel, ip, 'ban'));
      if (activeBan) {
        return res.status(403).json({ error: modService.formatBanMessage(activeBan) });
      }
      const baseFullIdentity = `student:${who}`;
      const deviceCookie = req.cookies?.[`device_${channel}`];
      const activeDeviceId = deviceCookie || crypto.randomUUID();
      const effectiveWho = (!isGuest && allowMultipleDevices) ? buildDeviceIdentity(who, activeDeviceId, true) : who;
      const fullIdentity = `student:${effectiveWho}`;
      const participants = await roomService().listParticipants(roomName(channel)).catch(() => []);
      const alreadyInRoom = participants.some((p) => p.identity === fullIdentity);

      // Room lock check: blocks new non-staff joins while locked
      if (target.settings?.roomLocked && !alreadyInRoom) {
        return res.status(423).json({ error: 'کلاس توسط مدیر قفل شده است و امکان ورود جدید وجود ندارد.' });
      }

      // Organization concurrent user cap check
      if (isClassTarget(target) && !alreadyInRoom) {
        const { plan } = await loadOrganizationPlan(target.organizationId);
        const activeCount = participants.filter((p) => !p.identity.startsWith('staff:') && !p.identity.startsWith('ingress:') && !p.identity.startsWith('monitor:')).length;
        if (activeCount >= plan.maxConcurrentUsers) {
          return res.status(409).json({ error: `ظرفیت همزمان کلاس در پلن این سازمان (${plan.maxConcurrentUsers} نفر) تکمیل شده است.` });
        }
      }

      // Single-device vs Multi-device enforcement for registered organization students
      if (userId) {
        if (!allowMultipleDevices) {
          const existingSession = await RoomSession.findOne({ channel, externalUserId: who });
          if (existingSession && existingSession.expiresAt > new Date()) {
            const sameDevice = deviceCookie && deviceCookie === existingSession.deviceId;
            if (!sameDevice && alreadyInRoom) {
              return res.status(409).json({ error: 'این حساب دانش‌آموز هم‌اکنون از یک دستگاه دیگر در کلاس فعال است.' });
            }
            existingSession.lastSeenAt = new Date();
            existingSession.ip = ip;
            if (!sameDevice) existingSession.deviceId = activeDeviceId;
            await existingSession.save().catch(() => {});
            res.cookie(`device_${channel}`, existingSession.deviceId, deviceCookieOpts);
          } else {
            await RoomSession.findOneAndUpdate(
              { channel, externalUserId: who },
              { displayName: whoName, isGuest: false, ip, userAgent, sessionId: crypto.randomUUID(), deviceId: activeDeviceId, lastSeenAt: new Date(), expiresAt: new Date(Date.now() + 6 * 60 * 60 * 1000) },
              { upsert: true }
            ).catch(() => {});
            res.cookie(`device_${channel}`, activeDeviceId, deviceCookieOpts);
          }
        } else {
          // Multi-device ON: track each device session independently using device-scoped externalUserId
          // (compatible with existing { channel, externalUserId } unique index without DB migration)
          await RoomSession.findOneAndUpdate(
            { channel, externalUserId: effectiveWho },
            { displayName: whoName, isGuest: false, ip, userAgent, sessionId: crypto.randomUUID(), deviceId: activeDeviceId, lastSeenAt: new Date(), expiresAt: new Date(Date.now() + 6 * 60 * 60 * 1000) },
            { upsert: true }
          ).catch(() => {});
          res.cookie(`device_${channel}`, activeDeviceId, deviceCookieOpts);
        }
      }

      // Server-side automatic display-name numbering when multi-device is enabled (or duplicate guest names)
      const effectiveName = (allowMultipleDevices || isGuest)
        ? allocateDisplayName({ channel, baseName: whoName, identity: fullIdentity, existingParticipants: participants })
        : whoName;

      const isPresenter = presenterList.includes(fullIdentity) || presenterList.includes(baseFullIdentity) || (userId && presenterUsers.includes(String(userId)));
      const canPublish = Boolean(isPresenter || allowAllMics);
      const canPublishSources = isPresenter ? ALL_PUBLISH_SOURCES : allowAllMics ? [TrackSource.MICROPHONE] : [];

      setParticipantMeta(channel, fullIdentity, { ip, phone, isGuest, username, displayName: effectiveName, userAgent });
      recordSessionJoin({ target, externalUserId: effectiveWho, userId, displayName: effectiveName, isGuest, phone, ip, userAgent }).catch(() => {});
      if (isClassTarget(target)) {
        clearEmptySince(channel).catch(() => {});
      }

      const participantToken = await createStudentToken({
        channel,
        identity: effectiveWho,
        name: effectiveName,
        interactive: true,
        canPublish,
        canPublishSources,
      });
      return res.json({ serverUrl: livekitWsUrl, participantToken, roomName: roomName(channel), role: 'student' });
    };

    try {
      const access = await checkStudentAccess(channel, req.cookies || {});
      return await issueForStudent({
        who: access.externalUserId,
        whoName: access.displayName,
        isGuest: Boolean(access.session?.isGuest),
        phone: access.session?.phone || '',
      });
    } catch {
      const guest = require('../utils/publicGuest').readGuest(req.cookies, channel);
      let who = `public:${guest?.id || require('crypto').randomBytes(6).toString('hex')}`;
      let whoName = guest?.name || 'مهمان';
      let userId = null;
      let isGuest = true;
      let username = '';
      try {
        const u = await User.findById(verifyToken(rawToken).sub);
        if (u) {
          who = `user-${u._id}`;
          whoName = u.displayName || u.username;
          userId = u._id;
          isGuest = false;
          username = u.username;
        }
      } catch { /* anonymous guest */ }
      return await issueForStudent({ who, whoName, userId, isGuest, username });
    }
  }
  return res.status(401).json({ error: 'برای ورود به کلاس احراز هویت لازم است.' });
});

router.get('/monitor-token/:token', async (req, res) => {
  if (!livekitEnabled) return res.status(503).json({ error: 'LiveKit فعال نیست.' });
  const monitor = await require('../models/MonitorLink').findOne({ token: req.params.token, active: true });
  if (!monitor) return res.status(404).json({ error: 'لینک مانیتور نامعتبر یا غیرفعال است.' });
  const target = await findStreamTarget(monitor.channel);
  if (!target) return res.status(404).json({ error: 'کلاس پیدا نشد.' });
  const channel = streamName(target);
  const participantToken = await createStudentToken({ channel, identity: `monitor:${monitor.token}`, name: `Monitor ${channel}` });
  res.json({ serverUrl: livekitWsUrl, participantToken, channel, roomName: roomName(channel) });
});

router.use(requireAuth, requireRole('owner', 'admin', 'SUPER_OWNER', 'ORGANIZATION_OWNER', 'ADMIN_L1', 'ADMIN_L2'));

router.post('/channels/:channel/ingress', async (req, res) => {
  const target = await findScopedStreamTarget(req, req.params.channel);
  if (!target || !canManageStreamTarget(req, target)) return res.status(404).json({ error: 'کلاس پیدا نشد.' });
  if (isClassTarget(target)) {
    const { plan } = await loadOrganizationPlan(target.organizationId);
    if (!isStudioAllowed(target, plan)) {
      return res.status(403).json({ error: 'حالت استودیویی برای این کلاس یا پلن سازمان فعال نیست.' });
    }
  }
  res.json(await ensureIngress(target));
});

router.delete('/channels/:channel/ingress', async (req, res) => {
  const target = await findScopedStreamTarget(req, req.params.channel);
  if (!target || !canManageStreamTarget(req, target)) return res.status(404).json({ error: 'کلاس پیدا نشد.' });
  await deleteIngress(target);
  res.status(204).end();
});

module.exports = router;
