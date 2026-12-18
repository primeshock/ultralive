const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'unit-test-jwt-secret';
process.env.ROOM_SESSION_SECRET = process.env.ROOM_SESSION_SECRET || 'unit-test-room-secret';
process.env.WP_JOIN_SECRET = process.env.WP_JOIN_SECRET || 'unit-test-wp-secret';

const { sanitizePlanInput, isOrganizationExpired, isOrganizationActive, isStudioAllowed } = require('../src/utils/orgPlan');
const { getClientIp, normalizeIp } = require('../src/utils/clientIp');
const { canManageStreamTarget } = require('../src/utils/streamTarget');
const { signRoomSession, verifyRoomSession, verifyWpToken } = require('../src/utils/joinToken');
const { evaluateEmptyTimeout, EMPTY_TIMEOUT_MS, isRealParticipant, withEndLock } = require('../src/services/classLifecycle');
const { buildDeviceIdentity, stripDeviceSuffix, allocateDisplayName, clearReservationsForTest } = require('../src/utils/multiDevice');
const { resolveClassRole } = require('../src/utils/rbac');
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
  const prev = process.env.ENABLE_STUDIO_MODE;
  process.env.ENABLE_STUDIO_MODE = 'false';
  assert.equal(isStudioAllowed({ studioEnabled: true }, { allowStudioMode: true }), false);
  process.env.ENABLE_STUDIO_MODE = 'true';
  assert.equal(isStudioAllowed({ studioEnabled: true }, { allowStudioMode: false }), false);
  assert.equal(isStudioAllowed({ studioEnabled: false }, { allowStudioMode: true }), false);
  assert.equal(isStudioAllowed({ studioEnabled: true }, { allowStudioMode: true }), true);
  if (prev === undefined) delete process.env.ENABLE_STUDIO_MODE;
  else process.env.ENABLE_STUDIO_MODE = prev;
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

test('classLifecycle: enforces 30-minute empty-room timeout and duplicate termination lock', async () => {
  const now = Date.now();
  assert.equal(isRealParticipant('student:user-1'), true);
  assert.equal(isRealParticipant('staff:abc'), true);
  assert.equal(isRealParticipant('ingress:rtmp-1'), false);
  assert.equal(isRealParticipant('monitor:tok-1'), false);

  assert.equal(evaluateEmptyTimeout({ sessionActive: false, emptySince: new Date(now - EMPTY_TIMEOUT_MS - 1000) }, now), false);
  assert.equal(evaluateEmptyTimeout({ sessionActive: true, emptySince: null }, now), false);
  assert.equal(evaluateEmptyTimeout({ sessionActive: true, emptySince: new Date(now - EMPTY_TIMEOUT_MS + 5000) }, now), false);
  assert.equal(evaluateEmptyTimeout({ sessionActive: true, emptySince: new Date(now - EMPTY_TIMEOUT_MS) }, now), true);

  let runs = 0;
  let release;
  const gate = new Promise((r) => { release = r; });
  const first = withEndLock('math101', async () => { runs += 1; await gate; });
  const second = await withEndLock('math101', async () => { runs += 1; });
  assert.equal(second, false);
  release();
  assert.equal(await first, true);
  assert.equal(runs, 1);
});

test('multiDevice: generates independent device identities and race-safe numbered display names', () => {
  clearReservationsForTest();
  assert.equal(buildDeviceIdentity('user-42', 'dev-a', false), 'user-42');
  const idA = buildDeviceIdentity('user-42', 'dev-a', true);
  const idB = buildDeviceIdentity('user-42', 'dev-b', true);
  assert.notEqual(idA, idB);
  assert.equal(stripDeviceSuffix(idA), 'user-42');
  assert.equal(stripDeviceSuffix(`student:${idB}`), 'student:user-42');

  // Concurrent joins before LiveKit reflects them
  const n1 = allocateDisplayName({ channel: 'room1', baseName: 'Guest', identity: 'student:g1', existingParticipants: [] });
  const n2 = allocateDisplayName({ channel: 'room1', baseName: 'Guest', identity: 'student:g2', existingParticipants: [] });
  const n3 = allocateDisplayName({ channel: 'room1', baseName: 'Guest', identity: 'student:g3', existingParticipants: [] });
  assert.equal(n1, 'Guest');
  assert.equal(n2, 'Guest 2');
  assert.equal(n3, 'Guest 3');

  // Reconnecting device keeps its existing name
  const reconnect = allocateDisplayName({
    channel: 'room1',
    baseName: 'Guest',
    identity: 'student:g2',
    existingParticipants: [
      { identity: 'student:g1', name: 'Guest' },
      { identity: 'student:g2', name: 'Guest 2' },
    ],
  });
  assert.equal(reconnect, 'Guest 2');

  // Slot reuse when Guest 2 disconnects
  clearReservationsForTest();
  const reused = allocateDisplayName({
    channel: 'room1',
    baseName: 'Guest',
    identity: 'student:g4',
    existingParticipants: [
      { identity: 'student:g1', name: 'Guest' },
      { identity: 'student:g3', name: 'Guest 3' },
    ],
  });
  assert.equal(reused, 'Guest 2');
});

