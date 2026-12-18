const Organization = require('../models/Organization');

const DEFAULT_PLAN = {
  name: 'Standard',
  expiresAt: null,
  maxStudents: 100,
  maxConcurrentWebcams: 4,
  maxClasses: 10,
  maxConcurrentUsers: 200,
  allowStudioMode: false,
  allowRecording: true,
};

const SUPER_OWNER_STANDALONE_PLAN = {
  name: 'Unlimited',
  expiresAt: null,
  maxStudents: 100000,
  maxConcurrentWebcams: 100,
  maxClasses: 10000,
  maxConcurrentUsers: 10000,
  allowStudioMode: true,
  allowRecording: true,
};

function sanitizePlanInput(input = {}, base = DEFAULT_PLAN) {
  const next = { ...DEFAULT_PLAN, ...(base || {}) };
  if (input.name !== undefined) {
    const name = String(input.name || '').trim().slice(0, 80);
    if (name) next.name = name;
  }
  if (input.expiresAt !== undefined) {
    if (!input.expiresAt) {
      next.expiresAt = null;
    } else {
      const parsed = new Date(input.expiresAt);
      if (!Number.isNaN(parsed.getTime())) next.expiresAt = parsed;
    }
  }
  for (const [key, min, max] of [
    ['maxStudents', 1, 1000000],
    ['maxConcurrentWebcams', 1, 500],
    ['maxClasses', 1, 100000],
    ['maxConcurrentUsers', 1, 100000],
  ]) {
    if (input[key] !== undefined && input[key] !== '') {
      const num = Number(input[key]);
      if (Number.isFinite(num)) next[key] = Math.min(max, Math.max(min, Math.floor(num)));
    }
  }
  if (typeof input.allowStudioMode === 'boolean') next.allowStudioMode = input.allowStudioMode;
  if (typeof input.allowRecording === 'boolean') next.allowRecording = input.allowRecording;
  return next;
}

function getEffectivePlan(org) {
  if (!org) return { ...SUPER_OWNER_STANDALONE_PLAN };
  return { ...DEFAULT_PLAN, ...(org.plan?.toObject ? org.plan.toObject() : org.plan || {}) };
}

function isOrganizationExpired(org) {
  if (!org) return false;
  const expiresAt = org.plan?.expiresAt;
  return Boolean(expiresAt && new Date(expiresAt).getTime() <= Date.now());
}

function isOrganizationActive(org) {
  if (!org) return true;
  return org.status === 'ACTIVE' && !isOrganizationExpired(org);
}

async function loadOrganizationPlan(organizationId) {
  if (!organizationId) {
    return { org: null, plan: { ...SUPER_OWNER_STANDALONE_PLAN }, active: true, expired: false };
  }
  const org = await Organization.findById(organizationId);
  if (!org) {
    return { org: null, plan: { ...DEFAULT_PLAN }, active: false, expired: false };
  }
  const expired = isOrganizationExpired(org);
  return {
    org,
    plan: getEffectivePlan(org),
    active: org.status === 'ACTIVE' && !expired,
    expired,
  };
}

async function assertOrganizationActive(organizationId) {
  if (!organizationId) return { org: null, plan: { ...SUPER_OWNER_STANDALONE_PLAN } };
  const info = await loadOrganizationPlan(organizationId);
  if (!info.org) {
    const err = new Error('سازمان پیدا نشد.');
    err.status = 404;
    throw err;
  }
  if (info.org.status !== 'ACTIVE') {
    const err = new Error('حساب این سازمان تعلیق شده است.');
    err.status = 403;
    throw err;
  }
  if (info.expired) {
    const err = new Error('اشتراک این سازمان منقضی شده است. برای تمدید با پشتیبانی تماس بگیرید.');
    err.status = 403;
    throw err;
  }
  return info;
}

function isStudioAllowed(target, plan) {
  if (process.env.ENABLE_STUDIO_MODE !== 'true') return false;
  if (!plan?.allowStudioMode) return false;
  if (!target) return false;
  return Boolean(target.studioEnabled);
}

module.exports = {
  DEFAULT_PLAN,
  SUPER_OWNER_STANDALONE_PLAN,
  sanitizePlanInput,
  getEffectivePlan,
  isOrganizationExpired,
  isOrganizationActive,
  loadOrganizationPlan,
  assertOrganizationActive,
  isStudioAllowed,
};
