const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const mongoose = require('mongoose');
const { TrackSource, DataPacket_Kind, EgressClient, EncodedFileOutput, EncodedFileType } = require('livekit-server-sdk');
const Recording = require('../models/Recording');
const { COOKIE_NAME, verifyToken } = require('../utils/jwt');
const User = require('../models/User');
const ClassFile = require('../models/ClassFile');
const ClassBoard = require('../models/ClassBoard');
const { Poll } = require('../models/Poll');
const { clearChat } = require('../services/chat');
const Class = require('../models/Class');
const LiveSession = require('../models/LiveSession');
const { canAccessClass } = require('../utils/classAccess');
const { checkStudentAccess } = require('../utils/checkStudentAccess');
const RoomSession = require('../models/RoomSession');
const { loadOrganizationContext } = require('../utils/organizationScope');
const { loadOrganizationPlan, isStudioAllowed } = require('../utils/orgPlan');
const { getParticipantMeta, setParticipantMeta } = require('../utils/participantMeta');
const { cleanName } = require('../utils/publicGuest');
const { findStreamTarget, canManageStreamTarget, isClassTarget } = require('../utils/streamTarget');
const { roomService, roomName } = require('../services/livekit');
const { markSessionActive, withEndLock, startLifecycleWatchdog } = require('../services/classLifecycle');
const { corsOrigin, livekitUrl, livekitApiKey, livekitApiSecret, recordingsDir } = require('../config/env');

const router = express.Router();
const FILES_ROOT = path.join(process.cwd(), 'media', 'class-files');
const MAX_FILE_BYTES = 200 * 1024 * 1024;
const INLINE_MIME = /^(application\/pdf|image\/(png|jpe?g|gif|webp|avif)|video\/(mp4|webm|ogg)|audio\/(mpeg|mp3|ogg|wav|webm|aac|mp4|x-m4a))$/;
const ALLOWED_MIME = /^(application\/pdf|image\/|video\/|audio\/|application\/vnd\.(ms-|openxmlformats)|application\/(msword|zip)|text\/plain)/;
const SOURCE = {
  microphone: TrackSource.MICROPHONE,
  camera: TrackSource.CAMERA,
  screen: TrackSource.SCREEN_SHARE,
  screen_audio: TrackSource.SCREEN_SHARE_AUDIO,
};

// ---- shared helpers ------------------------------------------------------
async function loadTarget(req, res, next) {
  const channel = String(req.params.channel || '').toLowerCase();
  if (!/^[a-z0-9_]{3,24}$/.test(channel)) return res.status(400).json({ error: 'کلاس نامعتبر است.' });
  const target = await findStreamTarget(channel);
  if (!target) return res.status(404).json({ error: 'کلاس پیدا نشد.' });
  req.channel = channel;
  req.target = target;
  req.isStaff = false;
  req.classRole = null;
  let resolvedRole = null;
  let hasExplicitRoomSession = false;
  if (req.cookies?.[`room_session_${channel}`]) {
    try {
      await checkStudentAccess(channel, req.cookies || {});
      hasExplicitRoomSession = true;
    } catch { /* stale/invalid room session */ }
  }
  if (!hasExplicitRoomSession) {
    try {
      const token = req.cookies?.[COOKIE_NAME];
      if (token) {
        const user = await User.findById(verifyToken(token).sub);
        if (user && user.status !== 'DISABLED') {
          req.user = user;
          await new Promise((resolve, reject) => loadOrganizationContext(req, res, (e) => (e ? reject(e) : resolve())));
          const { resolveClassRole } = require('../utils/rbac');
          resolvedRole = resolveClassRole(user, target, { orgContext: req.organizationContext || null });
          req.isStaff = resolvedRole.isStaff;
          req.classRole = resolvedRole.classRole;
        }
      }
    } catch { /* not a staff login */ }
  }
  req.identity = await resolveIdentity(req);
  const { stripDeviceSuffix } = require('../utils/multiDevice');
  const baseId = req.identity ? stripDeviceSuffix(req.identity) : null;
  const presenters = target.settings?.presenters || [];
  req.isPresenter = Boolean(
    resolvedRole?.isPresenter ||
    (req.identity && (presenters.includes(req.identity) || (baseId && presenters.includes(baseId))))
  );
  next();
}

