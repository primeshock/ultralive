const express = require('express');
const mongoose = require('mongoose');
const crypto = require('crypto');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireRole } = require('../middleware/requireRole');
const User = require('../models/User');
const Student = require('../models/Student');
const StudentGroup = require('../models/StudentGroup');
const Class = require('../models/Class');
const ClassEnrollment = require('../models/ClassEnrollment');
const Organization = require('../models/Organization');
const Recording = require('../models/Recording');
const { recordingsDir } = require('../config/env');
const { hashPassword, comparePassword } = require('../utils/password');
const { generateStreamKey } = require('../utils/streamKey');
const { isSuperOwner } = require('../utils/organizationScope');
const { assertOrganizationActive, getEffectivePlan, isOrganizationExpired } = require('../utils/orgPlan');
const { logoUpload, isPng } = require('../utils/upload');
const fs = require('fs/promises');
const path = require('path');

const router = express.Router();
const STAFF_ROLES = ['SUPER_OWNER', 'ORGANIZATION_OWNER', 'ADMIN_L1', 'ADMIN_L2'];
const ADMIN_ROLES = ['ADMIN_L1', 'ADMIN_L2', 'PRESENTER'];
const ORG_ADMIN_ROLES = ['SUPER_OWNER', 'ORGANIZATION_OWNER', 'ADMIN_L1'];
const USERNAME_RE = /^[a-z0-9_]{3,24}$/i;
const APPEARANCE_KEYS = ['preset', 'backgroundDarkness', 'glassOpacity', 'glassBlur', 'glowIntensity', 'backgroundUrl', 'accentColor', 'panelColor'];

router.use(requireAuth, requireRole(...STAFF_ROLES));

function organizationIdFor(req) {
  if (isSuperOwner(req.user)) return req.organizationContext?._id || null;
  return req.user.organizationId || null;
}

function requireOrganization(req, res) {
  const organizationId = organizationIdFor(req);
  if (!organizationId) {
    res.status(400).json({ error: 'ابتدا سازمان را انتخاب کنید.' });
    return null;
  }
  return organizationId;
}

function canManageAdmin(req, admin) {
  if (!admin || String(admin.organizationId) !== String(organizationIdFor(req))) return false;
  if (req.user.role === 'ORGANIZATION_OWNER' || isSuperOwner(req.user)) return ADMIN_ROLES.includes(admin.role);
  return req.user.role === 'ADMIN_L1' && ['ADMIN_L2', 'PRESENTER'].includes(admin.role);
}

function canManageStudents(req) {
  return STAFF_ROLES.includes(req.user.role);
}

function cleanAppearance(value) {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(APPEARANCE_KEYS.filter((key) => value[key] !== undefined).map((key) => [key, value[key]]));
}

function serializeAdmin(admin) {
  return { id: admin._id, username: admin.username, displayName: admin.displayName, role: admin.role, status: admin.status, parentAdminId: admin.parentAdminId, createdAt: admin.createdAt };
}

function serializeStudent(student) {
  return {
    id: student._id,
    userId: student.userId?._id || student.userId || null,
    externalId: student.externalId,
    name: student.name,
    phone: student.phone || '',
    username: student.userId?.username || student.username,
    status: student.status,
    organizationId: student.organizationId,
    groups: student.groups || [],
    createdAt: student.createdAt,
    updatedAt: student.updatedAt,
  };
}

async function loadStudent(req, res) {
  const organizationId = requireOrganization(req, res);
  if (!organizationId || !mongoose.isValidObjectId(req.params.id)) return null;
  const student = await Student.findOne({ _id: req.params.id, organizationId }).populate('userId', 'username displayName status');
  if (!student) res.status(404).json({ error: 'دانش‌آموز پیدا نشد.' });
  return student;
}

async function loadGroup(req, res) {
  const organizationId = requireOrganization(req, res);
  if (!organizationId || !mongoose.isValidObjectId(req.params.id)) return null;
  const group = await StudentGroup.findOne({ _id: req.params.id, organizationId });
  if (!group) res.status(404).json({ error: 'گروه پیدا نشد.' });
  return group;
}

