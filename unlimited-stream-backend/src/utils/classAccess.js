const { COOKIE_NAME, verifyToken } = require('./jwt');
const { checkStudentAccess } = require('./checkStudentAccess');
const { findStreamTarget } = require('./streamTarget');
const { resolveClassRole } = require('./rbac');
const User = require('../models/User');
const ClassEnrollment = require('../models/ClassEnrollment');

async function canAccessClass(channel, cookies = {}) {
  try {
    if (cookies[COOKIE_NAME]) {
      const payload = verifyToken(cookies[COOKIE_NAME]);
      const user = await User.findById(payload.sub).select('role organizationId status');
      const target = await findStreamTarget(channel);
      if (user && user.status !== 'DISABLED' && target) {
        // Authoritative RBAC check: handles system_admin, classroom-specific class_admin, and classroom-specific presenter.
        // Unassigned ADMIN_L2 or PRESENTER accounts are strictly denied here.
        const resolved = resolveClassRole(user, target);
        if (resolved.allowed) return true;

        // Enrolled organization student check
        if (['STUDENT', 'student'].includes(user.role) && target.constructor?.modelName === 'Class') {
          const student = await require('../models/Student').findOne({ userId: user._id, organizationId: target.organizationId, status: 'ACTIVE' }).select('_id externalId');
          if (student && await require('../services/moderation').active(channel, student.externalId, 'ban')) return false;
          return Boolean(student && await ClassEnrollment.exists({ classId: target._id, studentId: student._id, organizationId: target.organizationId }));
        }
      }
    }
  } catch {}
  try { await checkStudentAccess(channel, cookies); return true; } catch (error) { if (error.message === 'banned') return false; }
  const target = await findStreamTarget(channel);
  if (!target) return false;
  const modes = target.accessModes?.length ? target.accessModes : target.accessMode === 'public' || target.visibility === 'public' ? ['public'] : [];
  if (target.visibility === 'public' && modes.includes('public') && !target.publicAccessToken) return true;
  return Boolean((modes.includes('public') || modes.includes('guest') || target.guestAccess) && target.publicAccessToken && cookies[`public_class_${channel}`] === target.publicAccessToken);
}
module.exports = { canAccessClass };
