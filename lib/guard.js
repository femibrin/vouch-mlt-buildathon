// Request guard shared by every /api route.
//
// 1. Same-origin only: the request's Origin (or Referer) must match the host
//    serving the function. Covers production, preview deploys and `vercel dev`
//    without a hard-coded list. Extra origins: ALLOWED_ORIGINS env (comma list).
// 2. Per-IP rate limit, per route.
//
// Limits of this guard, so nobody over-trusts it:
// - The Origin header can be forged by a script; this stops other websites and
//   casual drive-by calls, not a determined caller.
// - The rate limit lives in function memory, so it resets on cold start and is
//   not shared across instances. The hard backstop is a monthly spend limit on
//   the Anthropic API key.

const WINDOW_MS = 10 * 60 * 1000;
const hits = new Map(); // "route|ip" -> [timestamps]

function originHost(req) {
  const raw = req.headers.origin || req.headers.referer;
  if (!raw) return null;
  try { return new URL(raw).host; } catch (e) { return null; }
}

function allowedHosts(req) {
  const own = req.headers['x-forwarded-host'] || req.headers.host;
  const extra = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => { try { return new URL(s).host; } catch (e) { return s; } });
  return [own, ...extra].filter(Boolean);
}

function clientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (fwd) return String(fwd).split(',')[0].trim();
  return req.headers['x-real-ip'] || (req.socket && req.socket.remoteAddress) || 'unknown';
}

// Returns true when the request was rejected and a response has been sent.
function guard(req, res, { route, limit = 20 } = {}) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return true;
  }

  const host = originHost(req);
  if (!host || !allowedHosts(req).includes(host)) {
    res.status(403).json({ error: 'Requests are only accepted from the Vouch app.' });
    return true;
  }

  const now = Date.now();
  const key = `${route}|${clientIp(req)}`;
  const recent = (hits.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= limit) {
    const retry = Math.ceil((WINDOW_MS - (now - recent[0])) / 1000);
    res.setHeader('Retry-After', String(retry));
    res.status(429).json({ error: `Too many requests. Try again in about ${Math.ceil(retry / 60)} min.` });
    hits.set(key, recent);
    return true;
  }
  recent.push(now);
  hits.set(key, recent);

  // Keep the map from growing without bound on a long-lived instance.
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k);
  }
  return false;
}

module.exports = { guard };
