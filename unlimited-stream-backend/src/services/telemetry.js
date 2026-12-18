const fs = require('fs/promises');
const net = require('net');
const os = require('os');
const { execFile } = require('child_process');
const mongoose = require('mongoose');
const TelemetrySnapshot = require('../models/TelemetrySnapshot');
const { DailyTraffic, TrafficTotals } = require('../models/TrafficStats');
const { livekitEnabled } = require('../config/env');
const { getRoomTelemetry } = require('./livekit');

const SAMPLE_INTERVAL_MS = 5000;
const RETENTION_MS = 24 * 60 * 60 * 1000;

let timer = null;
let collecting = false;
let previousCpu = null;
let previousNetwork = null;
let lastBootTotals = { rx: 0, tx: 0 };
let pendingTraffic = { rx: 0, tx: 0, peakParticipants: 0, peakRooms: 0 };
let flushCounter = 0;
let cleanupCounter = 0;

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function cpuTotals() {
  return os.cpus().reduce((total, cpu) => {
    const values = Object.values(cpu.times);
    return { total: total.total + values.reduce((sum, value) => sum + value, 0), idle: total.idle + cpu.times.idle };
  }, { total: 0, idle: 0 });
}

async function networkTotals() {
  try {
    const content = await fs.readFile('/proc/net/dev', 'utf8');
    return content.split('\n').slice(2).reduce((total, line) => {
      const match = line.match(/^\s*([^:]+):\s*(.+)$/);
      if (!match) return total;
      const iface = match[1].trim();
      // Exclude loopback and Docker virtual bridge interfaces to avoid double-counting container traffic
      if (iface === 'lo' || /^(docker|br-|veth|virbr|tun|wg|sit|ip6)/.test(iface)) return total;
      const fields = match[2].trim().split(/\s+/).map(Number);
      return { rx: total.rx + (fields[0] || 0), tx: total.tx + (fields[8] || 0) };
    }, { rx: 0, tx: 0 });
  } catch {
    return null;
  }
}

function command(commandName, args) {
  return new Promise((resolve) => {
    execFile(commandName, args, { timeout: 1200 }, (error, stdout) => resolve(error ? '' : String(stdout).trim()));
  });
}

async function pm2Services() {
  try {
    const output = await command('pm2', ['jlist']);
    const processes = JSON.parse(output || '[]');
    const statusOf = (name) => processes.find((process) => process.name === name)?.pm2_env?.status || 'unavailable';
    return { backend: statusOf('unlimited-stream-backend'), frontend: statusOf('unlimited-stream-frontend') };
  } catch {
    return { backend: 'unavailable', frontend: 'unavailable' };
  }
}

function redisStatus() {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port: 6379 });
    let settled = false;
    const finish = (status) => { if (settled) return; settled = true; socket.destroy(); resolve(status); };
    socket.setTimeout(600, () => finish('offline'));
    socket.on('connect', () => socket.write('*1\r\n$4\r\nPING\r\n'));
    socket.on('data', (data) => finish(String(data).includes('PONG') ? 'online' : 'unhealthy'));
    socket.on('error', () => finish('offline'));
  });
}

async function nginxStatus() {
  const status = await command('systemctl', ['is-active', 'nginx']);
  return status || 'unavailable';
}

function cpuUsage() {
  const current = cpuTotals();
  const value = previousCpu && current.total > previousCpu.total
    ? ((current.total - previousCpu.total - (current.idle - previousCpu.idle)) / (current.total - previousCpu.total)) * 100
    : null;
  previousCpu = current;
  return value === null ? null : Math.round(Math.max(0, Math.min(100, value)) * 10) / 10;
}

function networkRates(current) {
  if (current) lastBootTotals = current;
  if (!current || !previousNetwork) {
    previousNetwork = current;
    return { rx: null, tx: null, deltaRx: 0, deltaTx: 0 };
  }
  const seconds = SAMPLE_INTERVAL_MS / 1000;
  const deltaRx = Math.max(0, current.rx - previousNetwork.rx);
  const deltaTx = Math.max(0, current.tx - previousNetwork.tx);
  const rates = { rx: deltaRx / seconds, tx: deltaTx / seconds, deltaRx, deltaTx };
  previousNetwork = current;
  return rates;
}

