const mongoose = require('mongoose');

const roomSessionSchema = new mongoose.Schema(
  {
    channel: { type: String, required: true, lowercase: true },
    externalUserId: { type: String, required: true }, // WordPress user id or guest-...
    displayName: { type: String, default: '' }, // display name shown in class
    phone: { type: String, default: '' }, // optional/mandatory guest mobile (staff-only)
    isGuest: { type: Boolean, default: false },
    ip: { type: String, default: '' },
    userAgent: { type: String, default: '' },
    sessionId: { type: String, required: true, unique: true },
    deviceId: { type: String, required: true },
    lastSeenAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

// TTL: Mongo deletes the doc itself once expiresAt passes.
roomSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
// The actual "one session per student per class" guarantee:
roomSessionSchema.index({ channel: 1, externalUserId: 1 }, { unique: true });

module.exports = mongoose.model('RoomSession', roomSessionSchema);