test('rbac: enforces strict classroom-level isolation, presenter separation, and multi-tenant boundaries', () => {
  const classA = {
    constructor: { modelName: 'Class' },
    slug: 'class_a',
    organizationId: 'org-1',
    adminIds: ['admin-a', 'admin-shared'],
    presenterUserIds: ['pres-a', 'dual-user'],
  };
  const classB = {
    constructor: { modelName: 'Class' },
    slug: 'class_b',
    organizationId: 'org-1',
    adminIds: ['admin-b', 'dual-user'],
    presenterUserIds: ['pres-b'],
  };
  const classC = {
    constructor: { modelName: 'Class' },
    slug: 'class_c',
    organizationId: 'org-1',
    adminIds: [],
    presenterUserIds: [],
  };
  const classOtherOrg = {
    constructor: { modelName: 'Class' },
    slug: 'class_other',
    organizationId: 'org-2',
    adminIds: ['admin-a'],
    presenterUserIds: [],
  };

  // 1. Classroom A admin -> allowed in Class A, strictly DENIED in Class B
  const adminA = { _id: 'admin-a', role: 'ADMIN_L2', organizationId: 'org-1', status: 'ACTIVE' };
  assert.deepEqual(resolveClassRole(adminA, classA), { allowed: true, classRole: 'class_admin', isStaff: true, isPresenter: false, canManageSettings: true });
  assert.equal(resolveClassRole(adminA, classB).allowed, false);
  assert.equal(resolveClassRole(adminA, classB).isStaff, false);
  assert.equal(resolveClassRole(adminA, classOtherOrg).allowed, false);

  // 2. Classroom A presenter -> presenter in Class A (NO staff/admin rights), strictly DENIED in Class B
  const presA = { _id: 'pres-a', role: 'PRESENTER', organizationId: 'org-1', status: 'ACTIVE' };
  assert.deepEqual(resolveClassRole(presA, classA), { allowed: true, classRole: 'presenter', isStaff: false, isPresenter: true, canManageSettings: false });
  assert.equal(resolveClassRole(presA, classB).allowed, false);

  // 3. System admins (SUPER_OWNER, ORGANIZATION_OWNER, ADMIN_L1) -> authorized in own org, denied in other org
  const orgAdmin = { _id: 'sys-1', role: 'ADMIN_L1', organizationId: 'org-1', status: 'ACTIVE' };
  assert.equal(resolveClassRole(orgAdmin, classA).classRole, 'system_admin');
  assert.equal(resolveClassRole(orgAdmin, classB).isStaff, true);
  assert.equal(resolveClassRole(orgAdmin, classOtherOrg).allowed, false);

  const superAdmin = { _id: 'super-1', role: 'SUPER_OWNER', status: 'ACTIVE' };
  assert.equal(resolveClassRole(superAdmin, classOtherOrg).isStaff, true);

  // 4. Same user has different roles in different classrooms (Presenter in A, Admin in B, Denied in C)
  const dualUser = { _id: 'dual-user', role: 'ADMIN_L2', organizationId: 'org-1', status: 'ACTIVE' };
  assert.equal(resolveClassRole(dualUser, classA).classRole, 'presenter');
  assert.equal(resolveClassRole(dualUser, classA).isStaff, false);
  assert.equal(resolveClassRole(dualUser, classB).classRole, 'class_admin');
  assert.equal(resolveClassRole(dualUser, classB).isStaff, true);
  assert.equal(resolveClassRole(dualUser, classC).allowed, false);

  // 5. Multiple administrators manage the same classroom
  const sharedAdmin = { _id: 'admin-shared', role: 'ADMIN_L2', organizationId: 'org-1', status: 'ACTIVE' };
  assert.equal(resolveClassRole(sharedAdmin, classA).isStaff, true);

  // 6. Disabled user is always denied even if still listed in adminIds
  const disabledAdmin = { _id: 'admin-a', role: 'ADMIN_L2', organizationId: 'org-1', status: 'DISABLED' };
  assert.equal(resolveClassRole(disabledAdmin, classA).allowed, false);
});
