const crypto = require('crypto');

// Short-lived in-flight reservation map so concurrent joins for the same name/account
// never receive the same display-name number before LiveKit reflects the first participant.
// key: `${channel}::${identity}` -> { name, expiresAt }
const reservations = new Map();
const RESERVATION_TTL_MS = 15_000;

function cleanupReservations(now = Date.now()) {
  for (const [k, v] of reservations) {
    if (v.expiresAt <= now) reservations.delete(k);
  }
}

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function shortDeviceSuffix(deviceId = '') {
  return crypto.createHash('sha256').update(String(deviceId || crypto.randomUUID())).digest('hex').slice(0, 8);
}

function buildDeviceIdentity(baseWho, deviceId, allowMultipleDevices) {
  if (!allowMultipleDevices) return baseWho;
  return `${baseWho}__d${shortDeviceSuffix(deviceId)}`;
}

function stripDeviceSuffix(identity = '') {
  return String(identity || '').replace(/__d[a-f0-9]{8}$/i, '');
}

/**
 * Allocates a unique numbered display name for a participant in a classroom without mutating
 * the underlying account name:
 *   1st active connection -> "Guest"
 *   2nd active connection -> "Guest 2"
 *   3rd active connection -> "Guest 3"
 *
 * Reuses the lowest available slot when a previous device disconnects, and preserves
 * the same device's existing name on reconnect.
 */
function allocateDisplayName({ channel, baseName, identity, existingParticipants = [], now = Date.now() }) {
  cleanupReservations(now);
  const cleanBase = String(baseName || '').trim() || 'کاربر';
  const ch = String(channel || '').toLowerCase();
  const id = String(identity || '');

  // If this exact device identity is already in the room with a matching name, keep it stable.
  const selfExisting = existingParticipants.find((p) => p.identity === id);
  const slotPattern = new RegExp(`^${escapeRegExp(cleanBase)}(?: (\\d+))?$`);
  if (selfExisting?.name && slotPattern.test(selfExisting.name.trim())) {
    const kept = selfExisting.name.trim();
    reservations.set(`${ch}::${id}`, { name: kept, expiresAt: now + RESERVATION_TTL_MS });
    return kept;
  }

  const usedSlots = new Set();
  const recordUsed = (name) => {
    const trimmed = String(name || '').trim();
    if (!trimmed) return;
    const match = trimmed.match(slotPattern);
    if (!match) return;
    const slot = match[1] ? Number(match[1]) : 1;
    if (Number.isInteger(slot) && slot >= 1) usedSlots.add(slot);
  };

  for (const p of existingParticipants) {
    if (p.identity === id) continue;
    recordUsed(p.name);
  }
  const prefix = `${ch}::`;
  for (const [key, entry] of reservations) {
    if (!key.startsWith(prefix)) continue;
    if (key === `${prefix}${id}`) continue;
    if (entry.expiresAt > now) recordUsed(entry.name);
  }

  let chosenSlot = 1;
  while (usedSlots.has(chosenSlot)) chosenSlot += 1;

  const finalName = chosenSlot === 1 ? cleanBase : `${cleanBase} ${chosenSlot}`;
  reservations.set(`${ch}::${id}`, { name: finalName, expiresAt: now + RESERVATION_TTL_MS });
  return finalName;
}

function clearReservationsForTest() {
  reservations.clear();
}

module.exports = {
  buildDeviceIdentity,
  stripDeviceSuffix,
  allocateDisplayName,
  clearReservationsForTest,
};