async function loadClass(req, res) {
  const organizationId = requireOrganization(req, res);
  if (!organizationId || !mongoose.isValidObjectId(req.params.classId)) return null;
  const classDoc = await Class.findOne({ _id: req.params.classId, organizationId });
  if (!classDoc) {
    res.status(404).json({ error: 'کلاس پیدا نشد.' });
    return null;
  }
  const { resolveClassRole } = require('../utils/rbac');
  const resolved = resolveClassRole(req.user, classDoc, { orgContext: req.organizationContext || null });
  if (!resolved.isStaff) {
    res.status(403).json({ error: 'شما به مدیریت این کلاس دسترسی ندارید.' });
    return null;
  }
  return classDoc;
}

router.get('/settings', async (req, res) => {
  const organizationId = requireOrganization(req, res);
  if (!organizationId) return;
  const [organization, studentCount, classCount, adminCount] = await Promise.all([
    Organization.findById(organizationId).select('name brandName slug status logoVersion classAppearance guestAccessDefault plan'),
    Student.countDocuments({ organizationId }),
    Class.countDocuments({ organizationId }),
    User.countDocuments({ organizationId, role: { $in: ADMIN_ROLES } }),
  ]);
  if (!organization) return res.status(404).json({ error: 'سازمان پیدا نشد.' });
  const plan = getEffectivePlan(organization);
  res.json({
    organization: { ...organization.toObject(), plan, expired: isOrganizationExpired(organization) },
    plan,
    usage: { students: studentCount, classes: classCount, admins: adminCount },
    logoUrl: organization.logoVersion ? `/api/organization-logos/${organization._id}.png?v=${organization.logoVersion}` : null,
  });
});

router.patch('/settings', async (req, res) => {
  if (!ORG_ADMIN_ROLES.includes(req.user.role)) return res.status(403).json({ error: 'فقط مدیر کل سازمان می‌تواند تنظیمات سازمان را تغییر دهد.' });
  const organizationId = requireOrganization(req, res);
  if (!organizationId) return;
  const organization = await Organization.findById(organizationId);
  if (!organization) return res.status(404).json({ error: 'سازمان پیدا نشد.' });
  if (req.body?.brandName !== undefined) organization.brandName = String(req.body.brandName || '').trim().slice(0, 120);
  if (req.body?.classAppearance !== undefined) organization.classAppearance = cleanAppearance(req.body.classAppearance);
  if (typeof req.body?.guestAccessDefault === 'boolean') organization.guestAccessDefault = req.body.guestAccessDefault;
  await organization.save();
  res.json({ organization, logoUrl: organization.logoVersion ? `/api/organization-logos/${organization._id}.png?v=${organization.logoVersion}` : null });
});

router.post('/logo', logoUpload.single('logo'), async (req, res) => {
  if (!ORG_ADMIN_ROLES.includes(req.user.role)) return res.status(403).json({ error: 'فقط مدیر کل سازمان می‌تواند لوگو را تغییر دهد.' });
  const organizationId = requireOrganization(req, res);
  if (!organizationId) return;
  if (!req.file || !isPng(req.file.buffer)) return res.status(400).json({ error: 'فایل PNG سازمان لازم است.' });
  const organization = await Organization.findById(organizationId);
  if (!organization) return res.status(404).json({ error: 'سازمان پیدا نشد.' });
  const dir = path.join(process.cwd(), 'media', 'organizations');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, `${organization._id}.png`), req.file.buffer);
  organization.logoVersion += 1;
  await organization.save();
  res.json({ logoUrl: `/api/organization-logos/${organization._id}.png?v=${organization.logoVersion}`, organization });
});

router.get('/admins', async (req, res) => {
  const organizationId = requireOrganization(req, res);
  if (!organizationId) return;
  const filter = { organizationId, role: { $in: ADMIN_ROLES } };
  if (req.user.role === 'ADMIN_L1') filter.role = { $in: ['ADMIN_L2', 'PRESENTER'] };
  else if (req.user.role === 'ADMIN_L2') return res.json([]);
  const users = await User.find(filter).sort({ createdAt: -1 });
  const classes = await Class.find({ organizationId }).select('title slug adminIds presenterUserIds').lean();
  res.json(users.map((u) => {
    const uid = String(u._id);
    const adminClasses = classes.filter((c) => (c.adminIds || []).some((id) => String(id) === uid)).map((c) => ({ id: c._id, title: c.title, slug: c.slug }));
    const presenterClasses = classes.filter((c) => (c.presenterUserIds || []).some((id) => String(id) === uid)).map((c) => ({ id: c._id, title: c.title, slug: c.slug }));
    return { ...serializeAdmin(u), adminClasses, presenterClasses };
  }));
});

