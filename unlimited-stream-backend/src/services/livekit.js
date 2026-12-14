const { AccessToken, IngressClient, IngressInput, RoomServiceClient, TrackSource, AudioCodec, VideoCodec } = require('livekit-server-sdk');
const User = require('../models/User');
const SiteSettings = require('../models/SiteSettings');
const Class = require('../models/Class');
const LiveSession = require('../models/LiveSession');
const Student = require('../models/Student');
const Attendance = require('../models/Attendance');
const { livekitEnabled, livekitUrl, livekitApiKey, livekitApiSecret } = require('../config/env');
const { recommendedLivekitSettings } = require('../utils/livekitSettings');
const webhooks = require('./webhooks');
const { findStreamTarget, isClassTarget, streamName } = require('../utils/streamTarget');

function assertEnabled() {
  if (!livekitEnabled || !livekitUrl || !livekitApiKey || !livekitApiSecret) {
    const err = new Error('LiveKit is not configured');
    err.status = 503;
    throw err;
  }
}

function ingressClient() {
  assertEnabled();
  // NOTE: there is no "LiveKitAPI" export in livekit-server-sdk — IngressClient
  // (and RoomServiceClient, EgressClient, etc.) are separate top-level classes.
  return new IngressClient(livekitUrl, livekitApiKey, livekitApiSecret);
}

function ingressVideoOptions(settings, username, displayName) {
  const livekit = settings?.livekit || recommendedLivekitSettings();
  const video = livekit.video || recommendedLivekitSettings().video;
  const layers = video.simulcast
    ? video.simulcastLayers >= 3
      ? [
          { quality: 0, width: Math.round(video.width / 4), height: Math.round(video.height / 4), bitrate: Math.max(150000, Math.round(video.maxBitrateKbps * 0.2 * 1000)) },
          { quality: 1, width: Math.round(video.width / 2), height: Math.round(video.height / 2), bitrate: Math.max(250000, Math.round(video.maxBitrateKbps * 0.45 * 1000)) },
          { quality: 2, width: video.width, height: video.height, bitrate: Math.max(500000, Math.round(video.maxBitrateKbps * 1000)) },
        ]
      : [
          { quality: 1, width: Math.round(video.width / 2), height: Math.round(video.height / 2), bitrate: Math.max(250000, Math.round(video.maxBitrateKbps * 0.45 * 1000)) },
          { quality: 2, width: video.width, height: video.height, bitrate: Math.max(500000, Math.round(video.maxBitrateKbps * 1000)) },
        ]
    : [{ quality: 2, width: video.width, height: video.height, bitrate: Math.max(500000, Math.round(video.maxBitrateKbps * 1000)) }];

  return {
    name: `${displayName || username}-video`,
    source: TrackSource.CAMERA,
    encodingOptions: {
      case: 'options',
      value: {
        videoCodec: video.codec === 'vp8' ? VideoCodec.VP8 : VideoCodec.H264_BASELINE,
        frameRate: video.fps,
        layers: layers.map((layer, index) => ({
          ...layer,
          ssrc: 0,
          spatialLayer: index,
          rid: index === 0 ? 'q' : index === 1 ? 'h' : 'f',
          repairSsrc: 0,
        })),
      },
    },
  };
}

function ingressAudioOptions(username, displayName) {
  return {
    name: `${displayName || username}-audio`,
    source: TrackSource.MICROPHONE,
    encodingOptions: {
      case: 'options',
      value: {
        audioCodec: AudioCodec.OPUS,
        bitrate: 64000,
        disableDtx: false,
        channels: 1,
      },
    },
  };
}

function roomName(channel) {
  return `class_${String(channel).toLowerCase()}`;
}

async function createStudentToken({ channel, identity, name, interactive = false, canPublish = false, canPublishSources = [] }) {
  assertEnabled();
  const token = new AccessToken(livekitApiKey, livekitApiSecret, {
    identity: `student:${identity}`,
    name: name || identity,
    ttl: '6h', // match the room-session TTL used for HLS/chat access
  });
  const grant = {
    roomJoin: true,
    room: roomName(channel),
    canSubscribe: true,
    canPublish: Boolean(canPublish),
    canPublishData: interactive,
    canUpdateOwnMetadata: interactive,
  };
  if (canPublish && Array.isArray(canPublishSources) && canPublishSources.length > 0) {
    grant.canPublishSources = canPublishSources;
  }
  token.addGrant(grant);
  return token.toJwt(); // returns a Promise in SDK v2 — callers already await this function
}

