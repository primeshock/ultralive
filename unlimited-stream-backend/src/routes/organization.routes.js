const express = require('express');
const Organization = require('../models/Organization');
const User = require('../models/User');
const Student = require('../models/Student');
const Class = require('../models/Class');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireRole } = require('../middleware/requireRole');
const { hashPassword } = require('../utils/password');
const { generateStreamKey } = require('../utils/streamKey');
const { signOrganizationContext, setOrganizationContext, CONTEXT_COOKIE } = require('../utils/organizationScope');
const { sanitizePlanInput, getEffectivePlan, isOrganizationExpired } = require('../utils/orgPlan');

const router = express.Router();
const USERNAME_RE = /^[a-z0-9_]{3,24}$/i;
router.use(requireAuth, requireRole('owner', 'SUPER_OWNER'));

function validOrganizationId(value) {
  return require('mongoose').isValidObjectId(value);
}

router.get('/', async (_req, res) => {
  const [organizations, studentCounts, classCounts, adminCounts] = await Promise.all([
    Organization.find().sort({ createdAt: -1 }).populate('ownerId', 'username displayName status').lean(),
    Student.aggregate([{ $match: { organizationId: { $ne: null } } }, { $group: { _id: '$organizationId', count: { $sum: 1 } } }]),
    Class.aggregate([{ $match: { organizationId: { $ne: null } } }, { $group: { _id: '$organizationId', count: { $sum: 1 } } }]),
    User.aggregate([{ $match: { organizationId: { $ne: null }, role: { $in: ['ADMIN_L1', 'ADMIN_L2'] } } }, { $group: { _id: '$organizationId', count: { $sum: 1 } } }]),
  ]);
  const toMap = (rows) => Object.fromEntries(rows.map((r) => [String(r._id), r.count]));
  const studentsByOrg = toMap(studentCounts);
  const classesByOrg = toMap(classCounts);
  const adminsByOrg = toMap(adminCounts);
  res.json(organizations.map((org) => ({
    ...org,
    plan: getEffectivePlan(org),
    expired: isOrganizationExpired(org),
    usage: {
      students: studentsByOrg[String(org._id)] || 0,
      classes: classesByOrg[String(org._id)] || 0,
      admins: adminsByOrg[String(org._id)] || 0,
    },
  })));
});

router.post('/', async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const slug = String(req.body?.slug || '').trim().toLowerCase();
  const username = String(req.body?.ownerUsername || '').trim().toLowerCase();
  const password = req.body?.ownerPassword;
  if (!name || !/^[a-z0-9][a-z0-9-]{2,48}$/.test(slug) || !USERNAME_RE.test(username) || typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'نام سازمان، اسلاگ، نام کاربری و رمز مالک (حداقل ۸ کاراکتر) الزامی است.' });
  }
  if (await Organization.findOne({ slug })) return res.status(409).json({ error: 'این شناسه سازمان قبلاً ثبت شده است.' });
  if (await User.findOne({ username })) return res.status(409).json({ error: 'این نام کاربری مالک قبلاً استفاده شده است.' });
  const plan = sanitizePlanInput(req.body?.plan || {});
  const organization = await Organization.create({ name, slug, plan });
  const owner = await User.create({ username, passwordHash: await hashPassword(password), streamKey: generateStreamKey(), displayName: username, role: 'ORGANIZATION_OWNER', organizationId: organization._id });
  organization.ownerId = owner._id;
  await organization.save();
  const doc = await Organization.findById(organization._id).populate('ownerId', 'username displayName status').lean();
  res.status(201).json({ ...doc, plan: getEffectivePlan(doc), expired: isOrganizationExpired(doc), usage: { students: 0, classes: 0, admins: 0 } });
});

router.patch('/:id', async (req, res) => {
  if (!validOrganizationId(req.params.id)) return res.status(400).json({ error: 'شناسه سازمان نامعتبر است.' });
  const organization = await Organization.findById(req.params.id);
  if (!organization) return res.status(404).json({ error: 'سازمان پیدا نشد.' });
  if (req.body?.name !== undefined) organization.name = String(req.body.name).trim();
  if (req.body?.status !== undefined && ['ACTIVE', 'DISABLED'].includes(req.body.status)) organization.status = req.body.status;
  if (req.body?.plan && typeof req.body.plan === 'object') {
    organization.plan = sanitizePlanInput(req.body.plan, getEffectivePlan(organization));
    organization.markModified('plan');
  }
  await organization.save();
  res.json({ ...organization.toObject(), plan: getEffectivePlan(organization), expired: isOrganizationExpired(organization) });
});

router.patch('/:id/owner', async (req, res) => {
  if (!validOrganizationId(req.params.id)) return res.status(400).json({ error: 'شناسه سازمان نامعتبر است.' });
  const organization = await Organization.findById(req.params.id);
  const owner = organization && await User.findOne({ _id: organization.ownerId, organizationId: organization._id });
  if (!owner) return res.status(404).json({ error: 'Organization owner not found.' });
  if (req.body?.username !== undefined) {
    const username = String(req.body.username).trim().toLowerCase();
    if (!USERNAME_RE.test(username) || await User.findOne({ username, _id: { $ne: owner._id } })) return res.status(409).json({ error: 'Owner username is unavailable.' });
    owner.username = username;
  }
  if (req.body?.password !== undefined) {
    if (typeof req.body.password !== 'string' || req.body.password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    owner.passwordHash = await hashPassword(req.body.password);
  }
  if (req.body?.status !== undefined && ['ACTIVE', 'DISABLED'].includes(req.body.status)) owner.status = req.body.status;
  await owner.save();
  res.json({ id: owner._id, username: owner.username, status: owner.status });
});

router.post('/:id/context', async (req, res) => {
  if (!validOrganizationId(req.params.id)) return res.status(400).json({ error: 'شناسه سازمان نامعتبر است.' });
  const organization = await Organization.findOne({ _id: req.params.id, status: 'ACTIVE' });
  if (!organization) return res.status(404).json({ error: 'Active organization not found.' });
  setOrganizationContext(res, signOrganizationContext(req.user._id, organization._id));
  res.json({ organization });
});

router.delete('/context', async (_req, res) => {
  res.clearCookie(CONTEXT_COOKIE);
  res.json({ ok: true });
});

router.delete('/:id', async (req, res) => {
  if (!validOrganizationId(req.params.id)) return res.status(400).json({ error: 'شناسه سازمان نامعتبر است.' });
  const organization = await Organization.findById(req.params.id);
  if (!organization) return res.status(404).json({ error: 'Organization not found.' });
  await User.deleteOne({ _id: organization.ownerId, organizationId: organization._id });
  await Organization.deleteOne({ _id: organization._id });
  res.json({ ok: true });
});

module.exports = router;