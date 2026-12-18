const mongoose = require('mongoose');

const dailyTrafficSchema = new mongoose.Schema(
  {
    date: { type: String, required: true, unique: true, index: true }, // YYYY-MM-DD (UTC)
    rxBytes: { type: Number, default: 0 },
    txBytes: { type: Number, default: 0 },
    peakParticipants: { type: Number, default: 0 },
    peakRooms: { type: Number, default: 0 },
  },
  { timestamps: true }
);

const trafficTotalsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'main', unique: true },
    totalRxBytes: { type: Number, default: 0 },
    totalTxBytes: { type: Number, default: 0 },
    resetAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

const DailyTraffic = mongoose.models.DailyTraffic || mongoose.model('DailyTraffic', dailyTrafficSchema);
const TrafficTotals = mongoose.models.TrafficTotals || mongoose.model('TrafficTotals', trafficTotalsSchema);

module.exports = { DailyTraffic, TrafficTotals };
