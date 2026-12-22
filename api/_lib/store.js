'use strict';

const fs = require('fs');
const path = require('path');
const { hashPassword, ALL_PERMISSIONS } = require('./auth');
const { makeId } = require('./http');

const STORE_KEY = 'astrogames:studio:v2';
const BLOB_PATH = 'astrogames/studio-v2.json';
const TMP_PATH = path.join(process.env.TMPDIR || process.env.TEMP || '/tmp', 'astrogames_studio_v2.json');

let memoryStore = null;

function getKvConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
  if (url && token) {
    return { url: url.replace(/\/+$/, ''), token: token };
  }
  return null;
}

function getBlobConfig() {
  const token = process.env.BLOB_READ_WRITE_TOKEN || '';
  if (!token) return null;
  // 'private' par défaut : le fichier contient les comptes, hash de mots de passe,
  // messages et revenus, il ne doit pas être lisible par simple URL.
  // Mettre BLOB_ACCESS=public uniquement si le Store Blob a été créé en mode Public.
  const access = String(process.env.BLOB_ACCESS || 'private').toLowerCase() === 'public' ? 'public' : 'private';
  return { token: token, access: access };
}

function getStorageMode() {
  if (getBlobConfig()) return 'blob';
  if (getKvConfig()) return 'kv';
  return 'tmp';
}

function buildSeedData() {
  const initialPassword = process.env.ADMIN_INITIAL_PASSWORD || 'Robin2012!';

  const owner = {
    id: 'usr_astroclasse',
    username: 'Astroclasse',
    displayName: 'Astroclasse',
    passwordHash: hashPassword(initialPassword),
    role: 'owner',
    title: 'Fondateur & Directeur Studio',
    robloxUsername: 'Astroclasse',
    robloxUserId: null,
    avatarUrl: '',
    email: '',
    splitPercent: 0,
    permissions: ALL_PERMISSIONS.slice(),
    active: true,
    isPrimaryOwner: true,
    createdAt: new Date().toISOString(),
    lastLoginAt: null
  };

  const channels = [
    { id: 'general', name: 'général', description: 'Discussions générales d’AstroGamesStudioCo' },
    { id: 'dev-roblox', name: 'dev-roblox', description: 'Luau, builds, bugs, APIs et mises à jour' },
    { id: 'commissions', name: 'commissions', description: 'Suivi des paiements, recrutements et splits' },
    { id: 'recrutement', name: 'recrutement', description: 'Profils repérés, tests et intégrations' },
    { id: 'annonces', name: 'annonces', description: 'Communications officielles du studio' }
  ];

  return {
    version: 2,
    settings: {
      studioName: 'AstroGames Studio',
      studioTagline: 'Gestion Roblox Studio',
      defaultGroupId: '',
      currency: 'EUR',
      devexUsdPerRobux: 0.0035,
      eurPerUsd: 0.92,
      marketplaceFeeRate: 0.30,
      defaultTheme: 'light'
    },
    users: [owner],
    games: [],
    revenues: [],
    commissions: [],
    tasks: [],
    notes: [],
    software: [],
    channels: channels,
    messages: [],
    auditLogs: []
  };
}

async function kvCommand(cmdArray) {
  const cfg = getKvConfig();
  if (!cfg) return null;
  const res = await fetch(cfg.url, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + cfg.token,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(cmdArray)
  });
  if (!res.ok) {
    throw new Error('Erreur KV HTTP ' + res.status);
  }
  const data = await res.json();
  if (data && data.error) throw new Error(String(data.error));
  return data ? data.result : null;
}

async function blobCommand(action, value) {
  const cfg = getBlobConfig();
  if (!cfg) return null;

  const blob = require('@vercel/blob');
  try {
    if (action === 'GET') {
      // get() gère les Stores publics et privés (le token est envoyé automatiquement).
      // useCache:false → toujours la dernière version écrite, même après un PUT récent.
      const result = await blob.get(BLOB_PATH, {
        token: cfg.token,
        access: cfg.access,
        useCache: false
      });
      if (!result || result.statusCode !== 200 || !result.stream) return null;
      return await new Response(result.stream).text();
    }

    if (action === 'PUT') {
      await blob.put(BLOB_PATH, JSON.stringify(value), {
        token: cfg.token,
        access: cfg.access,
        addRandomSuffix: false,
        allowOverwrite: true,
        cacheControlMaxAge: 60,
        contentType: 'application/json'
      });
      return true;
    }
  } catch (err) {
    throw new Error('Stockage Blob (accès ' + cfg.access + ') : ' + (err && err.message ? err.message : err));
  }

  return null;
}

