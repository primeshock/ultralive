const express = require('express');
const crypto = require('crypto');
const User = require('../models/User');
const RoomSession = require('../models/RoomSession');
const Moderation = require('../models/Moderation');
const AttendanceLog = require('../models/AttendanceLog');
const Organization = require('../models/Organization');
const { verifyWpToken, signRoomSession } = require('../utils/joinToken');
const Class = require('../models/Class');
const { findStreamTarget, streamName, isClassTarget } = require('../utils/streamTarget');
const { getClientIp } = require('../utils/clientIp');
const { isOrganizationActive } = require('../utils/orgPlan');
const { readGuest, writeGuest, cleanName, newGuestId } = require('../utils/publicGuest');
const { roomService, roomName } = require('../services/livekit');

const router = express.Router();
const SESSION_TTL_MS = 6 * 60 * 60 * 1000; // 6h

function normalizeDigits(value) {
  return String(value || '')
    .trim()
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
}

function isSecureRequest(req) {
  if (req?.secure) return true;
  const proto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  if (proto === 'http') return false;
  return require('../config/env').cookieSecure;
}

function sessionCookieOpts(req, maxAge) {
  const opts = { httpOnly: true, sameSite: 'lax', secure: isSecureRequest(req) };
  if (maxAge !== undefined) opts.maxAge = maxAge;
  return opts;
}

function isGuestOpen(target) {
  if (!target) return false;
  if (isClassTarget(target)) {
    const modes = Array.isArray(target.accessModes) ? target.accessModes : [];
    return Boolean(
      target.guestAccess ||
      target.accessMode === 'public' ||
      target.visibility === 'public' ||
      modes.includes('guest') ||
      modes.includes('public')
    );
  }
  return target.accessMode === 'public';
}

router.get('/join', async (req, res) => {
  let payload;
  try {
    payload = verifyWpToken(req.query.token);
  } catch {
    return res.status(401).send('لینک نامعتبر یا منقضی شده است.');
  }

  const channel = String(payload.channel || '').toLowerCase();
  const target = await findStreamTarget(channel);
  if (!target) return res.status(404).send('کلاس پیدا نشد.');

  const ip = getClientIp(req);
  const modService = require('../services/moderation');
  const ban = (await modService.active(channel, payload.userId, 'ban')) || (await modService.activeByIp(channel, ip, 'ban'));
  if (Moderation.isActive(ban)) {
    return res.status(403).send(modService.formatBanMessage(ban));
  }

  const userAgent = String(req.headers['user-agent'] || '').slice(0, 300);
  const deviceCookie = req.cookies?.[`device_${channel}`];
  const SiteSettings = require('../models/SiteSettings');
  const { buildDeviceIdentity } = require('../utils/multiDevice');
  const siteSettings = await SiteSettings.get().catch(() => ({ allowMultipleDevices: false }));
  const allowMultipleDevices = Boolean(siteSettings?.allowMultipleDevices);
  const activeDeviceId = deviceCookie || crypto.randomUUID();
  const effectiveExternalUserId = allowMultipleDevices
    ? buildDeviceIdentity(payload.userId, activeDeviceId, true)
    : payload.userId;
  const existing = await RoomSession.findOne({ channel, externalUserId: effectiveExternalUserId });

  if (existing) {
    const stillValid = existing.expiresAt > new Date();
    const sameDevice = deviceCookie && deviceCookie === existing.deviceId;

    if (!allowMultipleDevices && stillValid && !sameDevice) {
      return res.status(409).send('این حساب هم‌اکنون از یک دستگاه دیگر در این کلاس فعال است.');
    }
    if (stillValid && sameDevice) {
      existing.expiresAt = new Date(Date.now() + SESSION_TTL_MS);
      if (ip) existing.ip = ip;
      if (userAgent) existing.userAgent = userAgent;
      await existing.save();
      return issueCookiesAndRedirect(req, res, channel, existing);
    }
    await existing.deleteOne();
  }

  const session = await RoomSession.create({
    channel,
    externalUserId: effectiveExternalUserId,
    displayName: payload.displayName || '',
    isGuest: false,
    ip,
    userAgent,
    sessionId: crypto.randomUUID(),
    deviceId: activeDeviceId,
    expiresAt: new Date(Date.now() + SESSION_TTL_MS),
  });

  issueCookiesAndRedirect(req, res, channel, session);
  AttendanceLog.create({
    channel,
    externalUserId: payload.userId,
    displayName: payload.displayName || '',
    isGuest: false,
    ip,
    userAgent,
  }).catch(() => {});
});

// Legacy public token redirect -> sends user directly to the unified class entry page.
router.get('/public/:token', async (req, res) => {
  const token = req.params.token;
  const [classDoc, teacher] = await Promise.all([
    Class.findOne({ publicAccessToken: token }).select('+publicAccessToken'),
    User.findOne({ publicAccessToken: token, role: 'teacher' }).select('+publicAccessToken'),
  ]);
  const target = classDoc || teacher;
  if (!target || !isGuestOpen(target)) return res.status(404).send('لینک همگانی نامعتبر یا غیرفعال است.');
  const channel = streamName(target);
  res.redirect(`/channel/${channel}`);
});