router.post('/admins', async (req, res) => {
  const organizationId = requireOrganization(req, res);
  if (!organizationId) return;
  const username = String(req.body?.username || '').trim().toLowerCase();
  const displayName = String(req.body?.displayName || username).trim().slice(0, 80);
  const password = req.body?.password;
  const requestedRole = String(req.body?.role || 'ADMIN_L2');
  const role = ['ADMIN_L1', 'ADMIN_L2', 'PRESENTER'].includes(requestedRole) ? requestedRole : 'ADMIN_L2';
  if (!USERNAME_RE.test(username) || typeof password !== 'string' || password.length < 8) return res.status(400).json({ error: 'یوزرنیم معتبر و رمز حداقل ۸ کاراکتر لازم است.' });
  if (role === 'ADMIN_L1' && !['ORGANIZATION_OWNER', 'SUPER_OWNER'].includes(req.user.role)) return res.status(403).json({ error: 'فقط مالک سازمان می‌تواند مدیر سیستمی سازمان بسازد.' });
  if (['ADMIN_L2', 'PRESENTER'].includes(role) && !ORG_ADMIN_ROLES.includes(req.user.role)) return res.status(403).json({ error: 'شما اجازه ساخت این سطح کاربری را ندارید.' });
  if (await User.findOne({ username })) return res.status(409).json({ error: 'این یوزرنیم قبلاً استفاده شده است.' });
  const admin = await User.create({ username, passwordHash: await hashPassword(password), streamKey: generateStreamKey(), displayName: displayName || username, role, organizationId, parentAdminId: ['ADMIN_L2', 'PRESENTER'].includes(role) && req.user.role === 'ADMIN_L1' ? req.user._id : null });
  res.status(201).json(serializeAdmin(admin));
});

router.patch('/admins/:id', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'مدیر پیدا نشد.' });
  const admin = await User.findById(req.params.id);
  if (!canManageAdmin(req, admin)) return res.status(404).json({ error: 'مدیر پیدا نشد.' });
  const { username, password, displayName, status } = req.body || {};
  if (username !== undefined) {
    const next = String(username).trim().toLowerCase();
    if (!USERNAME_RE.test(next)) return res.status(400).json({ error: 'یوزرنیم نامعتبر است.' });
    if (await User.findOne({ username: next, _id: { $ne: admin._id } })) return res.status(409).json({ error: 'این یوزرنیم قبلاً استفاده شده است.' });
    admin.username = next;
  }
  if (displayName !== undefined) admin.displayName = String(displayName).trim().slice(0, 80);
  if (password !== undefined) {
    if (typeof password !== 'string' || password.length < 8) return res.status(400).json({ error: 'رمز عبور حداقل ۸ کاراکتر لازم است.' });
    admin.passwordHash = await hashPassword(password);
  }
  if (status !== undefined) {
    if (!['ACTIVE', 'DISABLED'].includes(status)) return res.status(400).json({ error: 'وضعیت نامعتبر است.' });
    admin.status = status;
  }
  await admin.save();
  res.json(serializeAdmin(admin));
});

router.delete('/admins/:id', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'مدیر پیدا نشد.' });
  const admin = await User.findById(req.params.id);
  if (!canManageAdmin(req, admin)) return res.status(404).json({ error: 'مدیر پیدا نشد.' });
  await Promise.all([
    Class.updateMany(
      { organizationId: admin.organizationId },
      { $pull: { adminIds: admin._id, presenterUserIds: admin._id } }
    ),
    User.deleteOne({ _id: admin._id }),
  ]);
  res.json({ ok: true });
});

router.get('/students', async (req, res) => {
  const organizationId = requireOrganization(req, res);
  if (!organizationId) return;
  const query = String(req.query?.q || '').trim();
  const filter = { organizationId };
  if (query) filter.$or = [{ name: new RegExp(query, 'i') }, { externalId: new RegExp(query, 'i') }];
  res.json((await Student.find(filter).populate('userId', 'username status').sort({ createdAt: -1 })).map(serializeStudent));
});