// Must match the identities issued in routes/livekit.routes.js (token endpoint).
async function resolveIdentity(req) {
  const SiteSettings = require('../models/SiteSettings');
  const { buildDeviceIdentity } = require('../utils/multiDevice');
  const settings = await SiteSettings.get().catch(() => ({ allowMultipleDevices: false }));
  const multi = Boolean(settings?.allowMultipleDevices);
  const deviceCookie = req.cookies?.[`device_${req.channel}`];
  if (req.isStaff && req.user) {
    const sub = multi && deviceCookie ? buildDeviceIdentity(req.user._id.toString(), deviceCookie, true) : req.user._id.toString();
    return `staff:${sub}`;
  }
  try {
    const access = await checkStudentAccess(req.channel, req.cookies || {});
    const who = !access.session?.isGuest && multi && deviceCookie
      ? buildDeviceIdentity(access.externalUserId, deviceCookie, true)
      : access.externalUserId;
    return `student:${who}`;
  } catch { /* not a room-session student */ }
  if (req.user) {
    const who = multi && deviceCookie ? buildDeviceIdentity(`user-${req.user._id}`, deviceCookie, true) : `user-${req.user._id}`;
    return `student:${who}`;
  }
  const guest = require('../utils/publicGuest').readGuest(req.cookies, req.channel);
  return guest ? `student:public:${guest.id}` : null;
}

const requireViewer = async (req, res, next) => {
  if (req.isStaff || (await canAccessClass(req.channel, req.cookies || {}))) return next();
  res.status(401).json({ error: 'دسترسی ندارید.' });
};
const requireManager = (req, res, next) => (req.isStaff || req.isPresenter ? next() : res.status(403).json({ error: 'دسترسی ندارید.' }));
const requireStaff = (req, res, next) => (req.isStaff ? next() : res.status(403).json({ error: 'فقط مدیر کلاس مجاز است.' }));
const requireClass = (req, res, next) => (isClassTarget(req.target) ? next() : res.status(400).json({ error: 'این قابلیت فقط برای کلاس‌ها فعال است.' }));

async function broadcast(channel, message, identities) {
  const payload = new TextEncoder().encode(JSON.stringify(message));
  await roomService().sendData(roomName(channel), payload, DataPacket_Kind.RELIABLE, {
    topic: 'class',
    destinationIdentities: identities || [],
  }).catch((err) => console.warn('[meeting] sendData failed:', err.message));
}

function fileView(channel, file) {
  return { id: file._id, studentVisible: Boolean(file.studentVisible), name: file.name, mime: file.mime, size: file.size, url: `/api/meeting/${channel}/files/${file._id}`, inline: INLINE_MIME.test(file.mime), createdAt: file.createdAt };
}

function meetingSettings(target) {
  const s = target.settings || {};
  return {
    showParticipantsToStudents: s.showParticipantsToStudents !== false,
    studentsMayRaiseHand: s.studentsMayRaiseHand !== false,
    allowAllMicrophones: Boolean(s.allowAllMicrophones),
    roomLocked: Boolean(s.roomLocked),
    reactionsEnabled: s.reactionsEnabled !== false,
    allowGuestRename: target.allowGuestRename !== false,
    stage: { content: s.stage?.content || null, boardOpen: Boolean(s.stage?.boardOpen), page: s.stage?.page || 1, boardPage: s.stage?.boardPage || 1, media: s.stage?.media || null },
  };
}

// ---- state & settings ----------------------------------------------------
router.get('/:channel/state', loadTarget, requireViewer, async (req, res) => {
  const manager = req.isStaff || req.isPresenter;
  if (req.isStaff && isClassTarget(req.target) && (!req.target.sessionActive || !req.target.sessionOpenedAt)) {
    const startedAtMs = await markSessionActive(req.channel).catch(() => null);
    req.target.sessionActive = true;
    if (startedAtMs && !req.target.sessionOpenedAt) req.target.sessionOpenedAt = new Date(startedAtMs);
  }
  const [files, activeRecording, planInfo] = await Promise.all([
    isClassTarget(req.target) ? ClassFile.find({ classSlug: req.channel, ...(manager ? {} : { studentVisible: true }) }).sort({ createdAt: -1 }).limit(200) : [],
    req.isStaff ? Recording.findOne({ classSlug: req.channel, status: 'recording' }).select('startedAt') : null,
    loadOrganizationPlan(req.target.organizationId),
  ]);
  const recording = Boolean(activeRecording);
  const studioAllowed = isClassTarget(req.target) ? isStudioAllowed(req.target, planInfo.plan) : true;
  const effectiveMode = studioAllowed && req.target.mode === 'studio' ? 'studio' : 'desktop';
  const classStartedAt = req.target.sessionOpenedAt ? new Date(req.target.sessionOpenedAt).getTime() : null;
  res.json({
    mode: effectiveMode,
    studioAllowed,
    maxConcurrentWebcams: planInfo.plan.maxConcurrentWebcams,
    allowRecording: Boolean(planInfo.plan.allowRecording),
    sessionActive: Boolean(req.target.sessionActive),
    classStartedAt,
    serverNow: Date.now(),
    isStaff: req.isStaff,
    isPresenter: req.isPresenter,
    classRole: req.classRole || (req.isPresenter ? 'presenter' : 'student'),
    presenters: req.target.settings?.presenters || [],
    boardWriters: req.target.settings?.boardWriters || [],
    identity: req.identity,
    recording,
    recordingSince: activeRecording?.startedAt || null,
    settings: meetingSettings(req.target),
    endsAt: endTimers.get(req.channel)?.endsAt || null,
    files: files.map((f) => fileView(req.channel, f)),
  });
});