// Unified guest status check (works for both RoomSession guests and legacy public-link guests)
// Per-channel room_session_<channel> takes strict precedence over the global auth cookie so joining
// a class as a Guest in a browser logged into another class/admin tab never leaks Admin roles.
async function resolveGuestInfo(req, channel) {
  const target = await findStreamTarget(channel);
  const allowGuestRename = target ? target.allowGuestRename !== false : true;
  if (req.cookies?.[`room_session_${channel}`]) {
    try {
      const access = await require('../utils/checkStudentAccess').checkStudentAccess(channel, req.cookies || {});
      if (access.session?.isGuest) {
        return { guest: true, allowed: true, name: access.displayName || '', session: access.session, allowGuestRename };
      }
      return { guest: false, allowed: true, name: access.displayName || '', allowGuestRename };
    } catch { /* stale/invalid room session cookie — fall through */ }
  }

  const { COOKIE_NAME, verifyToken } = require('../utils/jwt');
  try {
    if (req.cookies?.[COOKIE_NAME] && verifyToken(req.cookies[COOKIE_NAME])) {
      return { guest: false, allowed: true, name: '', allowGuestRename };
    }
  } catch { /* not logged in */ }

  if (await require('../utils/classAccess').canAccessClass(channel, req.cookies || {})) {
    const legacyGuest = readGuest(req.cookies, channel);
    return { guest: true, allowed: true, name: legacyGuest?.name || '', legacy: true, allowGuestRename };
  }
  return { guest: false, allowed: false, name: '', allowGuestRename };
}

router.get('/public-guest/:channel', async (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  const channel = String(req.params.channel || '').toLowerCase();
  const info = await resolveGuestInfo(req, channel);
  res.json({ guest: info.guest, name: info.name, allowGuestRename: info.allowGuestRename });
});

async function handleGuestRename(req, res) {
  const channel = String(req.params.channel || '').toLowerCase();
  const info = await resolveGuestInfo(req, channel);
  if (!info.allowed) return res.status(403).json({ error: 'دسترسی ندارید.' });
  if (!info.guest) return res.status(400).json({ error: 'این بخش فقط برای مهمانان فعال است.' });
  if (!info.allowGuestRename) return res.status(403).json({ error: 'تغییر نام مهمان توسط مدیر کلاس غیرفعال شده است.' });
  const name = cleanName(req.body?.name);
  if (name.length < 2) return res.status(400).json({ error: 'نام باید حداقل ۲ حرف باشد.' });

  if (info.session) {
    info.session.displayName = name;
    await info.session.save();
    await roomService().updateParticipant(roomName(channel), `student:${info.session.externalUserId}`, undefined, undefined, name).catch(() => {});
  } else {
    const current = readGuest(req.cookies, channel);
    const id = current?.id || newGuestId();
    writeGuest(res, channel, { id, name });
    await roomService().updateParticipant(roomName(channel), `student:public:${id}`, undefined, undefined, name).catch(() => {});
  }
  res.json({ ok: true, name });
}

router.post('/public-guest/:channel', handleGuestRename);
router.patch('/guest-name/:channel', handleGuestRename);

router.get('/access/:channel', async (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  const { canAccessClass } = require('../utils/classAccess');
  const channel = String(req.params.channel || '').toLowerCase();
  const target = await findStreamTarget(channel);
  if (!target) return res.status(404).json({ error: 'کلاس پیدا نشد.' });

  let orgName = '';
  if (target.organizationId) {
    const org = await Organization.findById(target.organizationId).select('name status plan');
    if (org && !isOrganizationActive(org)) {
      return res.status(403).json({ error: 'اشتراک این سازمان غیرفعال یا منقضی شده است.' });
    }
    orgName = org?.name || '';
  }

  const guestAccess = isGuestOpen(target);
  const allowed = await canAccessClass(channel, req.cookies || {});

  // Compute server-authoritative role for THIS specific classroom so the frontend never guesses
  // staff/presenter privileges from a global User.role.
  let isStaff = false;
  let isPresenter = false;
  let classRole = null;
  let hasExplicitGuestSession = false;
  if (req.cookies?.[`room_session_${channel}`]) {
    try {
      const access = await require('../utils/checkStudentAccess').checkStudentAccess(channel, req.cookies || {});
      if (access.session?.isGuest) hasExplicitGuestSession = true;
    } catch { /* ignore */ }
  }
  if (!hasExplicitGuestSession && req.cookies?.[require('../utils/jwt').COOKIE_NAME]) {
    try {
      const { COOKIE_NAME, verifyToken } = require('../utils/jwt');
      const { resolveClassRole } = require('../utils/rbac');
      const payload = verifyToken(req.cookies[COOKIE_NAME]);
      const user = await User.findById(payload.sub).select('role organizationId status');
      if (user) {
        const resolved = resolveClassRole(user, target);
        isStaff = resolved.isStaff;
        isPresenter = resolved.isPresenter;
        classRole = resolved.classRole;
      }
    } catch { /* not logged in */ }
  }

  res.json({
    allowed,
    isStaff,
    isPresenter,
    classRole,
    loginAllowed: true,
    guestAccess,
    guestAllowed: guestAccess,
    roomLocked: Boolean(target.settings?.roomLocked),
    requireGuestPhone: Boolean(target.requireGuestPhone),
    allowGuestRename: target.allowGuestRename !== false,
    classTitle: target.title || target.displayName || channel,
    organizationName: orgName,
  });
});

