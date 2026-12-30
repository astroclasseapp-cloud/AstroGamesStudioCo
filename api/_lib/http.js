'use strict';

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
}

function sendJson(res, status, data) {
  setSecurityHeaders(res);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.statusCode = status;
  res.end(JSON.stringify(data));
}

function sendError(res, status, message, extra) {
  sendJson(res, status, Object.assign({ ok: false, error: message }, extra || {}));
}

function parseCookies(req) {
  const header = req.headers && req.headers.cookie;
  const cookies = {};
  if (!header) return cookies;
  const parts = header.split(';');
  for (let i = 0; i < parts.length; i++) {
    const idx = parts[i].indexOf('=');
    if (idx === -1) continue;
    const key = parts[i].slice(0, idx).trim();
    const val = parts[i].slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(val);
    } catch (_) {
      cookies[key] = val;
    }
  }
  return cookies;
}

function setCookie(res, name, value, options) {
  const opts = options || {};
  const parts = [name + '=' + encodeURIComponent(value)];
  parts.push('Path=' + (opts.path || '/'));
  if (opts.httpOnly !== false) parts.push('HttpOnly');
  parts.push('SameSite=' + (opts.sameSite || 'Lax'));
  if (opts.maxAge !== undefined) parts.push('Max-Age=' + Math.floor(opts.maxAge));
  if (opts.secure) parts.push('Secure');
  const existing = res.getHeader('Set-Cookie');
  const next = parts.join('; ');
  if (!existing) {
    res.setHeader('Set-Cookie', next);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', existing.concat(next));
  } else {
    res.setHeader('Set-Cookie', [existing, next]);
  }
}

function isSecureRequest(req) {
  const proto = req.headers && req.headers['x-forwarded-proto'];
  if (proto === 'https') return true;
  if (process.env.VERCEL === '1' || process.env.NODE_ENV === 'production') {
    const host = (req.headers && req.headers.host) || '';
    if (host.startsWith('localhost') || host.startsWith('127.0.0.1')) return false;
    return true;
  }
  return false;
}

async function readJsonBody(req, maxBytes) {
  const limit = maxBytes || 2 * 1024 * 1024;
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  if (typeof req.body === 'string') {
    if (!req.body.trim()) return {};
    return JSON.parse(req.body);
  }
  if (Buffer.isBuffer(req.body)) {
    const rawBuf = req.body.toString('utf8');
    if (!rawBuf.trim()) return {};
    try { return JSON.parse(rawBuf); } catch (_) { throw new Error('JSON invalide.'); }
  }
  // Flux déjà consommé (requête sans corps, ex. DELETE) : inutile d'attendre un « end » qui ne viendra plus.
  if (req.readableEnded || (req.complete && req.readable === false)) return {};
  return new Promise(function (resolve, reject) {
    const chunks = [];
    let size = 0;
    req.on('data', function (chunk) {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('Corps de requête trop volumineux.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', function () {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        if (!raw.trim()) return resolve({});
        resolve(JSON.parse(raw));
      } catch (_) {
        reject(new Error('JSON invalide.'));
      }
    });
    req.on('error', reject);
  });
}

function getQuery(req) {
  if (req.query && typeof req.query === 'object') return req.query;
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    const q = {};
    url.searchParams.forEach(function (v, k) {
      q[k] = v;
    });
    return q;
  } catch (_) {
    return {};
  }
}

// IP du client telle que vue par Vercel (premier élément de x-forwarded-for).
function getClientIp(req) {
  const h = (req && req.headers) || {};
  const fwd = String(h['x-forwarded-for'] || '').split(',')[0].trim();
  const ip = fwd || String(h['x-real-ip'] || '').trim() || (req && req.socket && req.socket.remoteAddress) || '';
  return String(ip).replace(/^::ffff:/, '').slice(0, 64);
}

function getUserAgent(req) {
  return String((req && req.headers && req.headers['user-agent']) || '').slice(0, 200);
}

function makeId(prefix) {
  const rand = Math.random().toString(36).slice(2, 8);
  return (prefix ? prefix + '_' : '') + Date.now().toString(36) + '_' + rand;
}

function sanitizeText(val, maxLen) {
  if (val === null || val === undefined) return '';
  return String(val).trim().slice(0, maxLen || 1000);
}

function sanitizeNumber(val, fallback) {
  const n = Number(val);
  return Number.isFinite(n) ? n : (fallback || 0);
}

module.exports = {
  sendJson,
  sendError,
  parseCookies,
  setCookie,
  isSecureRequest,
  readJsonBody,
  getQuery,
  getClientIp,
  getUserAgent,
  makeId,
  sanitizeText,
  sanitizeNumber
};