router.post('/:channel/settings', loadTarget, requireStaff, requireClass, async (req, res) => {
  const body = req.body || {};
  const settings = { ...(req.target.settings || {}) };
  const prevAllowAllMics = Boolean(settings.allowAllMicrophones);
  for (const key of ['showParticipantsToStudents', 'studentsMayRaiseHand', 'allowAllMicrophones', 'roomLocked', 'reactionsEnabled']) {
    if (typeof body[key] === 'boolean') settings[key] = body[key];
  }
  if (typeof body.allowGuestRename === 'boolean') {
    req.target.allowGuestRename = body.allowGuestRename;
  }
  req.target.settings = settings;
  req.target.markModified('settings');
  await req.target.save();
  require('../controllers/stream.controller').clearChannelCache(req.channel);

  // Adobe Connect style: sync microphone permission across all currently connected non-staff participants
  if (typeof body.allowAllMicrophones === 'boolean' && body.allowAllMicrophones !== prevAllowAllMics) {
    const room = roomName(req.channel);
    const presenterSet = new Set(settings.presenters || []);
    const participants = await roomService().listParticipants(room).catch(() => []);
    for (const p of participants) {
      if (p.identity.startsWith('staff:') || p.identity.startsWith('ingress:') || p.identity.startsWith('monitor:')) continue;
      if (presenterSet.has(p.identity)) continue; // never downgrade presenters
      const names = new Set((p.permission?.canPublish ? p.permission.canPublishSources || [] : []).map((v) => SOURCE_NAMES[v]).filter(Boolean));
      if (body.allowAllMicrophones) names.add('microphone');
      else names.delete('microphone');
      await setSources(room, p.identity, names).catch(() => {});
    }
  }

  const view = meetingSettings(req.target);
  await broadcast(req.channel, { type: 'settings', settings: view });
  res.json(view);
});

// Same class link, different format per session: studio (OBS) <-> desktop (interactive room).
router.post('/:channel/mode', loadTarget, requireStaff, requireClass, async (req, res) => {
  const mode = req.body?.mode;
  if (!['studio', 'desktop'].includes(mode)) return res.status(400).json({ error: 'حالت نامعتبر است.' });
  if (mode === 'studio') {
    const { plan } = await loadOrganizationPlan(req.target.organizationId);
    if (!isStudioAllowed(req.target, plan)) {
      return res.status(403).json({ error: 'حالت استودیویی برای این کلاس یا پلن سازمان فعال نیست.' });
    }
  }
  req.target.mode = mode;
  await req.target.save();
  require('../controllers/stream.controller').clearChannelCache(req.channel);
  await broadcast(req.channel, { type: 'mode', mode });
  res.json({ mode });
});

router.post('/:channel/stage', loadTarget, requireManager, requireClass, async (req, res) => {
  const body = req.body || {};
  const current = req.target.settings?.stage || {};
  const stage = { content: current.content || null, boardOpen: Boolean(current.boardOpen), page: current.page || 1, boardPage: current.boardPage || 1, media: current.media || null };
  if ('fileId' in body) {
    if (body.fileId) {
      if (!mongoose.isValidObjectId(body.fileId)) return res.status(400).json({ error: 'فایل نامعتبر است.' });
      const file = await ClassFile.findOne({ _id: body.fileId, classSlug: req.channel });
      if (!file) return res.status(404).json({ error: 'فایل پیدا نشد.' });
      stage.content = fileView(req.channel, file);
      stage.page = 1;
      stage.media = { fileId: String(file._id), playing: false, currentTime: 0, updatedAt: Date.now() };
    } else {
      stage.content = null;
      stage.media = null;
    }
  }
  if (body.media && typeof body.media === 'object') {
    stage.media = {
      fileId: String(body.media.fileId || stage.content?.id || ''),
      playing: Boolean(body.media.playing),
      currentTime: Math.max(0, Number(body.media.currentTime) || 0),
      updatedAt: Date.now(),
    };
  }
  if (typeof body.boardOpen === 'boolean') stage.boardOpen = body.boardOpen;
  if (Number.isInteger(body.page) && body.page >= 1 && body.page <= 5000) stage.page = body.page;
  if (Number.isInteger(body.boardPage) && body.boardPage >= 1 && body.boardPage <= 200) stage.boardPage = body.boardPage;
  const mediaOnlyUpdate = Boolean(body.media && !('fileId' in body) && typeof body.boardOpen !== 'boolean' && !Number.isInteger(body.page) && !Number.isInteger(body.boardPage));
  req.target.settings = { ...(req.target.settings || {}), stage };
  req.target.markModified('settings');
  await req.target.save();
  // Live clients already receive instant `media-sync` over LiveKit DataChannel; avoid duplicate `stage` re-renders on play/pause/seek.
  if (!mediaOnlyUpdate) {
    await broadcast(req.channel, { type: 'stage', stage });
  }
  res.json({ stage });
});