async function flushTrafficStats() {
  const { rx, tx, peakParticipants, peakRooms } = pendingTraffic;
  if (rx <= 0 && tx <= 0 && peakParticipants === 0 && peakRooms === 0) return;
  pendingTraffic = { rx: 0, tx: 0, peakParticipants: 0, peakRooms: 0 };
  const date = todayKey();
  try {
    await Promise.all([
      TrafficTotals.findOneAndUpdate(
        { key: 'main' },
        { $inc: { totalRxBytes: rx, totalTxBytes: tx }, $setOnInsert: { key: 'main', resetAt: new Date() } },
        { upsert: true }
      ),
      DailyTraffic.findOneAndUpdate(
        { date },
        {
          $inc: { rxBytes: rx, txBytes: tx },
          $max: { peakParticipants, peakRooms },
          $setOnInsert: { date },
        },
        { upsert: true }
      ),
    ]);
  } catch (err) {
    // Re-add unsaved delta on transient DB error
    pendingTraffic.rx += rx;
    pendingTraffic.tx += tx;
    console.warn('[telemetry] traffic flush failed:', err.message);
  }
}

async function trafficSummary(latestSnapshot = null) {
  await flushTrafficStats();
  const cutoff30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const today = todayKey();
  const [totalsDoc, days30] = await Promise.all([
    TrafficTotals.findOne({ key: 'main' }).lean().catch(() => null),
    DailyTraffic.find({ date: { $gte: cutoff30 } }).sort({ date: -1 }).lean().catch(() => []),
  ]);
  const todayDoc = days30.find((d) => d.date === today) || { rxBytes: 0, txBytes: 0, peakParticipants: 0, peakRooms: 0 };
  const monthRx = days30.reduce((sum, d) => sum + (Number(d.rxBytes) || 0), 0);
  const monthTx = days30.reduce((sum, d) => sum + (Number(d.txBytes) || 0), 0);

  const liveRx = Math.max(0, Number(latestSnapshot?.networkRx) || 0);
  const liveTx = Math.max(0, Number(latestSnapshot?.networkTx) || 0);
  const liveTotal = liveRx + liveTx;
  const activeUsers = Math.max(0, Number(latestSnapshot?.activeParticipants) || 0);
  const activeRooms = Math.max(0, Number(latestSnapshot?.activeRooms) || 0);

  return {
    live: {
      rxBytesPerSec: liveRx,
      txBytesPerSec: liveTx,
      totalBytesPerSec: liveTotal,
      projectedGbPerHour: Math.round(((liveTotal * 3600) / (1024 ** 3)) * 100) / 100,
      perUserBytesPerSec: activeUsers > 0 ? liveTotal / activeUsers : 0,
      perRoomBytesPerSec: activeRooms > 0 ? liveTotal / activeRooms : 0,
      activeParticipants: activeUsers,
      activeRooms,
    },
    today: {
      rxBytes: Number(todayDoc.rxBytes) || 0,
      txBytes: Number(todayDoc.txBytes) || 0,
      totalBytes: (Number(todayDoc.rxBytes) || 0) + (Number(todayDoc.txBytes) || 0),
      peakParticipants: Number(todayDoc.peakParticipants) || 0,
      peakRooms: Number(todayDoc.peakRooms) || 0,
    },
    last30Days: {
      rxBytes: monthRx,
      txBytes: monthTx,
      totalBytes: monthRx + monthTx,
    },
    allTime: {
      rxBytes: Number(totalsDoc?.totalRxBytes) || 0,
      txBytes: Number(totalsDoc?.totalTxBytes) || 0,
      totalBytes: (Number(totalsDoc?.totalRxBytes) || 0) + (Number(totalsDoc?.totalTxBytes) || 0),
      resetAt: totalsDoc?.resetAt || null,
    },
    sinceBoot: {
      rxBytes: Number(lastBootTotals?.rx) || 0,
      txBytes: Number(lastBootTotals?.tx) || 0,
      totalBytes: (Number(lastBootTotals?.rx) || 0) + (Number(lastBootTotals?.tx) || 0),
    },
    daily: days30.slice(0, 14).map((d) => ({
      date: d.date,
      rxBytes: Number(d.rxBytes) || 0,
      txBytes: Number(d.txBytes) || 0,
      totalBytes: (Number(d.rxBytes) || 0) + (Number(d.txBytes) || 0),
      peakParticipants: Number(d.peakParticipants) || 0,
      peakRooms: Number(d.peakRooms) || 0,
    })),
  };
}

