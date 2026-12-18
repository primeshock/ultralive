const browserOrigin = typeof window !== "undefined" ? window.location.origin : "";
const isLocalBrowser = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(browserOrigin);
export const API_URL = (browserOrigin && !isLocalBrowser) ? browserOrigin : (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5050");
export const MEDIA_URL = process.env.NEXT_PUBLIC_MEDIA_URL || "http://localhost:8000";
export const RTMP_URL = process.env.NEXT_PUBLIC_RTMP_URL || "rtmp://localhost:1935/live";
const API_TIMEOUT_MS = 15000;

async function apiFetch(path, options = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  try {
    const res = await fetch(`${API_URL}${path}`, {
      credentials: "include",
      cache: "no-store",
      headers: { "Content-Type": "application/json", ...options.headers },
      ...options,
      signal: options.signal || controller.signal,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || "درخواست با خطا مواجه شد");
      err.status = res.status;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function apiUpload(path, formData) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  try {
    const res = await fetch(`${API_URL}${path}`, {
      method: "POST",
      credentials: "include",
      body: formData,
      signal: controller.signal,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || "آپلود با خطا مواجه شد");
    }
    return data;
  } finally {
    clearTimeout(timeoutId);
  }
}

export const api = {
  register: (username, password) =>
    apiFetch("/api/auth/register", { method: "POST", body: JSON.stringify({ username, password }) }),
  login: (username, password) =>
    apiFetch("/api/auth/login", { method: "POST", body: JSON.stringify({ username, password }) }),
  logout: () => apiFetch("/api/auth/logout", { method: "POST" }),
  me: (options) => apiFetch("/api/auth/me", options),
  updateProfile: (payload) =>
    apiFetch("/api/user/profile", { method: "PATCH", body: JSON.stringify(payload) }),
  regenerateKey: () => apiFetch("/api/user/regenerate-key", { method: "POST" }),
  toggleChat: (enabled) =>
    apiFetch("/api/user/chat-toggle", { method: "POST", body: JSON.stringify({ enabled }) }),
  muteUser: (username) => apiFetch("/api/user/mute", { method: "POST", body: JSON.stringify({ username }) }),
  unmuteUser: (username) => apiFetch("/api/user/unmute", { method: "POST", body: JSON.stringify({ username }) }),
  uploadThumbnail: (file) => {
    const formData = new FormData();
    formData.append("thumbnail", file);
    return apiUpload("/api/user/thumbnail", formData);
  },
  site: () => apiFetch("/api/site"),
  uploadFavicon: (file) => {
    const formData = new FormData();
    formData.append("favicon", file);
    return apiUpload("/api/master/favicon", formData);
  },
  channel: (username) => apiFetch(`/api/streams/${username}`),
  sessionAccess: (channel) => apiFetch(`/api/session/access/${channel}`),
  publicGuest: (channel) => apiFetch(`/api/session/public-guest/${channel}`),
  setPublicGuestName: (channel, name) => apiFetch(`/api/session/guest-name/${channel}`, { method: "PATCH", body: JSON.stringify({ name }) }),
  guestJoin: (channel, payload) => apiFetch(`/api/session/guest/${channel}`, { method: "POST", body: JSON.stringify(typeof payload === "string" ? { phone: payload } : payload) }),
  leaveClassSession: (channel) => apiFetch(`/api/session/leave/${channel}`, { method: "POST" }),

  // --- Master panel (owner) ---
  createAdmin: (username, password) =>
    apiFetch("/api/master/admins", { method: "POST", body: JSON.stringify({ username, password }) }),
  listAdmins: () => apiFetch("/api/master/admins"),
  updateOwnerCredentials: (payload) =>
    apiFetch("/api/master/owner-credentials", { method: "PATCH", body: JSON.stringify(payload) }),
  updateAdmin: (id, payload) =>
    apiFetch(`/api/master/admins/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteAdmin: (id) => apiFetch(`/api/master/admins/${id}`, { method: "DELETE" }),
  createChannel: (payload) => apiFetch("/api/master/channels", { method: "POST", body: JSON.stringify(payload) }),
  listAllChannels: () => apiFetch("/api/master/channels"),
  deleteChannel: (id) => apiFetch(`/api/master/channels/${id}`, { method: "DELETE" }),
  getSettings: () => apiFetch("/api/master/settings"),
  updateSettings: (payload) => apiFetch("/api/master/settings", { method: "PATCH", body: JSON.stringify(payload) }),
  uploadLogo: (file) => {
    const formData = new FormData();
    formData.append("logo", file);
    return apiUpload("/api/master/logo", formData);
  },
  uploadBackground: (file) => {
    const formData = new FormData();
    formData.append("background", file);
    return apiUpload("/api/master/appearance/background", formData);
  },
  removeBackground: () => apiFetch("/api/master/appearance/background", { method: "DELETE" }),
  systemStats: () => apiFetch("/api/master/system-stats"),
  telemetry: (limit = 360) => apiFetch(`/api/master/telemetry?limit=${encodeURIComponent(limit)}`),
  resetTraffic: () => apiFetch("/api/master/telemetry/reset-traffic", { method: "POST" }),
  loadTestProfiles: () => apiFetch("/api/master/load-tests/profiles"),
  loadTests: () => apiFetch("/api/master/load-tests"),
  loadTest: (testId) => apiFetch(`/api/master/load-tests/${encodeURIComponent(testId)}`),
  startLoadTest: (payload) => apiFetch("/api/master/load-tests/start", { method: "POST", body: JSON.stringify(payload) }),
  stopLoadTest: (testId) => apiFetch(`/api/master/load-tests/${encodeURIComponent(testId)}/stop`, { method: "POST" }),
  activityLog: () => apiFetch("/api/master/activity"),
  organizations: () => apiFetch("/api/organizations"),
  createOrganization: (payload) => apiFetch("/api/organizations", { method: "POST", body: JSON.stringify(payload) }),
  updateOrganization: (id, payload) => apiFetch(`/api/organizations/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteOrganization: (id) => apiFetch(`/api/organizations/${id}`, { method: "DELETE" }),
  updateOrganizationOwner: (id, payload) => apiFetch(`/api/organizations/${id}/owner`, { method: "PATCH", body: JSON.stringify(payload) }),
  enterOrganization: (id) => apiFetch(`/api/organizations/${id}/context`, { method: "POST" }),
  exitOrganization: () => apiFetch("/api/organizations/context", { method: "DELETE" }),

  // --- Phase 3 management, backed by the Phase 2 class models ---
  phase2Classes: () => apiFetch("/api/classes"),
  phase2Overview: () => apiFetch("/api/classes/overview"),
  createPhase2Class: (payload) => apiFetch("/api/classes", { method: "POST", body: JSON.stringify(payload) }),
  updatePhase2Class: (classId, payload) => apiFetch(`/api/classes/${classId}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deletePhase2Class: (classId) => apiFetch(`/api/classes/${classId}`, { method: "DELETE" }),
  phase2Sessions: (classId) => apiFetch(`/api/classes/${classId}/sessions`),
  createPhase2Session: (classId, payload) => apiFetch(`/api/classes/${classId}/sessions`, { method: "POST", body: JSON.stringify(payload) }),
  phase2Attendance: (sessionId) => apiFetch(`/api/sessions/${sessionId}/attendance`),
  phase2Notes: (classId) => apiFetch(`/api/classes/${classId}/notes`),
  createPhase2Note: (classId, content) => apiFetch(`/api/classes/${classId}/notes`, { method: "POST", body: JSON.stringify({ content }) }),
  classModerationStudents: (classId) => apiFetch(`/api/classes/${classId}/moderation-students`),
  classModeration: (classId) => apiFetch(`/api/classes/${classId}/moderation`),
  moderateStudent: (classId, payload) => apiFetch(`/api/classes/${classId}/moderation`, { method: "POST", body: JSON.stringify(payload) }),
  removeClassModeration: (classId, moderationId) => apiFetch(`/api/classes/${classId}/moderation/${moderationId}`, { method: "DELETE" }),

  // --- Admin panel (admin + owner) ---
  myManagedChannels: () => apiFetch("/api/admin/channels"),
  createManagedChannel: (payload) => apiFetch("/api/admin/channels", { method: "POST", body: JSON.stringify(payload) }),
  updateManagedChannel: (channel, payload) =>
    apiFetch(`/api/admin/channels/${channel}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteManagedChannel: (channel) => apiFetch(`/api/admin/channels/${channel}`, { method: "DELETE" }),
  setChatMode: (channel, chatMode) =>
    apiFetch(`/api/admin/channels/${channel}/chat-mode`, { method: "POST", body: JSON.stringify({ chatMode }) }),
  setViewerCount: (channel, enabled) =>
    apiFetch(`/api/admin/channels/${channel}/viewer-count`, { method: "POST", body: JSON.stringify({ enabled }) }),
  setChatEnabled: (channel, enabled) =>
    apiFetch(`/api/admin/channels/${channel}/chat-enabled`, { method: "POST", body: JSON.stringify({ enabled }) }),
  clearChat: (channel) => apiFetch(`/api/admin/channels/${channel}/clear-chat`, { method: "POST" }),
  endSession: (channel) => apiFetch(`/api/admin/channels/${channel}/end-session`, { method: "POST" }),
  getClassAccess: (channel) => apiFetch(`/api/admin/channels/${channel}/access`),
  updateClassAccess: (channel, payload) => apiFetch(`/api/admin/channels/${channel}/access`, { method: "POST", body: JSON.stringify(payload) }),
  setClassAccess: (channel, mode, regenerate = false) => apiFetch(`/api/admin/channels/${channel}/access`, { method: "POST", body: JSON.stringify({ mode, regenerate }) }),
  classAccess: (channel) => apiFetch(`/api/session/access/${channel}`),
  uploadChannelThumbnail: (channel, file) => {
    const formData = new FormData();
    formData.append("thumbnail", file);
    return apiUpload(`/api/admin/channels/${channel}/thumbnail`, formData);
  },
  createTestLink: (channel, displayName) =>
    apiFetch(`/api/admin/channels/${channel}/test-link`, { method: "POST", body: JSON.stringify({ displayName }) }),
  activeStudents: (channel) => apiFetch(`/api/admin/channels/${channel}/active-students`),
  attendance: (channel, date) => apiFetch(`/api/admin/channels/${channel}/attendance${date ? `?date=${encodeURIComponent(date)}` : ""}`),
  attendanceDates: (channel) => apiFetch(`/api/admin/channels/${channel}/attendance-dates`),
  createMonitorLink: (channel) => apiFetch(`/api/admin/channels/${channel}/monitor-link`, { method: "POST" }),
  revokeMonitorLink: (channel) => apiFetch(`/api/admin/channels/${channel}/monitor-link`, { method: "DELETE" }),
  moderate: (channel, payload) =>
    apiFetch(`/api/admin/channels/${channel}/moderation`, { method: "POST", body: JSON.stringify(payload) }),
  listModeration: (channel) => apiFetch(`/api/admin/channels/${channel}/moderation`),
  removeModeration: (id) => apiFetch(`/api/admin/moderation/${id}`, { method: "DELETE" }),

  // --- Organization-scoped management ---
  organizationSettings: () => apiFetch("/api/organization/settings"),
  updateOrganizationSettings: (payload) => apiFetch("/api/organization/settings", { method: "PATCH", body: JSON.stringify(payload) }),
  uploadOrganizationLogo: (file) => {
    const formData = new FormData();
    formData.append("logo", file);
    return apiUpload("/api/organization/logo", formData);
  },
  organizationAdmins: () => apiFetch("/api/organization/admins"),
  createOrganizationAdmin: (payload) => apiFetch("/api/organization/admins", { method: "POST", body: JSON.stringify(payload) }),
  updateOrganizationAdmin: (id, payload) => apiFetch(`/api/organization/admins/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteOrganizationAdmin: (id) => apiFetch(`/api/organization/admins/${id}`, { method: "DELETE" }),
  organizationStudents: (query = "") => apiFetch(`/api/organization/students${query ? `?q=${encodeURIComponent(query)}` : ""}`),
  createOrganizationStudent: (payload) => apiFetch("/api/organization/students", { method: "POST", body: JSON.stringify(payload) }),
  updateOrganizationStudent: (id, payload) => apiFetch(`/api/organization/students/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteOrganizationStudent: (id) => apiFetch(`/api/organization/students/${id}`, { method: "DELETE" }),
  studentGroups: () => apiFetch("/api/organization/groups"),
  createStudentGroup: (name) => apiFetch("/api/organization/groups", { method: "POST", body: JSON.stringify({ name }) }),
  updateStudentGroup: (id, name) => apiFetch(`/api/organization/groups/${id}`, { method: "PATCH", body: JSON.stringify({ name }) }),
  deleteStudentGroup: (id) => apiFetch(`/api/organization/groups/${id}`, { method: "DELETE" }),
  addStudentToGroup: (id, studentId) => apiFetch(`/api/organization/groups/${id}/students`, { method: "POST", body: JSON.stringify({ studentId }) }),
  removeStudentFromGroup: (id, studentId) => apiFetch(`/api/organization/groups/${id}/students/${studentId}`, { method: "DELETE" }),
  classStudents: (classId) => apiFetch(`/api/organization/classes/${classId}/students`),
  assignStudentToClass: (classId, studentId) => apiFetch(`/api/organization/classes/${classId}/students`, { method: "POST", body: JSON.stringify({ studentId }) }),
  removeStudentFromClass: (classId, studentId) => apiFetch(`/api/organization/classes/${classId}/students/${studentId}`, { method: "DELETE" }),
  assignGroupToClass: (classId, groupId) => apiFetch(`/api/organization/classes/${classId}/groups`, { method: "POST", body: JSON.stringify({ groupId }) }),
  classStaff: (classId) => apiFetch(`/api/organization/classes/${classId}/staff`),
  updateClassStaff: (classId, payload) => apiFetch(`/api/organization/classes/${classId}/staff`, { method: "PUT", body: JSON.stringify(payload) }),
  classPersonnel: (classId, query = "") => apiFetch(`/api/organization/classes/${classId}/personnel${query ? `?q=${encodeURIComponent(query)}` : ""}`),
  addClassPersonnel: (classId, payload) => apiFetch(`/api/organization/classes/${classId}/personnel`, { method: "POST", body: JSON.stringify(payload) }),
  updateClassPersonnel: (classId, userId, payload) => apiFetch(`/api/organization/classes/${classId}/personnel/${userId}`, { method: "PATCH", body: JSON.stringify(payload) }),
  removeClassPersonnel: (classId, userId) => apiFetch(`/api/organization/classes/${classId}/personnel/${userId}`, { method: "DELETE" }),
  organizationSecurity: () => apiFetch("/api/organization/me/security"),
  updateOrganizationSecurity: (payload) => apiFetch("/api/organization/me/security", { method: "PATCH", body: JSON.stringify(payload) }),
  organizationRecordings: () => apiFetch("/api/organization/recordings"),
  deleteOrganizationRecording: (id) => apiFetch(`/api/organization/recordings/${id}`, { method: "DELETE" }),
  studentClasses: () => apiFetch("/api/student/classes"),

  // --- Polls / quizzes ---
  createPoll: (channel, payload) =>
    apiFetch(`/api/admin/channels/${channel}/polls`, { method: "POST", body: JSON.stringify(payload) }),
  listPolls: (channel) => apiFetch(`/api/admin/channels/${channel}/polls`),
  addPollOption: (pollId, payload) =>
    apiFetch(`/api/admin/polls/${pollId}/options`, { method: "POST", body: JSON.stringify(payload) }),
  updatePoll: (pollId, payload) =>
    apiFetch(`/api/admin/polls/${pollId}`, { method: "PATCH", body: JSON.stringify(payload) }),
  removePollOption: (pollId, optionId) =>
    apiFetch(`/api/admin/polls/${pollId}/options/${optionId}`, { method: "DELETE" }),
  setPollOptionCorrect: (pollId, optionId, isCorrect) =>
    apiFetch(`/api/admin/polls/${pollId}/options/${optionId}`, { method: "PATCH", body: JSON.stringify({ isCorrect }) }),
  deletePoll: (pollId) => apiFetch(`/api/admin/polls/${pollId}`, { method: "DELETE" }),
  closePoll: (pollId) => apiFetch(`/api/admin/polls/${pollId}/close`, { method: "POST" }),
  revealPoll: (pollId) => apiFetch(`/api/admin/polls/${pollId}/reveal`, { method: "POST" }),
  resetPoll: (pollId) => apiFetch(`/api/admin/polls/${pollId}/reset`, { method: "POST" }),
  pollResults: (pollId) => apiFetch(`/api/admin/polls/${pollId}/results`),

  activePoll: (channel) => apiFetch(`/api/rooms/${channel}/polls/active`),
  votePoll: (channel, pollId, optionId) =>
    apiFetch(`/api/rooms/${channel}/polls/${pollId}/vote`, { method: "POST", body: JSON.stringify({ optionId }) }),

  // --- LiveKit (Phase 6, alongside HLS) ---
  meetingState: (channel) => apiFetch(`/api/meeting/${channel}/state`),
  meetingSettings: (channel, payload) => apiFetch(`/api/meeting/${channel}/settings`, { method: "POST", body: JSON.stringify(payload) }),
  meetingMode: (channel, mode) => apiFetch(`/api/meeting/${channel}/mode`, { method: "POST", body: JSON.stringify({ mode }) }),
  meetingRecording: (channel, action) => apiFetch(`/api/meeting/${channel}/recording/${action}`, { method: "POST" }),
  meetingRecordings: (channel) => apiFetch(`/api/meeting/${channel}/recordings`),
  integrations: () => apiFetch("/api/integrations"),
  createApiKey: (name) => apiFetch("/api/integrations/keys", { method: "POST", body: JSON.stringify({ name }) }),
  deleteApiKey: (id) => apiFetch(`/api/integrations/keys/${id}`, { method: "DELETE" }),
  createWebhook: (payload) => apiFetch("/api/integrations/webhooks", { method: "POST", body: JSON.stringify(payload) }),
  deleteWebhook: (id) => apiFetch(`/api/integrations/webhooks/${id}`, { method: "DELETE" }),
  systemVersion: () => apiFetch("/api/system/version"),
  systemUpdate: () => apiFetch("/api/system/update", { method: "POST" }),
  systemUpdateStatus: () => apiFetch("/api/system/update/status"),
  meetingRelease: (channel, source) => apiFetch(`/api/meeting/${channel}/release`, { method: "POST", body: JSON.stringify({ source }) }),
  meetingStage: (channel, payload) => apiFetch(`/api/meeting/${channel}/stage`, { method: "POST", body: JSON.stringify(payload) }),
  meetingBoardGet: (channel, key) => apiFetch(`/api/meeting/${channel}/board?key=${encodeURIComponent(key)}`),
  meetingBoardSave: (channel, key, strokes) => apiFetch(`/api/meeting/${channel}/board`, { method: "PUT", body: JSON.stringify({ key, strokes }) }),
  meetingEnd: (channel, afterMinutes) => apiFetch(`/api/meeting/${channel}/end`, { method: "POST", body: JSON.stringify({ afterMinutes }) }),
  meetingCancelEnd: (channel) => apiFetch(`/api/meeting/${channel}/end`, { method: "DELETE" }),
  meetingParticipants: (channel) => apiFetch(`/api/meeting/${channel}/participants`),
  meetingParticipantAction: (channel, identity, payload) => apiFetch(`/api/meeting/${channel}/participants/${encodeURIComponent(identity)}`, { method: "POST", body: JSON.stringify(payload) }),
  meetingRenameParticipant: (channel, identity, name) => apiFetch(`/api/meeting/${channel}/participants/${encodeURIComponent(identity)}/rename`, { method: "PATCH", body: JSON.stringify({ name }) }),
  meetingRequest: (channel, payload) => apiFetch(`/api/meeting/${channel}/request`, { method: "POST", body: JSON.stringify(payload) }),
  meetingMuteAll: (channel) => apiFetch(`/api/meeting/${channel}/mute-all`, { method: "POST" }),
  meetingLowerAllHands: (channel) => apiFetch(`/api/meeting/${channel}/lower-all-hands`, { method: "POST" }),
  meetingFileVisibility: (channel, fileId, studentVisible) => apiFetch(`/api/meeting/${channel}/files/${fileId}`, { method: "PATCH", body: JSON.stringify({ studentVisible }) }),
  meetingDeleteFile: (channel, fileId) => apiFetch(`/api/meeting/${channel}/files/${fileId}`, { method: "DELETE" }),
  meetingUpload: async (channel, file) => {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(`${API_URL}/api/meeting/${channel}/files`, { method: "POST", credentials: "include", body: form });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "آپلود فایل انجام نشد.");
    return data;
  },
  meetingUploadFile: (channel, file) => api.meetingUpload(channel, file),
  livekitStatus: () => apiFetch("/api/livekit/status"),
  livekitToken: (channel) => apiFetch(`/api/livekit/token?channel=${encodeURIComponent(channel)}`),
  livekitMonitorToken: (token) => apiFetch(`/api/livekit/monitor-token/${encodeURIComponent(token)}`),
  createIngress: (channel) => apiFetch(`/api/livekit/channels/${channel}/ingress`, { method: "POST" }),
  deleteIngress: (channel) => apiFetch(`/api/livekit/channels/${channel}/ingress`, { method: "DELETE" }),
};

export function hlsUrl(username) {
  return `${MEDIA_URL}/live/${username}/index.m3u8`;
}