// ---- whiteboard / PDF annotation storage ----
const boardKeyOk = (key) => typeof key === 'string' && /^(board:\d{1,3}|file:[a-f0-9]{24}:\d{1,4})$/.test(key);

router.get('/:channel/board', loadTarget, requireViewer, async (req, res) => {
  if (!boardKeyOk(req.query.key)) return res.status(400).json({ error: 'کلید نامعتبر است.' });
  const doc = await ClassBoard.findOne({ classSlug: req.channel, key: req.query.key }).lean();
  res.json({ strokes: doc?.strokes || [] });
});

router.put('/:channel/board', loadTarget, requireViewer, requireClass, async (req, res) => {
  const isBoardWriter = Boolean(req.identity && (req.target.settings?.boardWriters || []).includes(req.identity));
  if (!(req.isStaff || req.isPresenter || isBoardWriter)) return res.status(403).json({ error: 'اجازهٔ نوشتن روی تخته ندارید.' });
  const { key, strokes } = req.body || {};
  if (!boardKeyOk(key) || !Array.isArray(strokes) || strokes.length > 4000) return res.status(400).json({ error: 'داده نامعتبر است.' });
  await ClassBoard.updateOne({ classSlug: req.channel, key }, { $set: { strokes } }, { upsert: true });
  res.json({ ok: true });
});

// ---- ending the class (immediately or after a countdown) ----
const endTimers = new Map();
async function finishClass(channel, target) {
  return withEndLock(channel, async () => {
    clearTimeout(endTimers.get(channel)?.timer);
    endTimers.delete(channel);
    await broadcast(channel, { type: 'ended' });
    await roomService().deleteRoom(roomName(channel)).catch(() => {});
    try {
      // Full session reset: clear chat, whiteboard/PDF strokes, active polls, stage, and transient grants
      await clearChat(channel).catch(() => {});
      await ClassBoard.deleteMany({ classSlug: channel }).catch(() => {});
      await Poll.updateMany({ channel, status: 'open' }, { status: 'closed', endedAt: new Date() }).catch(() => {});
      const classDoc = await Class.findOne({ slug: channel });
      if (classDoc) {
        await LiveSession.updateMany({ classId: classDoc._id, status: 'live' }, { status: 'ended', endedAt: new Date() });
        const permanentPresenters = (classDoc.presenterUserIds || []).map((id) => `student:user-${id}`);
        classDoc.settings = {
          ...(classDoc.settings || {}),
          stage: { content: null, boardOpen: false, page: 1, boardPage: 1 },
          boardWriters: [],
          presenters: permanentPresenters,
          allowAllMicrophones: false,
          roomLocked: false,
        };
        classDoc.markModified('settings');
        classDoc.isLive = false;
        classDoc.sessionActive = false;
        classDoc.sessionOpenedAt = null;
        classDoc.emptySince = null;
        await classDoc.save();
      } else if (target?.isLive) {
        target.isLive = false;
        await target.save();
      }
    } catch (err) { console.warn('[meeting] end bookkeeping failed:', err.message); }
  });
}

startLifecycleWatchdog(finishClass);

router.post('/:channel/end', loadTarget, requireStaff, requireClass, async (req, res) => {
  const minutes = Number(req.body?.afterMinutes || 0);
  if (!Number.isFinite(minutes) || minutes < 0 || minutes > 240) return res.status(400).json({ error: 'زمان نامعتبر است.' });
  clearTimeout(endTimers.get(req.channel)?.timer);
  if (minutes === 0) { await finishClass(req.channel, req.target); return res.json({ ended: true }); }
  const endsAt = Date.now() + minutes * 60_000;
  const channel = req.channel;
  endTimers.set(channel, { endsAt, timer: setTimeout(() => finishClass(channel, null), minutes * 60_000) });
  await broadcast(channel, { type: 'ending', endsAt });
  res.json({ ended: false, endsAt });
});

router.delete('/:channel/end', loadTarget, requireStaff, async (req, res) => {
  clearTimeout(endTimers.get(req.channel)?.timer);
  endTimers.delete(req.channel);
  await broadcast(req.channel, { type: 'ending', endsAt: null });
  res.status(204).end();
});