router.post('/students', async (req, res) => {
  const organizationId = requireOrganization(req, res);
  if (!organizationId || !canManageStudents(req)) return;
  const { plan } = await assertOrganizationActive(organizationId);
  const currentCount = await Student.countDocuments({ organizationId });
  if (currentCount >= plan.maxStudents) {
    return res.status(403).json({ error: `سقف مجاز تعریف دانش‌آموز در پلن این سازمان (${plan.maxStudents} نفر) تکمیل شده است.` });
  }
  const username = String(req.body?.username || '').trim().toLowerCase();
  const password = req.body?.password;
  const externalId = String(req.body?.externalId || username).trim();
  const name = String(req.body?.name || username).trim();
  const phone = String(req.body?.phone || '').trim().slice(0, 24);
  if (!USERNAME_RE.test(username) || typeof password !== 'string' || password.length < 8 || !externalId || !name) return res.status(400).json({ error: 'نام کاربری، نام، شناسه و رمز معتبر لازم است.' });
  if (await User.findOne({ username })) return res.status(409).json({ error: 'این یوزرنیم قبلاً استفاده شده است.' });
  if (await Student.findOne({ externalId, organizationId })) return res.status(409).json({ error: 'این شناسه دانش‌آموز قبلاً استفاده شده است.' });
  const user = await User.create({ username, passwordHash: await hashPassword(password), streamKey: generateStreamKey(), displayName: name, role: 'STUDENT', organizationId });
  try {
    const student = await Student.create({ externalId, name, phone, userId: user._id, organizationId });
    await student.populate('userId', 'username status');
    res.status(201).json(serializeStudent(student));
  } catch (error) {
    await User.deleteOne({ _id: user._id });
    if (error.code === 11000) return res.status(409).json({ error: 'شناسه دانش‌آموز قبلاً استفاده شده است.' });
    throw error;
  }
});

router.patch('/students/:id', async (req, res) => {
  const student = await loadStudent(req, res);
  if (!student) return;
  const user = student.userId;
  if (req.body?.name !== undefined) { student.name = String(req.body.name).trim().slice(0, 160); if (user) user.displayName = student.name; }
  if (req.body?.phone !== undefined) { student.phone = String(req.body.phone).trim().slice(0, 24); }
  if (req.body?.externalId !== undefined) {
    const externalId = String(req.body.externalId).trim();
    if (!externalId) return res.status(400).json({ error: 'شناسه دانش‌آموز لازم است.' });
    const exists = await Student.findOne({ externalId, organizationId: student.organizationId, _id: { $ne: student._id } });
    if (exists) return res.status(409).json({ error: 'این شناسه قبلاً استفاده شده است.' });
    student.externalId = externalId;
  }
  if (req.body?.status !== undefined) { if (!['ACTIVE', 'DISABLED'].includes(req.body.status)) return res.status(400).json({ error: 'وضعیت نامعتبر است.' }); student.status = req.body.status; if (user) user.status = req.body.status; }
  if (req.body?.password !== undefined) { if (typeof req.body.password !== 'string' || req.body.password.length < 8) return res.status(400).json({ error: 'رمز حداقل ۸ کاراکتر لازم است.' }); if (user) user.passwordHash = await hashPassword(req.body.password); }
  await student.save(); if (user) await user.save(); await student.populate('userId', 'username status');
  res.json(serializeStudent(student));
});

router.delete('/students/:id', async (req, res) => {
  const student = await loadStudent(req, res);
  if (!student) return;
  const userId = student.userId?._id || student.userId || null;
  await Promise.all([
    ClassEnrollment.deleteMany({ studentId: student._id }),
    StudentGroup.updateMany({ organizationId: student.organizationId }, { $pull: { studentIds: student._id } }),
    userId ? Class.updateMany({ organizationId: student.organizationId }, { $pull: { adminIds: userId, presenterUserIds: userId } }) : Promise.resolve(),
    Student.deleteOne({ _id: student._id }),
    userId ? User.deleteOne({ _id: userId }) : Promise.resolve(),
  ]);
  res.json({ ok: true });
});

router.get('/groups', async (req, res) => {
  const organizationId = requireOrganization(req, res);
  if (!organizationId) return;
  res.json(await StudentGroup.find({ organizationId }).populate('studentIds', 'name externalId status').sort({ name: 1 }));
});