async function createStaffToken({ channel, identity, name, publish = false }) {
  assertEnabled();
  const token = new AccessToken(livekitApiKey, livekitApiSecret, {
    identity: `staff:${identity}`,
    name: name || identity,
    ttl: '6h',
  });
  token.addGrant({ roomJoin: true, room: roomName(channel), canSubscribe: true, canPublish: Boolean(publish), canPublishData: true, canUpdateOwnMetadata: true });
  return token.toJwt();
}

// Creates (or returns the existing) RTMP ingress for a class. OBS uses this
// single LiveKit destination; the legacy RTMP/HLS pipeline remains only as
// compatibility code and is not required for the current viewer path.
const ingressLocks = new Map();
function ensureIngress(channelDoc) {
  const key = channelDoc.username;
  const run = (ingressLocks.get(key) || Promise.resolve()).catch(() => {}).then(() => ensureIngressUnlocked(channelDoc));
  ingressLocks.set(key, run);
  run.finally(() => { if (ingressLocks.get(key) === run) ingressLocks.delete(key); }).catch(() => {});
  return run;
}

async function ensureIngressUnlocked(channelDoc) {
  assertEnabled();
  const settings = await SiteSettings.get();
  if (channelDoc.livekitIngressId && channelDoc.livekitIngressUrl && channelDoc.livekitStreamKey) {
    await ingressClient().updateIngress(channelDoc.livekitIngressId, {
      roomName: roomName(channelDoc.username),
      participantIdentity: `ingress:${channelDoc.username}`,
      participantName: channelDoc.displayName || channelDoc.username,
      enableTranscoding: true,
      audio: ingressAudioOptions(channelDoc.username, channelDoc.displayName),
      video: ingressVideoOptions(settings, channelDoc.username, channelDoc.displayName),
    });
    return {
      ingressId: channelDoc.livekitIngressId,
      url: channelDoc.livekitIngressUrl,
      streamKey: channelDoc.livekitStreamKey,
      roomName: roomName(channelDoc.username),
    };
  }

  const info = await ingressClient().createIngress(IngressInput.RTMP_INPUT, {
    name: `ultra-live-${channelDoc.username}`,
    roomName: roomName(channelDoc.username),
    participantIdentity: `ingress:${channelDoc.username}`,
    participantName: channelDoc.displayName || channelDoc.username,
    enableTranscoding: true,
    audio: ingressAudioOptions(channelDoc.username, channelDoc.displayName),
    video: ingressVideoOptions(settings, channelDoc.username, channelDoc.displayName),
  });

  channelDoc.livekitIngressId = info.ingressId;
  channelDoc.livekitIngressUrl = info.url;
  channelDoc.livekitStreamKey = info.streamKey;
  await channelDoc.save();

  return { ingressId: info.ingressId, url: info.url, streamKey: info.streamKey, roomName: roomName(channelDoc.username) };
}

async function deleteIngress(channelDoc) {
  assertEnabled();
  if (!channelDoc.livekitIngressId) return;
  await ingressClient().deleteIngress(channelDoc.livekitIngressId);
  channelDoc.livekitIngressId = '';
  channelDoc.livekitIngressUrl = '';
  channelDoc.livekitStreamKey = '';
  await channelDoc.save();
}

function webhookIdentity(event) {
  return String(event.ingressInfo?.participantIdentity || event.participant?.identity || '');
}

function webhookRoomName(event) {
  return String(event.ingressInfo?.roomName || event.room?.name || '');
}

function isIngressParticipant(identity) {
  return String(identity || '').toLowerCase().startsWith('ingress:');
}