// Unified Guest Join: always requires displayName; phone is optional or mandatory based on class setting.
// DisplayName is shown in class; phone is stored privately in DB for staff/admin only.
router.post('/guest/:channel', async (req, res) => {
  const channel = String(req.params.channel || '').toLowerCase();
  const target = await findStreamTarget(channel);
  if (!target || !isGuestOpen(target)) {
    return res.status(403).json({ error: 'ورود مهمان برای این کلاس فعال نیست.' });
  }
  if (target.settings?.roomLocked) {
    return res.status(423).json({ error: 'کلاس توسط مدیر قفل شده است و امکان ورود مهمان جدید وجود ندارد.' });
  }
  if (target.organizationId) {
    const org = await Organization.findById(target.organizationId).select('status plan');
    if (org && !isOrganizationActive(org)) {
      return res.status(403).json({ error: 'اشتراک این سازمان غیرفعال یا منقضی شده است.' });
    }
  }

  const displayName = cleanName(req.body?.displayName || req.body?.name);
  if (displayName.length < 2) {
    return res.status(400).json({ error: 'نام نمایشی باید حداقل ۲ حرف باشد.' });
  }

  const rawPhone = normalizeDigits(req.body?.phone);
  if (target.requireGuestPhone) {
    if (!/^09\d{9}$/.test(rawPhone)) {
      return res.status(400).json({ error: 'شماره موبایل معتبر ۱۱ رقمی (شروع با ۰۹) برای ورود مهمان الزامی است.' });
    }
  } else if (rawPhone && !/^09\d{9}$/.test(rawPhone)) {
    return res.status(400).json({ error: 'فرمت شماره موبایل نامعتبر است (۱۱ رقم و شروع با ۰۹).' });
  }

  const ip = getClientIp(req);
  const modService = require('../services/moderation');
  const ipBan = await modService.activeByIp(channel, ip, 'ban');
  if (Moderation.isActive(ipBan)) {
    return res.status(403).json({ error: modService.formatBanMessage(ipBan) });
  }
  const userAgent = String(req.headers['user-agent'] || '').slice(0, 300);
  const externalUserId = `guest-${crypto.randomBytes(12).toString('hex')}`;
  const deviceId = crypto.randomUUID();
  const session = await RoomSession.create({
    channel,
    externalUserId,
    displayName,
    phone: rawPhone,
    isGuest: true,
    ip,
    userAgent,
    sessionId: crypto.randomUUID(),
    deviceId,
    expiresAt: new Date(Date.now() + SESSION_TTL_MS),
  });

  AttendanceLog.create({
    channel,
    externalUserId,
    displayName,
    phone: rawPhone,
    isGuest: true,
    ip,
    userAgent,
  }).catch(() => {});

  const cookieOpts = sessionCookieOpts(req, SESSION_TTL_MS);
  res.cookie(`device_${channel}`, deviceId, cookieOpts);
  res.cookie(`room_session_${channel}`, signRoomSession({ channel, externalUserId, sessionId: session.sessionId, deviceId }), cookieOpts);
  res.json({ ok: true, channel, displayName });
});

router.post('/leave/:channel', async (req, res) => {
  const channel = String(req.params.channel || '').toLowerCase();
  const rawRoomCookie = req.cookies?.[`room_session_${channel}`];
  if (rawRoomCookie) {
    try {
      const { verifyRoomSession } = require('../utils/joinToken');
      const payload = verifyRoomSession(rawRoomCookie);
      if (payload?.sessionId) {
        await RoomSession.deleteOne({ channel, sessionId: payload.sessionId });
      }
    } catch { /* ignore invalid cookie */ }
  }
  const cookieOpts = sessionCookieOpts(req);
  res.clearCookie(`room_session_${channel}`, cookieOpts);
  res.clearCookie(`public_guest_${channel}`, cookieOpts);
  res.json({ ok: true });
});

function issueCookiesAndRedirect(req, res, channel, session) {
  const token = signRoomSession({
    channel,
    externalUserId: session.externalUserId,
    sessionId: session.sessionId,
    deviceId: session.deviceId,
  });

  const cookieOpts = sessionCookieOpts(req, SESSION_TTL_MS);
  res.cookie(`device_${channel}`, session.deviceId, cookieOpts);
  res.cookie(`room_session_${channel}`, token, cookieOpts);
  res.redirect(`/channel/${channel}?joined=1`);
}

module.exports = router;