async function resetTrafficTotals() {
  pendingTraffic = { rx: 0, tx: 0, peakParticipants: 0, peakRooms: 0 };
  await TrafficTotals.findOneAndUpdate(
    { key: 'main' },
    { $set: { totalRxBytes: 0, totalTxBytes: 0, resetAt: new Date() } },
    { upsert: true }
  );
  return trafficSummary();
}

async function collectSnapshot() {
  const [network, services, redis, nginx, rooms] = await Promise.all([
    networkTotals(),
    pm2Services(),
    redisStatus(),
    nginxStatus(),
    livekitEnabled ? getRoomTelemetry().catch(() => ({ status: 'unavailable', rooms: 0, participants: 0, publishers: 0, subscribers: 0 })) : Promise.resolve({ status: 'disabled', rooms: 0, participants: 0, publishers: 0, subscribers: 0 }),
  ]);
  const memory = { total: Math.round(os.totalmem() / 1024 / 1024), free: Math.round(os.freemem() / 1024 / 1024) };
  const rates = networkRates(network);
  const snapshot = {
    capturedAt: new Date(),
    serverUptimeSeconds: os.uptime(),
    cpu: cpuUsage(),
    loadAverage: os.loadavg()[0],
    ramUsed: memory.total - memory.free,
    ramTotal: memory.total,
    networkRx: rates.rx,
    networkTx: rates.tx,
    activeRooms: rooms.rooms,
    activeParticipants: rooms.participants,
    activePublishers: rooms.publishers,
    activeSubscribers: rooms.subscribers,
    services: {
      backend: services.backend,
      frontend: services.frontend,
      mongodb: mongoose.connection.readyState === 1 ? 'online' : 'offline',
      redis,
      livekit: rooms.status,
      nginx,
    },
  };
  await TelemetrySnapshot.create(snapshot);
  pendingTraffic.rx += rates.deltaRx || 0;
  pendingTraffic.tx += rates.deltaTx || 0;
  pendingTraffic.peakParticipants = Math.max(pendingTraffic.peakParticipants, Number(rooms.participants) || 0);
  pendingTraffic.peakRooms = Math.max(pendingTraffic.peakRooms, Number(rooms.rooms) || 0);
  flushCounter += 1;
  if (flushCounter >= 6) { // every ~30s
    flushCounter = 0;
    await flushTrafficStats();
  }
  cleanupCounter += 1;
  if (cleanupCounter >= 60) {
    cleanupCounter = 0;
    await TelemetrySnapshot.deleteMany({ capturedAt: { $lt: new Date(Date.now() - RETENTION_MS) } });
  }
  return snapshot;
}

async function telemetryHistory(limit = 360) {
  const snapshots = await TelemetrySnapshot.find().sort({ capturedAt: -1 }).limit(Math.min(Math.max(Number(limit) || 360, 1), 17280)).lean();
  return snapshots.reverse();
}

function startTelemetryCollector() {
  if (timer) return;
  const tick = async () => {
    if (collecting) return;
    collecting = true;
    try { await collectSnapshot(); } catch (error) { console.error('[telemetry]', error.message); } finally { collecting = false; }
  };
  void tick();
  timer = setInterval(tick, SAMPLE_INTERVAL_MS);
}

module.exports = { collectSnapshot, telemetryHistory, trafficSummary, resetTrafficTotals, startTelemetryCollector };
