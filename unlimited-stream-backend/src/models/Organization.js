const mongoose = require('mongoose');

const organizationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    brandName: { type: String, default: '', trim: true, maxlength: 120 },
    slug: { type: String, required: true, trim: true, lowercase: true, unique: true, index: true, match: /^[a-z0-9][a-z0-9-]{2,48}$/ },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    status: { type: String, enum: ['ACTIVE', 'DISABLED'], default: 'ACTIVE', index: true },
    logoVersion: { type: Number, default: 0 },
    classAppearance: { type: mongoose.Schema.Types.Mixed, default: {} },
    guestAccessDefault: { type: Boolean, default: false },
    plan: {
      name: { type: String, default: 'Standard', trim: true, maxlength: 80 },
      expiresAt: { type: Date, default: null },
      maxStudents: { type: Number, default: 100, min: 1 },
      maxConcurrentWebcams: { type: Number, default: 4, min: 1 },
      maxClasses: { type: Number, default: 10, min: 1 },
      maxConcurrentUsers: { type: Number, default: 200, min: 1 },
      allowStudioMode: { type: Boolean, default: false },
      allowRecording: { type: Boolean, default: true },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Organization', organizationSchema);