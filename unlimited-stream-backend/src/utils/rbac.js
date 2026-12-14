/**
 * Single Source of Truth for Role-Based Access Control (RBAC) across UltraLive.
 *
 * Architectural separation:
 * 1. System / Organization Administrators (global or org-wide scope):
 *    - SUPER_OWNER / owner        : Platform-wide super administrator
 *    - ORGANIZATION_OWNER         : Organization owner (all classrooms in own org)
 *    - ADMIN_L1                   : Organization-level system administrator (all classrooms in own org)
 *
 * 2. Classroom-Scoped Personnel (strictly isolated to explicitly assigned classrooms):
 *    - class_admin                : Assigned in Class.adminIds (or legacy ownerId/managedBy)
 *    - presenter (ارائه‌دهنده)     : Assigned in Class.presenterUserIds (NO admin privileges)
 *
 * Changing a user's classroom assignment NEVER mutates their global User.role,
 * and being assigned to Classroom A grants ZERO privileges or access in Classroom B.
 */

const PLATFORM_SUPER_ROLES = new Set(['SUPER_OWNER', 'owner']);
const ORG_SYSTEM_ADMIN_ROLES = new Set(['ORGANIZATION_OWNER', 'ADMIN_L1']);
const CLASS_PERSONNEL_GLOBAL_ROLES = new Set(['ADMIN_L2', 'PRESENTER', 'admin', 'teacher']);

function isPlatformSuperAdmin(user) {
  return Boolean(user && PLATFORM_SUPER_ROLES.has(user.role));
}

function isOrgSystemAdmin(user) {
  return Boolean(user && ORG_SYSTEM_ADMIN_ROLES.has(user.role));
}

function isSystemAdmin(user) {
  return isPlatformSuperAdmin(user) || isOrgSystemAdmin(user);
}

function idInList(list, userId) {
  if (!Array.isArray(list) || !userId) return false;
  const needle = String(userId);
  return list.some((item) => String(item?._id || item) === needle);
}

function isClassModel(target) {
  return Boolean(target && (target.constructor?.modelName === 'Class' || Array.isArray(target.adminIds) || target.slug !== undefined));
}

/**
 * Authoritatively resolves a logged-in user's effective role and permissions for a specific classroom.
 *
 * @returns {{
 *   allowed: boolean,
 *   classRole: 'system_admin' | 'class_admin' | 'presenter' | null,
 *   isStaff: boolean,
 *   isPresenter: boolean,
 *   canManageSettings: boolean,
 * }}
 */
function resolveClassRole(user, target, { orgContext = null } = {}) {
  const denied = { allowed: false, classRole: null, isStaff: false, isPresenter: false, canManageSettings: false };
  if (!user || user.status === 'DISABLED' || !target) return denied;

  const userId = String(user._id || user.id || '');
  if (!userId) return denied;

  // Platform super administrator
  if (isPlatformSuperAdmin(user)) {
    if (orgContext && target.organizationId && String(target.organizationId) !== String(orgContext._id || orgContext)) {
      return denied;
    }
    return { allowed: true, classRole: 'system_admin', isStaff: true, isPresenter: false, canManageSettings: true };
  }

  // Modern Class document
  if (isClassModel(target)) {
    // Hard multi-tenant boundary: users can never access classrooms outside their organization.
    if (String(target.organizationId || '') !== String(user.organizationId || '')) {
      return denied;
    }

    // Organization-level system administrators (ORGANIZATION_OWNER, ADMIN_L1)
    if (isOrgSystemAdmin(user)) {
      return { allowed: true, classRole: 'system_admin', isStaff: true, isPresenter: false, canManageSettings: true };
    }

    // Classroom-specific administrator: MUST be explicitly assigned to THIS classroom
    const isAssignedAdmin =
      idInList(target.adminIds, userId) ||
      (target.ownerId && String(target.ownerId) === userId && ['ADMIN_L2', 'admin'].includes(user.role));

    if (isAssignedAdmin) {
      return { allowed: true, classRole: 'class_admin', isStaff: true, isPresenter: false, canManageSettings: true };
    }

    // Classroom-specific presenter: MUST be explicitly assigned to THIS classroom (no admin rights)
    if (idInList(target.presenterUserIds, userId)) {
      return { allowed: true, classRole: 'presenter', isStaff: false, isPresenter: true, canManageSettings: false };
    }

    // Unassigned ADMIN_L2 / PRESENTER / STUDENT -> no staff or presenter access to this classroom
    return denied;
  }

  // Legacy teacher User target
  if (String(target._id || '') === userId) {
    return { allowed: true, classRole: 'class_admin', isStaff: true, isPresenter: false, canManageSettings: true };
  }
  if (user.role === 'admin' && String(target.managedBy || '') === userId) {
    return { allowed: true, classRole: 'class_admin', isStaff: true, isPresenter: false, canManageSettings: true };
  }
  return denied;
}

module.exports = {
  PLATFORM_SUPER_ROLES,
  ORG_SYSTEM_ADMIN_ROLES,
  CLASS_PERSONNEL_GLOBAL_ROLES,
  isPlatformSuperAdmin,
  isOrgSystemAdmin,
  isSystemAdmin,
  idInList,
  resolveClassRole,
};