// ---- files ---------------------------------------------------------------
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, _file, cb) => {
      const dir = path.join(FILES_ROOT, req.channel);
      fs.mkdir(dir, { recursive: true }, (err) => cb(err, dir));
    },
    filename: (_req, _file, cb) => cb(null, crypto.randomBytes(16).toString('hex')),
  }),
  limits: { fileSize: MAX_FILE_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => (ALLOWED_MIME.test(file.mimetype) ? cb(null, true) : cb(Object.assign(new Error('نوع فایل مجاز نیست.'), { status: 400 }))),
});

router.post('/:channel/files', loadTarget, requireManager, requireClass, upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'فایل ارسال نشده است.' });
  const name = Buffer.from(req.file.originalname, 'latin1').toString('utf8').slice(0, 200);
  const doc = await ClassFile.create({
    classSlug: req.channel, organizationId: req.target.organizationId || null, name,
    mime: req.file.mimetype, size: req.file.size, storedName: req.file.filename, uploadedBy: String(req.identity || ''),
  });
  res.status(201).json(fileView(req.channel, doc));
});

router.get('/:channel/files/:fileId', loadTarget, requireViewer, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.fileId)) return res.status(404).end();
  const file = await ClassFile.findOne({ _id: req.params.fileId, classSlug: req.channel });
  if (!file) return res.status(404).end();
  const onStage = String(req.target.settings?.stage?.content?.id || '') === String(file._id);
  if (!(req.isStaff || req.isPresenter || file.studentVisible || onStage)) return res.status(403).json({ error: 'این فایل برای شما ارسال نشده است.' });
  const full = path.join(FILES_ROOT, req.channel, file.storedName);
  const inline = INLINE_MIME.test(file.mime);
  res.set({
    'Content-Type': inline ? file.mime : 'application/octet-stream',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    'Accept-Ranges': 'bytes',
    'X-Accel-Buffering': 'no',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Content-Security-Policy': `default-src 'none'; media-src 'self'; img-src 'self'; frame-ancestors 'self' ${corsOrigin}`,
    'Cache-Control': 'private, max-age=86400, immutable',
  });
  res.removeHeader('X-Frame-Options');
  res.sendFile(full, (err) => { if (err && !res.headersSent) res.status(404).end(); });
});

router.patch('/:channel/files/:fileId', loadTarget, requireManager, requireClass, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.fileId) || typeof req.body?.studentVisible !== 'boolean') return res.status(400).json({ error: 'درخواست نامعتبر است.' });
  const file = await ClassFile.findOneAndUpdate({ _id: req.params.fileId, classSlug: req.channel }, { studentVisible: req.body.studentVisible }, { new: true });
  if (!file) return res.status(404).json({ error: 'فایل پیدا نشد.' });
  await broadcast(req.channel, { type: 'files' });
  res.json(fileView(req.channel, file));
});

router.delete('/:channel/files/:fileId', loadTarget, requireStaff, requireClass, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.fileId)) return res.status(404).end();
  const file = await ClassFile.findOneAndDelete({ _id: req.params.fileId, classSlug: req.channel });
  if (file) {
    fs.promises.unlink(path.join(FILES_ROOT, req.channel, file.storedName)).catch(() => {});
    ClassBoard.deleteMany({ classSlug: req.channel, key: new RegExp(`^file:${file._id}:`) }).catch(() => {});
    if (String(req.target.settings?.stage?.content?.id) === String(file._id)) {
      const stage = { ...req.target.settings.stage, content: null };
      req.target.settings = { ...req.target.settings, stage };
      req.target.markModified('settings');
      await req.target.save();
      await broadcast(req.channel, { type: 'stage', stage });
    }
  }
  res.status(204).end();
});