function classifyLiveEvent(type, identity) {
  const eventType = String(type || '').toLowerCase();
  const ingress = isIngressParticipant(identity);
  if (eventType === 'ingress_started' || eventType === 'track_published') return true;
  if (eventType === 'participant_joined' && ingress) return true;
  if (eventType === 'ingress_ended' || eventType === 'room_finished') return false;
  if (eventType === 'participant_left' && ingress) return false;
  return null;
}

function roomService() {
  assertEnabled();
  return new RoomServiceClient(livekitUrl, livekitApiKey, livekitApiSecret);
}

async function getRoomTelemetry() {
  if (!livekitEnabled || !livekitUrl || !livekitApiKey || !livekitApiSecret) {
    return { status: 'disabled', rooms: 0, participants: 0, publishers: 0, subscribers: 0 };
  }
  const service = roomService();
  const rooms = await service.listRooms();
  const participantLists = await Promise.all(rooms.map((room) => service.listParticipants(room.name)));
  const participants = participantLists.flat();
  const publishers = participants.filter((participant) => isIngressParticipant(participant.identity)).length;
  return { status: 'online', rooms: rooms.length, participants: participants.length, publishers, subscribers: participants.length - publishers };
}

async function getChannelTelemetry(channel) {
  if (!livekitEnabled || !livekitUrl || !livekitApiKey || !livekitApiSecret) {
    return { status: 'disabled', room: roomName(channel), participants: 0, publishers: 0, subscribers: 0 };
  }
  const service = roomService();
  const name = roomName(channel);
  const rooms = await service.listRooms([name]);
  if (!rooms.length) return { status: 'online', room: name, participants: 0, publishers: 0, subscribers: 0 };
  const participants = await service.listParticipants(name);
  const publishers = participants.filter((participant) => isIngressParticipant(participant.identity)).length;
  return { status: 'online', room: name, participants: participants.length, publishers, subscribers: participants.length - publishers };
}

async function publisherIsLive(username) {
  if (!livekitEnabled || !livekitUrl || !livekitApiKey || !livekitApiSecret) return null;
  try {
    const participants = await roomService().listParticipants(roomName(username));
    return participants.some((participant) => isIngressParticipant(participant.identity));
  } catch (err) {
    const message = String(err.message || err);
    if (/not found|does not exist|no room/i.test(message)) return false;
    console.error('[livekit sync]', { channel: username, error: message });
    return null;
  }
}

async function disconnectStudent(channel, externalUserId) {
  if (!livekitEnabled || !livekitUrl || !livekitApiKey || !livekitApiSecret) return;
  await roomService().removeParticipant(roomName(channel), `student:${externalUserId}`);
}

async function syncChannelLiveState(username) {
  const live = await publisherIsLive(username);
  if (live === null) return null;
  const target = await findStreamTarget(username);
  if (target) {
    target.isLive = live;
    await target.save();
  }
  return live;
}

function startLiveStateSync() {
  if (!livekitEnabled) return;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const [users, classes] = await Promise.all([
        User.find({ role: 'teacher', livekitIngressId: { $gt: '' } }).select('username isLive'),
        Class.find({ livekitIngressId: { $gt: '' } }).select('slug isLive'),
      ]);
      const channels = [...users, ...classes];
      for (const channel of channels) {
        const name = streamName(channel);
        const live = await publisherIsLive(name);
        if (live === null || live === channel.isLive) continue;
        if (isClassTarget(channel)) await Class.updateOne({ _id: channel._id }, { isLive: live });
        else await User.updateOne({ _id: channel._id }, { isLive: live });
        console.log('[livekit sync]', { channel: name, isLive: live });
      }
    } catch (err) {
      console.error('[livekit sync]', err.message);
    } finally {
      running = false;
    }
  };
  tick();
  setInterval(tick, 5000);
}

async function resolveWebhookChannel(event) {
  const ingressId = event.ingressInfo?.ingressId;
  if (ingressId) {
    const [userTarget, classTarget] = await Promise.all([
      User.findOne({ livekitIngressId: ingressId, role: 'teacher' }).select('username'),
      Class.findOne({ livekitIngressId: ingressId }).select('slug'),
    ]);
    if (userTarget) return streamName(userTarget);
    if (classTarget) return streamName(classTarget);
  }

  const identity = webhookIdentity(event);
  const room = webhookRoomName(event);
  const candidates = [];
  if (isIngressParticipant(identity)) candidates.push(identity.slice('ingress:'.length).toLowerCase());
  if (room.toLowerCase().startsWith('class_')) candidates.push(room.slice('class_'.length).toLowerCase());

  for (const username of candidates) {
    if (!username) continue;
    const doc = await findStreamTarget(username);
    if (doc) return streamName(doc);
  }
  return null;
}