async function loadStore() {
  const blobCfg = getBlobConfig();
  if (blobCfg) {
    try {
      const raw = await blobCommand('GET');
      if (raw && typeof raw === 'string') {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.users) && parsed.users.length > 0) {
          ensureOwnerExists(parsed);
          memoryStore = parsed;
          return parsed;
        }
      }
    } catch (err) {
      // Lecture impossible : on s'arrête ici. Repartir d'un fichier vierge ferait écraser
      // les comptes/messages existants à la prochaine sauvegarde.
      console.error('Blob load error:', err.message);
      throw err;
    }

    const kvCfg = getKvConfig();
    if (kvCfg) {
      try {
        const raw = await kvCommand(['GET', STORE_KEY]);
        if (raw && typeof raw === 'string') {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.users) && parsed.users.length > 0) {
            ensureOwnerExists(parsed);
            memoryStore = parsed;
            await blobCommand('PUT', parsed);
            return parsed;
          }
        }
      } catch (err) {
        console.error('KV migration load error:', err.message);
      }
    }

    const seed = buildSeedData();
    try {
      await blobCommand('PUT', seed);
    } catch (err) {
      console.error('Blob seed error:', err.message);
    }
    memoryStore = seed;
    return seed;
  }

  const cfg = getKvConfig();
  if (cfg) {
    try {
      const raw = await kvCommand(['GET', STORE_KEY]);
      if (raw && typeof raw === 'string') {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.users) && parsed.users.length > 0) {
          ensureOwnerExists(parsed);
          memoryStore = parsed;
          return parsed;
        }
      }
    } catch (err) {
      console.error('KV load error, falling back:', err.message);
    }
    const seed = buildSeedData();
    try {
      await kvCommand(['SET', STORE_KEY, JSON.stringify(seed)]);
    } catch (err) {
      console.error('KV seed error:', err.message);
    }
    memoryStore = seed;
    return seed;
  }

  if (memoryStore && Array.isArray(memoryStore.users) && memoryStore.users.length > 0) {
    ensureOwnerExists(memoryStore);
    return memoryStore;
  }

  try {
    if (fs.existsSync(TMP_PATH)) {
      const raw = fs.readFileSync(TMP_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.users) && parsed.users.length > 0) {
        ensureOwnerExists(parsed);
        memoryStore = parsed;
        return parsed;
      }
    }
  } catch (_) {}

  const seed = buildSeedData();
  memoryStore = seed;
  try {
    fs.writeFileSync(TMP_PATH, JSON.stringify(seed), 'utf8');
  } catch (_) {}
  return seed;
}

function ensureOwnerExists(store) {
  const found = store.users.find(function (u) {
    return u.isPrimaryOwner === true || String(u.username || '').toLowerCase() === 'astroclasse';
  });
  if (!found) {
    const initialPassword = process.env.ADMIN_INITIAL_PASSWORD || 'Robin2012!';
    store.users.unshift({
      id: 'usr_astroclasse',
      username: 'Astroclasse',
      displayName: 'Astroclasse',
      passwordHash: hashPassword(initialPassword),
      role: 'owner',
      title: 'Fondateur & Directeur Studio',
      robloxUsername: 'Astroclasse',
      robloxUserId: null,
      avatarUrl: '',
      email: '',
      splitPercent: 40,
      permissions: ALL_PERMISSIONS.slice(),
      active: true,
      isPrimaryOwner: true,
      createdAt: new Date().toISOString(),
      lastLoginAt: null
    });
  } else {
    found.isPrimaryOwner = true;
    found.role = 'owner';
    found.active = true;
    found.permissions = ALL_PERMISSIONS.slice();
  }
}

async function saveStore(store) {
  memoryStore = store;
  const blobCfg = getBlobConfig();
  if (blobCfg) {
    await blobCommand('PUT', store);
    return true;
  }
  const cfg = getKvConfig();
  if (cfg) {
    await kvCommand(['SET', STORE_KEY, JSON.stringify(store)]);
    return true;
  }
  try {
    fs.writeFileSync(TMP_PATH, JSON.stringify(store), 'utf8');
  } catch (_) {}
  return true;
}

function pushAudit(store, actor, action, details) {
  if (!Array.isArray(store.auditLogs)) store.auditLogs = [];
  store.auditLogs.unshift({
    id: makeId('aud'),
    actor: actor || 'Système',
    action: action || 'INFO',
    details: String(details || '').slice(0, 500),
    createdAt: new Date().toISOString()
  });
  if (store.auditLogs.length > 200) {
    store.auditLogs = store.auditLogs.slice(0, 200);
  }
}

async function getAuthenticatedUser(req, store) {
  const { getSessionPayload } = require('./auth');
  const payload = getSessionPayload(req);
  if (!payload) return null;
  const db = store || await loadStore();
  const user = db.users.find(function (u) { return u.id === payload.uid; });
  if (!user || user.active === false) return null;
  return user;
}

module.exports = {
  getStorageMode,
  getBlobConfig,
  getKvConfig,
  loadStore,
  saveStore,
  pushAudit,
  getAuthenticatedUser,
  buildSeedData
};