// ---- participants (host controls) ---------------------------------------
router.get('/:channel/participants', loadTarget, requireStaff, async (req, res) => {
  let list = [];
  try { list = await roomService().listParticipants(roomName(req.channel)); } catch { /* room not created yet */ }
  const visible = list.filter((p) => !p.identity.startsWith('monitor:') && !p.identity.startsWith('ingress:'));
  const sessions = await RoomSession.find({ channel: req.channel }).select('externalUserId displayName phone isGuest ip userAgent').lean();
  const sessionByExt = Object.fromEntries(sessions.map((s) => [s.externalUserId, s]));

  res.json(visible.map((p) => {
    const extId = p.identity.startsWith('student:') ? p.identity.slice('student:'.length) : '';
    const session = extId ? sessionByExt[extId] : null;
    const live = getParticipantMeta(req.channel, p.identity);
    return {
      identity: p.identity,
      name: p.name,
      isStaff: p.identity.startsWith('staff:'),
      isGuest: Boolean(session?.isGuest || live?.isGuest || extId.startsWith('guest-') || extId.startsWith('public:')),
      ip: live?.ip || session?.ip || '',
      phone: session?.phone || live?.phone || '',
      username: live?.username || (extId && !extId.startsWith('guest-') && !extId.startsWith('public:') ? extId : ''),
      presenter: (req.target.settings?.presenters || []).includes(p.identity),
      boardWriter: (req.target.settings?.boardWriters || []).includes(p.identity),
      handRaised: p.attributes?.hand === '1',
      handAt: Number(p.attributes?.handAt || 0),
      canPublish: Boolean(p.permission?.canPublish),
      sources: (p.permission?.canPublishSources || []).map((s) => Object.keys(SOURCE).find((k) => SOURCE[k] === s)).filter(Boolean),
      publishing: (p.tracks || []).map((t) => t.source),
      joinedAt: Number(p.joinedAt) * 1000,
    };
  }));
});

router.patch('/:channel/participants/:identity/rename', loadTarget, requireStaff, async (req, res) => {
  const { identity } = req.params;
  const name = cleanName(req.body?.name);
  if (name.length < 2) return res.status(400).json({ error: 'نام باید حداقل ۲ حرف باشد.' });
  await roomService().updateParticipant(roomName(req.channel), identity, undefined, undefined, name).catch(() => {});
  if (identity.startsWith('student:')) {
    const extId = identity.slice('student:'.length);
    await RoomSession.updateOne({ channel: req.channel, externalUserId: extId }, { $set: { displayName: name } }).catch(() => {});
  }
  setParticipantMeta(req.channel, identity, { displayName: name });
  await broadcast(req.channel, { type: 'renamed', name }, [identity]);
  res.json({ ok: true, identity, name });
});

const SOURCE_NAMES = Object.fromEntries(Object.entries(SOURCE).map(([name, value]) => [value, name]));
async function currentSources(room, identity) {
  const p = (await roomService().listParticipants(room).catch(() => [])).find((x) => x.identity === identity);
  return new Set((p?.permission?.canPublish ? p.permission.canPublishSources || [] : []).map((v) => SOURCE_NAMES[v]).filter(Boolean));
}
async function setSources(room, identity, names) {
  const sources = [...names].map((n) => SOURCE[n]).filter(Boolean);
  await roomService().updateParticipant(room, identity, undefined, { canPublish: sources.length > 0, canSubscribe: true, canPublishData: true, canUpdateMetadata: true, canPublishSources: sources });
}
const ALL_SOURCES = ['microphone', 'camera', 'screen', 'screen_audio'];
const REQUEST_KIND = { microphone: 'microphone', camera: 'camera', screen: 'screen' };