async function ensureLiveSession(channel, event) {
  const teacher = await findStreamTarget(channel);
  if (!teacher) return null;
  const classDoc = isClassTarget(teacher)
    ? teacher
    : await Class.findOneAndUpdate(
        { channel },
        {
          $set: {
            title: teacher.streamTitle || teacher.displayName || teacher.username,
            slug: teacher.username,
            streamKey: teacher.streamKey || '',
            visibility: teacher.accessMode === 'public' ? 'public' : 'private',
            ownerId: teacher.managedBy || teacher._id,
          },
          $setOnInsert: { channel, description: '', settings: {} },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
  let session = await LiveSession.findOne({ classId: classDoc._id, status: 'live' }).sort({ startedAt: -1 });
  if (!session) {
    try {
      session = await LiveSession.create({
        classId: classDoc._id,
        status: 'live',
        startedAt: new Date(),
        metadata: { source: 'livekit', room: webhookRoomName(event) },
      });
    } catch (err) {
      if (err?.code !== 11000) throw err;
      session = await LiveSession.findOne({ classId: classDoc._id, status: 'live' }).sort({ startedAt: -1 });
    }
  }
  return { classDoc, session };
}

async function closeLiveSession(channel, event) {
  const classDoc = await Class.findOne({ channel });
  if (!classDoc) return;
  const endedAt = new Date();
  const session = await LiveSession.findOneAndUpdate(
    { classId: classDoc._id, status: 'live' },
    { status: 'ended', endedAt },
    { new: true, sort: { startedAt: -1 } }
  );
  if (session) {
    await Attendance.updateMany(
      { sessionId: session._id, leftAt: null },
      [{ $set: { leftAt: endedAt, duration: { $max: [0, { $divide: [{ $subtract: [endedAt, '$joinedAt'] }, 1000] }] } } }]
    );
  }
  return session;
}

async function syncStudentAttendance(channel, event) {
  const type = String(event.event || '').toLowerCase();
  if (!['participant_joined', 'participant_left'].includes(type)) return;
  const identity = webhookIdentity(event);
  if (!identity || isIngressParticipant(identity) || identity.toLowerCase().startsWith('staff:') || identity.toLowerCase().startsWith('monitor:')) return;
  const active = type === 'participant_joined'
    ? await ensureLiveSession(channel, event)
    : await (async () => {
        const classDoc = await Class.findOne({ channel });
        if (!classDoc) return null;
        const session = await LiveSession.findOne({ classId: classDoc._id, status: 'live' }).sort({ startedAt: -1 });
        return session ? { classDoc, session } : null;
      })();
  if (!active) return;
  const externalId = identity.replace(/^student:/i, '');
  if (!externalId) return;
  const participant = event.participant || {};
  const student = await Student.findOneAndUpdate(
    { externalId },
    {
      $set: { name: participant.name || '', integrationMetadata: { source: 'livekit', identity }, organizationId: active.classDoc.organizationId || null },
      $setOnInsert: { externalId },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  if (type === 'participant_joined') {
    const open = await Attendance.findOne({ sessionId: active.session._id, studentId: student._id, leftAt: null });
    if (!open) {
      try {
        await Attendance.create({ sessionId: active.session._id, studentId: student._id, joinedAt: new Date() });
      } catch (err) {
        if (err?.code !== 11000) throw err;
      }
    }
    const currentCount = await Attendance.countDocuments({ sessionId: active.session._id, leftAt: null });
    await LiveSession.updateOne({ _id: active.session._id }, { $max: { peakParticipants: currentCount } });
  } else {
    const attendance = await Attendance.findOne({ sessionId: active.session._id, studentId: student._id, leftAt: null }).sort({ joinedAt: -1 });
    if (attendance) {
      const leftAt = new Date();
      attendance.leftAt = leftAt;
      attendance.duration = Math.max(0, Math.round((leftAt.getTime() - attendance.joinedAt.getTime()) / 1000));
      await attendance.save();
    }
  }
}

// Keeps User.isLive in sync when the stream arrives via LiveKit Ingress
// instead of (or in addition to) the existing RTMP→node-media-server path.
async function handleEgressEvent(event) {
  const info = event.egressInfo;
  if (!info?.egressId) return;
  const Recording = require('../models/Recording');
  const status = String(info.status);
  const file = info.fileResults?.[0] || info.file || null;
  const ended = ['EGRESS_COMPLETE', '3', 'COMPLETE'].some((v) => status.includes(v)) || String(event.event) === 'egress_ended';
  if (!ended) return;
  const failed = /FAIL|ABORT|LIMIT/i.test(status);
  const relative = file?.filename ? String(file.filename).replace(/^\/?out\//, '') : '';
  const doc = await Recording.findOneAndUpdate(
    { egressId: info.egressId },
    { status: failed || !relative ? 'failed' : 'ready', file: relative, size: Number(file?.size || 0), durationSeconds: Math.round(Number(file?.duration || 0) / 1e9), endedAt: new Date() },
    { new: true }
  );
  if (doc && doc.status === 'ready') webhooks.emit(doc.organizationId, 'recording.ready', { class: { slug: doc.classSlug }, recordingId: String(doc._id), durationSeconds: doc.durationSeconds });
}

async function handleWebhook(event) {
  if (String(event.event || '').startsWith('egress_')) return handleEgressEvent(event);
  const type = String(event.event || '');
  const identity = webhookIdentity(event);
  const room = webhookRoomName(event);
  const goLive = classifyLiveEvent(type, identity);
  console.log('[livekit webhook]', {
    event: type,
    room,
    identity,
    ingressId: event.ingressInfo?.ingressId || null,
    action: goLive === true ? 'live' : goLive === false ? 'offline' : 'ignored',
  });
  const channel = await resolveWebhookChannel(event);
  if (!channel) {
    console.warn('[livekit webhook] unresolved channel', { event: type, room, identity });
    return;
  }

  const classForOrg = await Class.findOne({ channel }).select('organizationId slug title').lean();
  const orgId = classForOrg?.organizationId || null;
  const hookClass = { slug: classForOrg?.slug || channel, title: classForOrg?.title || '' };
  const evType = String(event.event || '').toLowerCase();
  if (['participant_joined', 'participant_left'].includes(evType) && !isIngressParticipant(webhookIdentity(event)) && !webhookIdentity(event).startsWith('staff:') && !webhookIdentity(event).startsWith('monitor:')) {
    webhooks.emit(orgId, evType === 'participant_joined' ? 'student.joined' : 'student.left', { class: hookClass, identity: webhookIdentity(event), name: event.participant?.name || '' });
  }
  const lifecycle = require('./classLifecycle');
  if (evType === 'participant_joined') {
    await lifecycle.onParticipantJoined(hookClass.slug, webhookIdentity(event)).catch(() => {});
  } else if (evType === 'participant_left') {
    await lifecycle.onParticipantLeft(hookClass.slug).catch(() => {});
  }
  await syncStudentAttendance(channel, event);
  if (goLive === null) return;
  webhooks.emit(orgId, goLive ? 'class.started' : 'class.ended', { class: hookClass });
  if (goLive) {
    await ensureLiveSession(channel, event);
  } else {
    await closeLiveSession(channel, event);
  }
  const target = await findStreamTarget(channel);
  if (target) {
    target.isLive = goLive;
    await target.save();
  }
}

module.exports = {
  createStudentToken,
  createStaffToken,
  roomService,
  ingressAudioOptions,
  ingressVideoOptions,
  ensureIngress,
  deleteIngress,
  handleWebhook,
  roomName,
  classifyLiveEvent,
  isIngressParticipant,
  getRoomTelemetry,
  getChannelTelemetry,
  disconnectStudent,
  syncChannelLiveState,
  startLiveStateSync,
};
