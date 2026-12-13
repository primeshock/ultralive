const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'unit-test-jwt-secret';
process.env.ROOM_SESSION_SECRET = process.env.ROOM_SESSION_SECRET || 'unit-test-room-secret';
process.env.WP_JOIN_SECRET = process.env.WP_JOIN_SECRET || 'unit-test-wp-secret';

const { sanitizePlanInput, isOrganizationExpired, isOrganizationActive, isStudioAllowed } = require('../src/utils/orgPlan');
const { getClientIp, normalizeIp } = require('../src/utils/clientIp');
const { canManageStreamTarget } = require('../src/utils/streamTarget');
const { signRoomSession, verifyRoomSession, verifyWpToken } = require('../src/utils/joinToken');
const crypto = require('node:crypto');

test('orgPlan: sanitizes and clamps quotas safely', () => {
  const plan = sanitizePlanInput({
    name: '  Enterprise  ',
    maxStudents: 500,
    maxConcurrentWebcams: 12,
    maxClasses: 50,
    maxConcurrentUsers: 1000,
    allowStudioMode: true,
    allowRecording: false,
  });
  assert.equal(plan.name, 'Enterprise');
  assert.equal(plan.maxStudents, 500);
  assert.equal(plan.maxConcurrentWebcams, 12);
  assert.equal(plan.maxClasses, 50);
  assert.equal(plan.maxConcurrentUsers, 1000);
  assert.equal(plan.allowStudioMode, true);
  assert.equal(plan.allowRecording, false);

  const clamped = sanitizePlanInput({ maxStudents: -5, maxConcurrentWebcams: 0 });
  assert.equal(clamped.maxStudents, 1);
  assert.equal(clamped.maxConcurrentWebcams, 1);
});

test('orgPlan: detects expired and disabled organizations', () => {
  const past = new Date(Date.now() - 60_000).toISOString();
  const future = new Date(Date.now() + 3600_000).toISOString();
  assert.equal(isOrganizationExpired({ plan: { expiresAt: past } }), true);
  assert.equal(isOrganizationActive({ status: 'ACTIVE', plan: { expiresAt: past } }), false);
  assert.equal(isOrganizationActive({ status: 'DISABLED', plan: { expiresAt: future } }), false);
  assert.equal(isOrganizationActive({ status: 'ACTIVE', plan: { expiresAt: future } }), true);
});

test('orgPlan: enforces studio mode gating at both org plan and class levels', () => {
  assert.equal(isStudioAllowed({ studioEnabled: true }, { allowStudioMode: false }), false);
  assert.equal(isStudioAllowed({ studioEnabled: false }, { allowStudioMode: true }), false);
  assert.equal(isStudioAllowed({ studioEnabled: true }, { allowStudioMode: true }), true);
});

test('clientIp: extracts and normalizes proxy IPs cleanly', () => {
  assert.equal(normalizeIp('::ffff:192.168.1.5'), '192.168.1.5');
  assert.equal(getClientIp({ headers: { 'x-forwarded-for': '::ffff:37.202.246.54, 10.0.0.1' } }), '37.202.246.54');
  assert.equal(getClientIp({ headers: { 'x-real-ip': '185.10.20.30' } }), '185.10.20.30');
  assert.equal(getClientIp({ ip: '::ffff:127.0.0.1' }), '127.0.0.1');
});

test('streamTarget: enforces strict multi-tenant & per-class ADMIN_L2 scoping', () => {
  const classTarget = {
    constructor: { modelName: 'Class' },
    organizationId: 'org-1',
    ownerId: 'owner-1',
    adminIds: ['op-1'],
  };
  assert.equal(canManageStreamTarget({ user: { _id: 'u1', role: 'ORGANIZATION_OWNER', organizationId: 'org-1' } }, classTarget), true);
  assert.equal(canManageStreamTarget({ user: { _id: 'u2', role: 'ORGANIZATION_OWNER', organizationId: 'org-2' } }, classTarget), false);
  assert.equal(canManageStreamTarget({ user: { _id: 'op-1', role: 'ADMIN_L2', organizationId: 'org-1' } }, classTarget), true);
  assert.equal(canManageStreamTarget({ user: { _id: 'op-2', role: 'ADMIN_L2', organizationId: 'org-1' } }, classTarget), false);
  assert.equal(canManageStreamTarget({ user: { _id: 'op-1', role: 'ADMIN_L2', organizationId: 'org-2' } }, classTarget), false);
});

test('joinToken: signs and verifies room sessions and WP HMAC tokens', () => {
  const jwt = signRoomSession({ channel: 'math101', externalUserId: 'guest-1', sessionId: 's1', deviceId: 'd1' });
  const decoded = verifyRoomSession(jwt);
  assert.equal(decoded.channel, 'math101');
  assert.equal(decoded.externalUserId, 'guest-1');

  const payloadB64 = Buffer.from(JSON.stringify({ channel: 'math101', userId: 'wp-9', displayName: 'Ali', exp: Math.floor(Date.now() / 1000) + 300 })).toString('base64url');
  const sig = crypto.createHmac('sha256', process.env.WP_JOIN_SECRET).update(payloadB64).digest('hex');
  const wp = verifyWpToken(`${payloadB64}.${sig}`);
  assert.equal(wp.userId, 'wp-9');
  assert.equal(wp.displayName, 'Ali');
});