router.post('/:channel/participants/:identity', loadTarget, requireStaff, async (req, res) => {
  const { identity } = req.params;
  if (identity.startsWith('staff:')) return res.status(400).json({ error: 'روی مدیر کلاس قابل اجرا نیست.' });
  const room = roomName(req.channel);
  const { action, source } = req.body || {};
  if (action === 'grant' || action === 'revoke-source') {
    if (!REQUEST_KIND[source]) return res.status(400).json({ error: 'منبع نامعتبر است.' });
    if (action === 'grant' && source === 'camera') {
      const { plan } = await loadOrganizationPlan(req.target.organizationId);
      const participants = await roomService().listParticipants(room).catch(() => []);
      const activeCams = participants.filter((p) => p.identity !== identity && (p.tracks || []).some((t) => t.source === TrackSource.CAMERA)).length;
      if (activeCams >= plan.maxConcurrentWebcams) {
        return res.status(409).json({ error: `سقف وبکم‌های همزمان در پلن این سازمان (${plan.maxConcurrentWebcams} وبکم) تکمیل شده است.` });
      }
    }
    const names = await currentSources(room, identity);
    for (const n of (source === 'screen' ? ['screen', 'screen_audio'] : [source])) { if (action === 'grant') names.add(n); else names.delete(n); }
    await setSources(room, identity, names);
    if (action === 'revoke-source') {
      const targetSources = source === 'screen' ? [SOURCE.screen, SOURCE.screen_audio] : [SOURCE[source]];
      const info = await roomService().getParticipant(room, identity).catch(() => null);
      for (const track of info?.tracks || []) {
        if (targetSources.includes(track.source) && !track.muted) {
          await roomService().mutePublishedTrack(room, identity, track.sid, true).catch(() => {});
        }
      }
      await broadcast(req.channel, { type: 'force-stop-source', source }, [identity]);
    }
    // Grant silently unlocks the button in the participant's bottom toolbar without showing an intrusive popup.
  } else if (action === 'presenter') {
    const on = Boolean(req.body.value);
    const list = new Set(req.target.settings?.presenters || []);
    if (on) list.add(identity); else list.delete(identity);
    req.target.settings = { ...(req.target.settings || {}), presenters: [...list] };
    req.target.markModified('settings');
    await req.target.save();
    const fallbackSources = req.target.settings?.allowAllMicrophones ? ['microphone'] : [];
    await setSources(room, identity, on ? ALL_SOURCES : fallbackSources);
    await broadcast(req.channel, { type: 'presenters', list: [...list] });
  } else if (action === 'board-writer') {
    const on = Boolean(req.body.value);
    const list = new Set(req.target.settings?.boardWriters || []);
    if (on) list.add(identity); else list.delete(identity);
    req.target.settings = { ...(req.target.settings || {}), boardWriters: [...list] };
    req.target.markModified('settings');
    await req.target.save();
    await broadcast(req.channel, { type: 'board-writers', list: [...list] });
  } else if (action === 'revoke') {
    const fallbackSources = req.target.settings?.allowAllMicrophones ? ['microphone'] : [];
    await setSources(room, identity, fallbackSources);
  } else if (action === 'kick' || action === 'ban') {
    const isBan = action === 'ban';
    const extId = identity.startsWith('student:') ? identity.slice('student:'.length) : identity;
    if (isBan && extId) {
      const modService = require('../services/moderation');
      const scope = req.body?.scope === 'timed' ? 'timed' : 'permanent';
      const minutes = scope === 'timed' ? Math.max(1, Number(req.body?.minutes) || 10) : null;
      await modService.restrict(
        req.target,
        extId,
        { type: 'ban', scope, minutes, reason: 'مسدودسازی توسط مدیر کلاس' },
        req.user?._id || 'staff'
      );
    } else {
      if (extId) {
        await RoomSession.deleteMany({ channel: req.channel, externalUserId: extId }).catch(() => {});
      }
      await broadcast(req.channel, { type: 'kicked', banned: false }, [identity]);
      await roomService().removeParticipant(room, identity).catch(() => {});
    }
  } else if (action === 'lower-hand') {
    await roomService().updateParticipant(room, identity, { attributes: { hand: '0', handAt: '0' } }).catch(() => {});
    await broadcast(req.channel, { type: 'lower-hand' }, [identity]);
  } else {
    return res.status(400).json({ error: 'عملیات نامعتبر است.' });
  }
  res.json({ ok: true });
});

// A student closes a source they were given -> the permission goes away until the host grants it again.
// Presenters, staff, and global allow-all-microphones participants retain their permissions!
router.post('/:channel/release', loadTarget, requireViewer, async (req, res) => {
  if (req.isStaff || req.isPresenter || !req.identity) return res.json({ ok: true, kept: true });
  const source = req.body?.source;
  if (!REQUEST_KIND[source]) return res.status(400).json({ error: 'منبع نامعتبر است.' });
  if (source === 'microphone' && req.target.settings?.allowAllMicrophones) return res.json({ ok: true, kept: true });
  const names = await currentSources(roomName(req.channel), req.identity);
  for (const n of (source === 'screen' ? ['screen', 'screen_audio'] : [source])) names.delete(n);
  await setSources(roomName(req.channel), req.identity, names).catch(() => {});
  res.json({ ok: true });
});

router.post('/:channel/request', loadTarget, requireStaff, async (req, res) => {
  const { identity, kind } = req.body || {};
  if (!['screen', 'camera', 'microphone', 'screen_audio'].includes(kind)) return res.status(400).json({ error: 'نوع درخواست نامعتبر است.' });
  await broadcast(req.channel, { type: 'request', kind }, identity ? [identity] : []);
  res.json({ ok: true });
});

router.post('/:channel/mute-all', loadTarget, requireStaff, async (req, res) => {
  const room = roomName(req.channel);
  const svc = roomService();
  const list = await svc.listParticipants(room).catch(() => []);
  const presenters = new Set(Array.isArray(req.target.settings?.presenters) ? req.target.settings.presenters : []);
  const mutedIdentities = [];
  for (const p of list) {
    if (p.identity.startsWith('staff:') || p.identity.startsWith('ingress:') || p.identity.startsWith('monitor:')) continue;
    mutedIdentities.push(p.identity);
    for (const track of p.tracks || []) {
      if (!track.muted && track.source !== TrackSource.SCREEN_SHARE) {
        await svc.mutePublishedTrack(room, p.identity, track.sid, true).catch(() => {});
      }
    }
    if (!presenters.has(p.identity)) {
      const names = await currentSources(room, p.identity);
      if (names.delete('microphone')) {
        await setSources(room, p.identity, names).catch(() => {});
      }
    }
  }
  if (mutedIdentities.length) {
    await broadcast(req.channel, { type: 'force-mute' }, mutedIdentities);
  }
  if (req.target.settings?.allowAllMicrophones) {
    req.target.settings = { ...(req.target.settings || {}), allowAllMicrophones: false };
    req.target.markModified('settings');
    await req.target.save();
    await broadcast(req.channel, { type: 'settings', settings: meetingSettings(req.target) });
  }
  res.json({ ok: true, count: mutedIdentities.length });
});