router.post('/groups', async (req, res) => {
  const organizationId = requireOrganization(req, res);
  if (!organizationId) return;
  const name = String(req.body?.name || '').trim();
  if (!name || name.length > 120) return res.status(400).json({ error: 'نام گروه نامعتبر است.' });
  try { res.status(201).json(await StudentGroup.create({ organizationId, name })); } catch (error) { if (error.code === 11000) return res.status(409).json({ error: 'این گروه قبلاً ساخته شده است.' }); throw error; }
});

router.patch('/groups/:id', async (req, res) => { const group = await loadGroup(req, res); if (!group) return; const name = String(req.body?.name || '').trim(); if (!name) return res.status(400).json({ error: 'نام گروه لازم است.' }); group.name = name; await group.save(); res.json(group); });
router.delete('/groups/:id', async (req, res) => { const group = await loadGroup(req, res); if (!group) return; await group.deleteOne(); res.json({ ok: true }); });

router.post('/groups/:id/students', async (req, res) => {
  const group = await loadGroup(req, res); if (!group) return;
  const student = await Student.findOne({ _id: req.body?.studentId, organizationId: group.organizationId });
  if (!student) return res.status(404).json({ error: 'دانش‌آموز پیدا نشد.' });
  await StudentGroup.updateOne({ _id: group._id }, { $addToSet: { studentIds: student._id } });
  res.json(await StudentGroup.findById(group._id).populate('studentIds', 'name externalId status'));
});
router.delete('/groups/:id/students/:studentId', async (req, res) => { const group = await loadGroup(req, res); if (!group) return; await StudentGroup.updateOne({ _id: group._id }, { $pull: { studentIds: req.params.studentId } }); res.json({ ok: true }); });

router.get('/classes/:classId/students', async (req, res) => { const classDoc = await loadClass(req, res); if (!classDoc) return; const enrollments = await ClassEnrollment.find({ classId: classDoc._id, organizationId: classDoc.organizationId }).populate('studentId', 'name externalId phone status userId').sort({ createdAt: -1 }); res.json(enrollments); });
router.post('/classes/:classId/students', async (req, res) => { const classDoc = await loadClass(req, res); if (!classDoc) return; const student = await Student.findOne({ _id: req.body?.studentId, organizationId: classDoc.organizationId }); if (!student) return res.status(404).json({ error: 'دانش‌آموز پیدا نشد.' }); try { const enrollment = await ClassEnrollment.create({ classId: classDoc._id, studentId: student._id, organizationId: classDoc.organizationId, assignedBy: req.user._id }); await enrollment.populate('studentId', 'name externalId phone status userId'); res.status(201).json(enrollment); } catch (error) { if (error.code === 11000) return res.status(409).json({ error: 'دانش‌آموز قبلاً به کلاس دسترسی دارد.' }); throw error; } });
router.delete('/classes/:classId/students/:studentId', async (req, res) => { const classDoc = await loadClass(req, res); if (!classDoc) return; await ClassEnrollment.deleteOne({ classId: classDoc._id, studentId: req.params.studentId, organizationId: classDoc.organizationId }); res.json({ ok: true }); });

