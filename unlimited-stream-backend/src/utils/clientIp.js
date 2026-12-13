function normalizeIp(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';
  return value.startsWith('::ffff:') ? value.slice(7) : value;
}

function getClientIp(req) {
  const forwarded = req?.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    const first = forwarded.split(',')[0].trim();
    if (first) return normalizeIp(first);
  }
  const realIp = req?.headers?.['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return normalizeIp(realIp);
  }
  return normalizeIp(req?.ip || req?.socket?.remoteAddress || '');
}

module.exports = { getClientIp, normalizeIp };