router.post('/:channel/lower-all-hands', loadTarget, requireStaff, async (req, res) => {
  const room = roomName(req.channel);
  const svc = roomService();
  const list = await svc.listParticipants(room).catch(() => []);
  const raised = list.filter((p) => p.attributes?.hand === '1');
  const ids = [];
  for (const p of raised) {
    ids.push(p.identity);
    await svc.updateParticipant(room, p.identity, { attributes: { hand: '0', handAt: '0' } }).catch(() => {});
  }
  if (ids.length) {
    await broadcast(req.channel, { type: 'lower-hand' }, ids);
  }
  res.json({ ok: true, count: ids.length });
});

// ---- recording (LiveKit Egress, room composite -> MP4 on disk) ----
// Starting a composite recording launches a headless Chrome inside Egress: that routinely takes 10-40 s, so the
// SDK's default 10 s request timeout is far too short.
const egress = () => new EgressClient(livekitUrl, livekitApiKey, livekitApiSecret, { requestTimeout: 90 });
const smallServer = require('os').cpus().length < 4;

router.post('/:channel/recording/start', loadTarget, requireStaff, requireClass, async (req, res) => {
  const { plan } = await loadOrganizationPlan(req.target.organizationId);
  if (!plan.allowRecording) return res.status(403).json({ error: 'امکان ضبط کلاس در پلن این سازمان فعال نیست.' });
  if (await Recording.exists({ classSlug: req.channel, status: 'recording' })) return res.status(409).json({ error: 'ضبط از قبل در حال انجام است.' });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const relative = `${req.channel}/${stamp}.mp4`;
  try {
    const info = await egress().startRoomCompositeEgress(
      roomName(req.channel),
      { file: new EncodedFileOutput({ fileType: EncodedFileType.MP4, filepath: `/out/${relative}` }) },
      { layout: 'speaker', encodingOptions: smallServer ? { width: 1280, height: 720, framerate: 15, videoBitrate: 1500, audioBitrate: 96 } : { width: 1280, height: 720, framerate: 24, videoBitrate: 2500, audioBitrate: 96 } }
    );
    await Recording.create({ classSlug: req.channel, organizationId: req.target.organizationId || null, egressId: info.egressId, file: relative, startedBy: String(req.user._id) });
    res.status(201).json({ recording: true });
  } catch (err) {
    console.error('[recording] start failed:', err.message);
    const hint = /timeout|abort/i.test(err.message) ? 'سرویس ضبط پاسخ نداد؛ معمولاً CPU سرور برای ضبط کافی نیست (ضبط حدود ۴ هسته می‌خواهد).' : err.message;
    res.status(503).json({ error: `ضبط شروع نشد: ${hint} (روی سرور بزنید: ultralive doctor)`, detail: err.message });
  }
});

router.post('/:channel/recording/stop', loadTarget, requireStaff, requireClass, async (req, res) => {
  const active = await Recording.findOne({ classSlug: req.channel, status: 'recording' });
  if (!active) return res.status(404).json({ error: 'ضبط فعالی وجود ندارد.' });
  await egress().stopEgress(active.egressId).catch(() => {});
  active.status = 'finishing';
  await active.save();
  res.json({ recording: false });
});

router.get('/:channel/recordings', loadTarget, requireStaff, async (req, res) => {
  const list = await Recording.find({ classSlug: req.channel }).sort({ startedAt: -1 }).limit(50);
  res.json(list.map((r) => ({ id: r._id, status: r.status, size: r.size, durationSeconds: r.durationSeconds, startedAt: r.startedAt, url: r.status === 'ready' ? `/api/meeting/${req.channel}/recordings/${r._id}/download` : null })));
});

router.get('/:channel/recordings/:id/download', loadTarget, requireStaff, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).end();
  const rec = await Recording.findOne({ _id: req.params.id, classSlug: req.channel, status: 'ready' });
  if (!rec) return res.status(404).end();
  const full = path.resolve(recordingsDir, rec.file);
  if (!full.startsWith(path.resolve(recordingsDir) + path.sep)) return res.status(400).end();
  res.download(full, `${req.channel}-${rec.startedAt.toISOString().slice(0, 10)}.mp4`, (err) => { if (err && !res.headersSent) res.status(404).end(); });
});

module.exports = router;
