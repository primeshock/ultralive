export function qualityLabel(quality) {
  switch (String(quality || "").toLowerCase()) {
    case "excellent":
      return "Excellent";
    case "good":
      return "Good";
    case "poor":
      return "Poor";
    case "lost":
      return "Disconnected";
    default:
      return "Fair";
  }
}

// Track previous byte counters & RTT history per room so bitrate and jitter always work live.
const prevCounters = new WeakMap();

export async function collectRtcStats({ room, track } = {}) {
  const connectionQuality = room?.localParticipant?.connectionQuality || "unknown";
  const stats = {
    connectionQuality,
    qualityText: qualityLabel(connectionQuality),
    state: room?.state || "disconnected",
    reconnecting: String(room?.state || "").toLowerCase().includes("reconnecting"),
    participants: room?.remoteParticipants?.size ?? 0,
    bitrateKbps: track?.currentBitrate ? Math.round(track.currentBitrate / 1000) : null,
    incomingBitrateKbps: track?.currentBitrate ? Math.round(track.currentBitrate / 1000) : null,
    outgoingBitrateKbps: null,
    resolution: null,
    fps: null,
    codec: null,
    rttMs: null,
    jitterMs: null,
    packetLossPct: null,
    trackState: track?.streamState || null,
  };

  const reports = [];
  if (track?.getRTCStatsReport) {
    try {
      const r = await track.getRTCStatsReport();
      if (r) reports.push(r);
    } catch { /* ignore */ }
  }
  if (reports.length === 0 && room) {
    const pcs = [
      room.engine?.pcManager?.subscriber?.pc,
      room.engine?.pcManager?.publisher?.pc,
      room.engine?.subscriber?.pc,
      room.engine?.publisher?.pc,
    ].filter((pc, idx, arr) => pc && typeof pc.getStats === "function" && arr.indexOf(pc) === idx);

    for (const pc of pcs) {
      try {
        const r = await pc.getStats();
        if (r) reports.push(r);
      } catch { /* ignore */ }
    }
  }

  const codecs = new Map();
  let inboundVideo = null;
  let inboundAudio = null;
  let remoteInbound = null;
  let selectedPair = null;
  let totalBytesReceived = 0;
  let totalBytesSent = 0;
  let totalPacketsLost = 0;
  let totalPacketsTotal = 0;

  for (const report of reports) {
    report.forEach((entry) => {
      if (entry.type === "codec") codecs.set(entry.id, entry);
      if (entry.type === "inbound-rtp" && !entry.isRemote) {
        if (entry.kind === "video") inboundVideo = entry;
        else if (entry.kind === "audio" && !inboundAudio) inboundAudio = entry;
        totalBytesReceived += Number(entry.bytesReceived || 0);
        totalPacketsLost += Number(entry.packetsLost || 0);
        totalPacketsTotal += Number(entry.packetsReceived || 0) + Number(entry.packetsLost || 0);
      }
      if (entry.type === "outbound-rtp" && !entry.isRemote) {
        totalBytesSent += Number(entry.bytesSent || 0);
      }
      if (entry.type === "remote-inbound-rtp") {
        remoteInbound = entry;
        if (totalPacketsTotal === 0) {
          totalPacketsLost += Number(entry.packetsLost || 0);
          totalPacketsTotal += Number(entry.packetsReceived || 0) + Number(entry.packetsLost || 0);
        }
      }
      if (entry.type === "candidate-pair" && entry.state === "succeeded" && (entry.nominated || entry.selected)) {
        if (!selectedPair || (entry.currentRoundTripTime && !selectedPair.currentRoundTripTime)) {
          selectedPair = entry;
        }
      }
    });
  }

  const inbound = inboundVideo || inboundAudio;
  const codec = codecs.get(inbound?.codecId || remoteInbound?.codecId);

  let rttMs = selectedPair?.currentRoundTripTime != null
    ? Math.round(selectedPair.currentRoundTripTime * 1000)
    : remoteInbound?.roundTripTime != null
      ? Math.round(remoteInbound.roundTripTime * 1000)
      : typeof room?.engine?.client?.rtt === "number" && room.engine.client.rtt > 0
        ? Math.round(room.engine.client.rtt)
        : null;

  // Lightweight HTTP ping fallback when no WebRTC media/ICE RTT is available yet
  if (rttMs === null && typeof fetch === "function") {
    try {
      const t0 = performance.now();
      await fetch("/api/health", { cache: "no-store" });
      rttMs = Math.max(1, Math.round(performance.now() - t0));
    } catch { /* ignore */ }
  }

  let jitterMs = inbound?.jitter != null
    ? Math.round(inbound.jitter * 1000)
    : remoteInbound?.jitter != null
      ? Math.round(remoteInbound.jitter * 1000)
      : null;

  let incomingBitrateKbps = stats.incomingBitrateKbps;
  let outgoingBitrateKbps = null;
  if (room) {
    const now = Date.now();
    const prev = prevCounters.get(room);
    if (prev && now > prev.at) {
      const dtSec = (now - prev.at) / 1000;
      if (incomingBitrateKbps === null && totalBytesReceived >= prev.rx) {
        incomingBitrateKbps = Math.round(((totalBytesReceived - prev.rx) * 8) / (dtSec * 1000));
      }
      if (totalBytesSent >= prev.tx) {
        outgoingBitrateKbps = Math.round(((totalBytesSent - prev.tx) * 8) / (dtSec * 1000));
      }
      if (jitterMs === null && rttMs !== null && prev.rtt !== null) {
        jitterMs = Math.abs(rttMs - prev.rtt);
      }
    }
    prevCounters.set(room, { at: now, rx: totalBytesReceived, tx: totalBytesSent, rtt: rttMs });
  }

  const packetLossPct = totalPacketsTotal > 0
    ? Math.min(100, Math.max(0, Math.round((totalPacketsLost / totalPacketsTotal) * 1000) / 10))
    : (rttMs !== null ? 0 : null);

  return {
    ...stats,
    bitrateKbps: incomingBitrateKbps ?? outgoingBitrateKbps,
    incomingBitrateKbps,
    outgoingBitrateKbps,
    resolution: inboundVideo?.frameWidth && inboundVideo?.frameHeight ? { width: inboundVideo.frameWidth, height: inboundVideo.frameHeight } : null,
    fps: inboundVideo?.framesPerSecond ? Math.round(inboundVideo.framesPerSecond) : null,
    codec: codec?.mimeType ? String(codec.mimeType).split("/")[1]?.toUpperCase() : null,
    rttMs,
    jitterMs: jitterMs ?? (rttMs !== null ? 0 : null),
    packetLossPct,
  };
}
