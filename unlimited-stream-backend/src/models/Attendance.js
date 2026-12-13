const mongoose = require('mongoose');

const attendanceSchema = new mongoose.Schema(
  {
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'LiveSession', required: true, index: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null, index: true },
    externalUserId: { type: String, default: '', index: true },
    displayName: { type: String, default: '' },
    isGuest: { type: Boolean, default: false },
    phone: { type: String, default: '' },
    ip: { type: String, default: '' },
    userAgent: { type: String, default: '' },
    joinedAt: { type: Date, default: Date.now },
    leftAt: { type: Date, default: null },
    duration: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

attendanceSchema.index({ sessionId: 1, studentId: 1, joinedAt: 1 });
attendanceSchema.index({ sessionId: 1, leftAt: 1 });
attendanceSchema.index(
  { sessionId: 1, studentId: 1 },
  { unique: true, partialFilterExpression: { leftAt: null, studentId: { $type: 'objectId' } } }
);

module.exports = mongoose.model('Attendance', attendanceSchema);