router.post('/classes/:classId/groups', async (req, res) => {
  const classDoc = await loadClass(req, res);
  if (!classDoc) return;
  const group = await StudentGroup.findOne({ _id: req.body?.groupId, organizationId: classDoc.organizationId });
  if (!group) return res.status(404).json({ error: 'گروه پیدا نشد.' });
  let added = 0;
  for (const studentId of group.studentIds || []) {
    try {
      await ClassEnrollment.create({ classId: classDoc._id, studentId, organizationId: classDoc.organizationId, assignedBy: req.user._id });
      added += 1;
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }
  res.json({ ok: true, added });
});

// Helper: synchronize live LiveKit room state when a user's classroom role is updated or revoked mid-session
async function syncLiveClassRoleChange(classDoc, userId, nextRole) {
  try {
    const { roomService, roomName } = require('../services/livekit');
    const { TrackSource, DataPacket_Kind } = require('livekit-server-sdk');
    const { stripDeviceSuffix } = require('../utils/multiDevice');
    const room = roomName(classDoc.slug);
    const participants = await roomService().listParticipants(room).catch(() => []);
    const uid = String(userId);
    for (const p of participants) {
      const base = stripDeviceSuffix(p.identity);
      const isTargetStaff = base === `staff:${uid}`;
      const isTargetStudent = base === `student:user-${uid}`;
      if (!isTargetStaff && !isTargetStudent) continue;

      if (nextRole === 'removed') {
        await roomService().removeParticipant(room, p.identity).catch(() => {});
      } else if (nextRole === 'presenter' && isTargetStaff) {
        // Downgraded from class_admin to presenter while connected: disconnect staff session so they reconnect with presenter token
        await roomService().removeParticipant(room, p.identity).catch(() => {});
      } else if (nextRole === 'presenter' && isTargetStudent) {
        await roomService().updateParticipant(room, p.identity, undefined, {
          canPublish: true,
          canSubscribe: true,
          canPublishData: true,
          canUpdateMetadata: true,
          canPublishSources: [TrackSource.CAMERA, TrackSource.MICROPHONE, TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO],
        }).catch(() => {});
      }
    }
    const payload = new TextEncoder().encode(JSON.stringify({ type: 'presenters', list: classDoc.settings?.presenters || [] }));
    await roomService().sendData(room, payload, DataPacket_Kind.RELIABLE, { topic: 'class', destinationIdentities: [] }).catch(() => {});
  } catch {
    // Room may not be active; persisted Class record is authoritative on next join.
  }
}

function syncPresenterSettings(classDoc) {
  const dynamicPresenters = (classDoc.settings?.presenters || []).filter((id) => !String(id).startsWith('student:user-'));
  const combined = new Set(dynamicPresenters);
  for (const uid of classDoc.presenterUserIds || []) combined.add(`student:user-${uid}`);
  classDoc.settings = { ...(classDoc.settings || {}), presenters: [...combined] };
  classDoc.markModified('settings');
}

// Classroom-first personnel management (Step 2 of redesigned Admin UI)
router.get('/classes/:classId/personnel', async (req, res) => {
  const classDoc = await loadClass(req, res);
  if (!classDoc) return;
  const adminIdSet = new Set((classDoc.adminIds || []).map(String));
  const presenterIdSet = new Set((classDoc.presenterUserIds || []).map(String));
  const q = String(req.query?.q || '').trim().toLowerCase();

  const orgUsers = await User.find({
    organizationId: classDoc.organizationId,
    role: { $in: ['ADMIN_L2', 'PRESENTER', 'STUDENT', 'admin', 'teacher'] },
    status: 'ACTIVE',
  }).select('username displayName role status createdAt').sort({ displayName: 1, username: 1 }).lean();

  const personnel = [];
  const candidates = [];

  for (const u of orgUsers) {
    const uid = String(u._id);
    const entry = {
      userId: uid,
      username: u.username,
      displayName: u.displayName || u.username,
      globalRole: u.role,
      status: u.status,
      classRole: adminIdSet.has(uid) ? 'class_admin' : presenterIdSet.has(uid) ? 'presenter' : null,
    };
    if (entry.classRole) {
      personnel.push(entry);
    } else if (!q || entry.username.toLowerCase().includes(q) || entry.displayName.toLowerCase().includes(q)) {
      candidates.push(entry);
    }
  }

  res.json({
    classId: String(classDoc._id),
    classTitle: classDoc.title,
    classSlug: classDoc.slug,
    personnel,
    candidates,
  });
});

router.post('/classes/:classId/personnel', async (req, res) => {
  const classDoc = await loadClass(req, res);
  if (!classDoc) return;
  if (!ORG_ADMIN_ROLES.includes(req.user.role)) {
    return res.status(403).json({ error: 'فقط مالک سازمان یا مدیر کل سازمان می‌تواند پرسنل کلاس را تعیین کند.' });
  }
  const { userId, role } = req.body || {};
  if (!mongoose.isValidObjectId(userId) || !['class_admin', 'presenter'].includes(role)) {
    return res.status(400).json({ error: 'کاربر یا نقش نامعتبر است.' });
  }
  const targetUser = await User.findOne({ _id: userId, organizationId: classDoc.organizationId, status: 'ACTIVE' }).select('_id role username displayName');
  if (!targetUser) return res.status(404).json({ error: 'کاربر در این سازمان پیدا نشد.' });
  if (['SUPER_OWNER', 'owner', 'ORGANIZATION_OWNER', 'ADMIN_L1'].includes(targetUser.role)) {
    return res.status(400).json({ error: 'مدیران سیستمی سازمان به‌صورت خودکار به همه کلاس‌ها دسترسی دارند.' });
  }

  const uid = String(targetUser._id);
  const nextAdmins = (classDoc.adminIds || []).map(String).filter((id) => id !== uid);
  const nextPresenters = (classDoc.presenterUserIds || []).map(String).filter((id) => id !== uid);
  if (role === 'class_admin') nextAdmins.push(uid);
  else nextPresenters.push(uid);

  classDoc.adminIds = [...new Set(nextAdmins)];
  classDoc.presenterUserIds = [...new Set(nextPresenters)];
  syncPresenterSettings(classDoc);
  await classDoc.save();
  await syncLiveClassRoleChange(classDoc, uid, role);
  res.status(201).json({ ok: true, userId: uid, role });
});

router.patch('/classes/:classId/personnel/:userId', async (req, res) => {
  const classDoc = await loadClass(req, res);
  if (!classDoc) return;
  if (!ORG_ADMIN_ROLES.includes(req.user.role)) {
    return res.status(403).json({ error: 'فقط مالک سازمان یا مدیر کل سازمان می‌تواند نقش پرسنل کلاس را تغییر دهد.' });
  }
  const { userId } = req.params;
  const { role } = req.body || {};
  if (!mongoose.isValidObjectId(userId) || !['class_admin', 'presenter'].includes(role)) {
    return res.status(400).json({ error: 'نقش نامعتبر است.' });
  }
  const targetUser = await User.findOne({ _id: userId, organizationId: classDoc.organizationId }).select('_id');
  if (!targetUser) return res.status(404).json({ error: 'کاربر پیدا نشد.' });

  const uid = String(targetUser._id);
  const nextAdmins = (classDoc.adminIds || []).map(String).filter((id) => id !== uid);
  const nextPresenters = (classDoc.presenterUserIds || []).map(String).filter((id) => id !== uid);
  if (role === 'class_admin') nextAdmins.push(uid);
  else nextPresenters.push(uid);

  // Never mutate targetUser.role (global role stays untouched)
  classDoc.adminIds = [...new Set(nextAdmins)];
  classDoc.presenterUserIds = [...new Set(nextPresenters)];
  syncPresenterSettings(classDoc);
  await classDoc.save();
  await syncLiveClassRoleChange(classDoc, uid, role);
  res.json({ ok: true, userId: uid, role });
});

router.delete('/classes/:classId/personnel/:userId', async (req, res) => {
  const classDoc = await loadClass(req, res);
  if (!classDoc) return;
  if (!ORG_ADMIN_ROLES.includes(req.user.role)) {
    return res.status(403).json({ error: 'فقط مالک سازمان یا مدیر کل سازمان می‌تواند پرسنل کلاس را حذف کند.' });
  }
  const uid = String(req.params.userId || '');
  classDoc.adminIds = (classDoc.adminIds || []).map(String).filter((id) => id !== uid);
  classDoc.presenterUserIds = (classDoc.presenterUserIds || []).map(String).filter((id) => id !== uid);
  syncPresenterSettings(classDoc);
  await classDoc.save();
  await syncLiveClassRoleChange(classDoc, uid, 'removed');
  res.json({ ok: true, userId: uid });
});

router.get('/classes/:classId/staff', async (req, res) => {
  const classDoc = await loadClass(req, res);
  if (!classDoc) return;
  const [admins, presenters] = await Promise.all([
    User.find({ _id: { $in: classDoc.adminIds || [] }, organizationId: classDoc.organizationId }).select('username displayName role status'),
    User.find({ _id: { $in: classDoc.presenterUserIds || [] }, organizationId: classDoc.organizationId }).select('username displayName role status'),
  ]);
  res.json({
    adminIds: (classDoc.adminIds || []).map(String),
    presenterUserIds: (classDoc.presenterUserIds || []).map(String),
    admins: admins.map(serializeAdmin),
    presenters: presenters.map(serializeAdmin),
  });
});

router.put('/classes/:classId/staff', async (req, res) => {
  const classDoc = await loadClass(req, res);
  if (!classDoc) return;
  if (!['ORGANIZATION_OWNER', 'ADMIN_L1', 'SUPER_OWNER'].includes(req.user.role)) {
    return res.status(403).json({ error: 'فقط مالک سازمان یا مدیر سطح اول می‌تواند مدیران و ارائه‌دهندگان کلاس را تعیین کند.' });
  }
  if (Array.isArray(req.body?.adminIds)) {
    const validIds = req.body.adminIds.filter((id) => mongoose.isValidObjectId(id));
    const found = await User.find({ _id: { $in: validIds }, organizationId: classDoc.organizationId, role: { $in: ADMIN_ROLES } }).select('_id');
    classDoc.adminIds = found.map((u) => u._id);
  }
  if (Array.isArray(req.body?.presenterUserIds)) {
    const validIds = req.body.presenterUserIds.filter((id) => mongoose.isValidObjectId(id));
    const found = await User.find({ _id: { $in: validIds }, organizationId: classDoc.organizationId }).select('_id');
    classDoc.presenterUserIds = found.map((u) => u._id);
    const existingPresenters = new Set((classDoc.settings?.presenters || []).filter((id) => !String(id).startsWith('student:user-')));
    for (const u of found) existingPresenters.add(`student:user-${u._id}`);
    classDoc.settings = { ...(classDoc.settings || {}), presenters: [...existingPresenters] };
    classDoc.markModified('settings');
  }
  await classDoc.save();
  res.json({
    adminIds: (classDoc.adminIds || []).map(String),
    presenterUserIds: (classDoc.presenterUserIds || []).map(String),
  });
});

router.get('/recordings', async (req, res) => {
  const organizationId = requireOrganization(req, res);
  if (!organizationId) return;
  const [classes, recordings] = await Promise.all([
    Class.find({ organizationId }).select('slug title').lean(),
    Recording.find({ organizationId }).sort({ startedAt: -1 }).limit(100).lean(),
  ]);
  const titleBySlug = Object.fromEntries(classes.map((c) => [c.slug, c.title]));
  res.json(recordings.map((r) => ({
    id: r._id,
    classSlug: r.classSlug,
    classTitle: titleBySlug[r.classSlug] || r.classSlug,
    status: r.status,
    size: r.size || 0,
    durationSeconds: r.durationSeconds || 0,
    startedAt: r.startedAt,
    endedAt: r.endedAt,
    url: r.status === 'ready' ? `/api/meeting/${r.classSlug}/recordings/${r._id}` : null,
  })));
});

router.delete('/recordings/:id', async (req, res) => {
  const organizationId = requireOrganization(req, res);
  if (!organizationId || !mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'ضبط پیدا نشد.' });
  const rec = await Recording.findOneAndDelete({ _id: req.params.id, organizationId });
  if (!rec) return res.status(404).json({ error: 'ضبط پیدا نشد.' });
  if (rec.file) fs.unlink(path.join(recordingsDir, rec.file)).catch(() => {});
  res.json({ ok: true });
});

router.get('/me/security', (req, res) => res.json({ username: req.user.username }));
router.patch('/me/security', async (req, res) => { const { currentPassword, password, username } = req.body || {}; if (username === undefined && password === undefined) return res.status(400).json({ error: 'تغییری برای ذخیره وجود ندارد.' }); if (password !== undefined) { if (!(await comparePassword(String(currentPassword || ''), req.user.passwordHash))) return res.status(401).json({ error: 'رمز فعلی نادرست است.' }); if (typeof password !== 'string' || password.length < 8) return res.status(400).json({ error: 'رمز جدید حداقل ۸ کاراکتر لازم است.' }); req.user.passwordHash = await hashPassword(password); } if (username !== undefined) { const next = String(username).trim().toLowerCase(); if (!USERNAME_RE.test(next)) return res.status(400).json({ error: 'یوزرنیم نامعتبر است.' }); if (await User.findOne({ username: next, _id: { $ne: req.user._id } })) return res.status(409).json({ error: 'این یوزرنیم قبلاً استفاده شده است.' }); req.user.username = next; } await req.user.save(); res.json({ username: req.user.username, role: req.user.role }); });

module.exports = router;
