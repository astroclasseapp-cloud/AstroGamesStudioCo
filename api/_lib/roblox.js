'use strict';

const cache = new Map();

function getCached(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.exp) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function setCached(key, value, ttlMs) {
  if (cache.size > 300) {
    const firstKey = cache.keys().next().value;
    cache.delete(firstKey);
  }
  cache.set(key, { value: value, exp: Date.now() + (ttlMs || 60000) });
}

function isDigits(val) {
  return typeof val === 'string' || typeof val === 'number'
    ? /^\d{1,20}$/.test(String(val).trim())
    : false;
}

function sanitizeIdList(raw, max) {
  const parts = String(raw || '')
    .split(',')
    .map(function (s) { return s.trim(); })
    .filter(isDigits);
  const unique = [];
  for (let i = 0; i < parts.length; i++) {
    if (unique.indexOf(parts[i]) === -1) unique.push(parts[i]);
    if (unique.length >= (max || 50)) break;
  }
  return unique;
}

function sanitizeUsername(raw) {
  return String(raw || '').trim().replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20);
}

async function robloxFetch(url, options) {
  const opts = options || {};
  const ttl = opts.ttlMs !== undefined ? opts.ttlMs : 60000;
  const cacheKey = (opts.method || 'GET') + ':' + url + ':' + (opts.body || '');

  if (ttl > 0 && !opts.skipCache) {
    const hit = getCached(cacheKey);
    if (hit !== null) return hit;
  }

  const controller = new AbortController();
  const timeout = setTimeout(function () {
    controller.abort();
  }, opts.timeoutMs || 8000);

  const started = Date.now();
  try {
    const headers = Object.assign({
      'Accept': 'application/json',
      'User-Agent': 'AstroGamesStudioCo/1.0'
    }, opts.headers || {});

    if (opts.useCookie && process.env.ROBLOX_COOKIE) {
      headers['Cookie'] = '.ROBLOSECURITY=' + process.env.ROBLOX_COOKIE;
    }

    const res = await fetch(url, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body || undefined,
      signal: controller.signal
    });

    const latencyMs = Date.now() - started;
    let json = null;
    const text = await res.text();
    try {
      json = text ? JSON.parse(text) : null;
    } catch (_) {
      json = { raw: text.slice(0, 400) };
    }

    if (!res.ok) {
      const msg = (json && json.errors && json.errors[0] && json.errors[0].message)
        || (json && json.message)
        || ('Erreur Roblox HTTP ' + res.status);
      const err = new Error(msg);
      err.status = res.status;
      err.latencyMs = latencyMs;
      err.url = url;
      throw err;
    }

    const result = { data: json, latencyMs: latencyMs, url: url };
    if (ttl > 0) setCached(cacheKey, result, ttl);
    return result;
  } finally {
    clearTimeout(timeout);
  }
}

async function resolveUniverseId(placeId) {
  if (!isDigits(placeId)) throw new Error('Place ID invalide.');
  const res = await robloxFetch(
    'https://apis.roblox.com/universes/v1/places/' + placeId + '/universe',
    { ttlMs: 300000 }
  );
  const uid = res.data && res.data.universeId;
  if (!uid) throw new Error('Impossible de trouver l’Universe ID pour ce Place ID.');
  return { universeId: String(uid), latencyMs: res.latencyMs, url: res.url };
}

async function getAvatarHeadshots(userIds, size) {
  const ids = sanitizeIdList(Array.isArray(userIds) ? userIds.join(',') : userIds, 100);
  if (!ids.length) return {};
  const sz = size || '150x150';
  const url = 'https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=' +
    ids.join(',') + '&size=' + encodeURIComponent(sz) + '&format=Png&isCircular=false';
  try {
    const res = await robloxFetch(url, { ttlMs: 180000 });
    const map = {};
    const list = (res.data && res.data.data) || [];
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (item && item.targetId && item.imageUrl) {
        map[String(item.targetId)] = item.imageUrl;
      }
    }
    return map;
  } catch (_) {
    return {};
  }
}

async function getGameIcons(universeIds, size) {
  const ids = sanitizeIdList(Array.isArray(universeIds) ? universeIds.join(',') : universeIds, 50);
  if (!ids.length) return {};
  const sz = size || '256x256';
  const url = 'https://thumbnails.roblox.com/v1/games/icons?universeIds=' +
    ids.join(',') + '&size=' + encodeURIComponent(sz) + '&format=Png&isCircular=false';
  try {
    const res = await robloxFetch(url, { ttlMs: 180000 });
    const map = {};
    const list = (res.data && res.data.data) || [];
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (item && item.targetId && item.imageUrl) {
        map[String(item.targetId)] = item.imageUrl;
      }
    }
    return map;
  } catch (_) {
    return {};
  }
}

async function getGroupIcons(groupIds, size) {
  const ids = sanitizeIdList(Array.isArray(groupIds) ? groupIds.join(',') : groupIds, 50);
  if (!ids.length) return {};
  const sz = size || '150x150';
  const url = 'https://thumbnails.roblox.com/v1/groups/icons?groupIds=' +
    ids.join(',') + '&size=' + encodeURIComponent(sz) + '&format=Png&isCircular=false';
  try {
    const res = await robloxFetch(url, { ttlMs: 300000 });
    const map = {};
    const list = (res.data && res.data.data) || [];
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (item && item.targetId && item.imageUrl) {
        map[String(item.targetId)] = item.imageUrl;
      }
    }
    return map;
  } catch (_) {
    return {};
  }
}

module.exports = {
  isDigits,
  sanitizeIdList,
  sanitizeUsername,
  robloxFetch,
  resolveUniverseId,
  getAvatarHeadshots,
  getGameIcons,
  getGroupIcons
};
