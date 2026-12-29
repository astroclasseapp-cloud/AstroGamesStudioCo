'use strict';

const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const { hashPassword, ALL_PERMISSIONS } = require('./auth');
const { makeId } = require('./http');

const STORE_KEY = 'astrogames:studio:v2';
const BLOB_PATH = 'astrogames/studio-v2.json';
const TMP_PATH = path.join(process.env.TMPDIR || process.env.TEMP || '/tmp', 'astrogames_studio_v2.json');

let memoryStore = null;
let blobAccessOverride = null;

// Mot de passe du compte fondateur « Astroclasse ».
// Par défaut : Robin2012!  — modifiable avec la variable ADMIN_PASSWORD dans Vercel.
// À chaque déploiement, si ce mot de passe a changé, le compte Astroclasse est resynchronisé automatiquement
// (même si le compte existait déjà dans le stockage avec un ancien mot de passe).
const DEFAULT_ADMIN_PASSWORD = 'Robin2012!';

function getInitialPassword() {
  const fromEnv = String(process.env.ADMIN_PASSWORD || '').trim();
  if (fromEnv.length >= 6) return fromEnv;
  return DEFAULT_ADMIN_PASSWORD;
}

function passwordFingerprint(pw) {
  return crypto.createHash('sha256').update('astrogames-admin-pw:' + String(pw)).digest('hex').slice(0, 16);
}

function getKvConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
  if (url && token) {
    return { url: url.replace(/\/+$/, ''), token: token };
  }
  return null;
}

function getBlobConfig() {
  // Deux modes d'authentification Vercel Blob :
  //  1) BLOB_READ_WRITE_TOKEN (token statique) ;
  //  2) OIDC : BLOB_STORE_ID (+ VERCEL_OIDC_TOKEN fourni automatiquement par Vercel). Aucun token à passer.
  const token = process.env.BLOB_READ_WRITE_TOKEN || '';
  const storeId = process.env.BLOB_STORE_ID || '';
  if (!token && !storeId) return null;
  // 'private' par défaut : le fichier contient les comptes, hash de mots de passe,
  // messages et revenus, il ne doit pas être lisible par simple URL.
  // Mettre BLOB_ACCESS=public uniquement si le Store Blob a été créé en mode Public.
  const wanted = String(process.env.BLOB_ACCESS || 'private').toLowerCase() === 'public' ? 'public' : 'private';
  return { token: token, storeId: storeId, access: blobAccessOverride || wanted };
}

// Options d'authentification : on ne passe le token que s'il existe, sinon le SDK utilise l'OIDC.
function blobAuthOptions(cfg) {
  return cfg.token ? { token: cfg.token } : {};
}

function getStorageMode() {
  if (getBlobConfig()) return 'blob';
  if (getKvConfig()) return 'kv';
  return 'tmp';
}

function buildSeedData() {
  const initialPassword = getInitialPassword();

  const owner = {
    id: 'usr_astroclasse',
    username: 'Astroclasse',
    displayName: 'Astroclasse',
    passwordHash: hashPassword(initialPassword),
    pwSyncFp: passwordFingerprint(initialPassword),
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

async function blobAttempt(blob, cfg, access, action, value) {
  if (action === 'GET') {
    // get() gère les Stores publics et privés (le token est envoyé automatiquement).
    // useCache:false → toujours la dernière version écrite, même après un PUT récent.
    let result;
    try {
      result = await blob.get(BLOB_PATH, Object.assign({ access: access, useCache: false }, blobAuthOptions(cfg)));
    } catch (err) {
      if (err && (err.name === 'BlobNotFoundError' || /not.?found/i.test(String(err.message)))) return null;
      throw err;
    }
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    return await new Response(result.stream).text();
  }
  if (action === 'PUT') {
    await blob.put(BLOB_PATH, JSON.stringify(value), Object.assign({
      access: access,
      addRandomSuffix: false,
      allowOverwrite: true,
      cacheControlMaxAge: 60,
      contentType: 'application/json'
    }, blobAuthOptions(cfg)));
    return true;
  }
  return null;
}

function looksLikeAccessMismatch(err) {
  const msg = String(err && err.message ? err.message : err);
  return /access|private|public/i.test(msg);
}

async function blobCommand(action, value) {
  const cfg = getBlobConfig();
  if (!cfg) return null;

  const blob = require('@vercel/blob');
  try {
    return await blobAttempt(blob, cfg, cfg.access, action, value);
  } catch (err) {
    // Le type du Store (public/privé) ne correspond pas à BLOB_ACCESS : on essaie l'autre mode
    // et on le mémorise, pour que la connexion fonctionne sans réglage manuel.
    if (looksLikeAccessMismatch(err)) {
      const other = cfg.access === 'private' ? 'public' : 'private';
      try {
        const out = await blobAttempt(blob, cfg, other, action, value);
        blobAccessOverride = other;
        console.warn('[AstroGames] Le Store Blob est en mode ' + other + ' : ajoutez BLOB_ACCESS=' + other + ' dans Vercel.');
        return out;
      } catch (_) { /* on remonte l'erreur d'origine ci-dessous */ }
    }
    throw new Error('Stockage Blob (accès ' + cfg.access + ') : ' + (err && err.message ? err.message : err));
  }
}

async function checkBlob() {
  const cfg = getBlobConfig();
  if (!cfg) return { configured: false };
  try {
    await blobCommand('GET');
    return { configured: true, ok: true, access: getBlobConfig().access };
  } catch (err) {
    return { configured: true, ok: false, access: cfg.access, error: String(err.message || err).slice(0, 300) };
  }
}

async function loadStore() {
  const blobCfg = getBlobConfig();
  if (blobCfg) {
    try {
      const raw = await blobCommand('GET');
      if (raw && typeof raw === 'string') {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.users) && parsed.users.length > 0) {
          await syncOwner(parsed, true);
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
            await syncOwner(parsed, true);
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
          await syncOwner(parsed, true);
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
    await syncOwner(memoryStore, true);
    return memoryStore;
  }

  try {
    if (fs.existsSync(TMP_PATH)) {
      const raw = fs.readFileSync(TMP_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.users) && parsed.users.length > 0) {
        await syncOwner(parsed, true);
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

// Retourne true si le store a été modifié (il faut alors le sauvegarder).
function ensureOwnerExists(store) {
  let changed = false;
  const found = store.users.find(function (u) {
    return u.isPrimaryOwner === true || String(u.username || '').toLowerCase() === 'astroclasse';
  });
  const initialPassword = getInitialPassword();
  const fp = passwordFingerprint(initialPassword);
  if (!found) {
    store.users.unshift({
      id: 'usr_astroclasse',
      username: 'Astroclasse',
      displayName: 'Astroclasse',
      passwordHash: hashPassword(initialPassword),
      pwSyncFp: fp,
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
    changed = true;
  } else {
    found.isPrimaryOwner = true;
    found.role = 'owner';
    found.active = true;
    found.permissions = ALL_PERMISSIONS.slice();
    // Resynchronise le mot de passe du fondateur quand la valeur configurée change
    // (ou n'a jamais été appliquée à un compte déjà existant). Ensuite, le fondateur
    // reste libre de le changer depuis l'interface : la synchro ne rejoue pas.
    if (found.pwSyncFp !== fp) {
      found.passwordHash = hashPassword(initialPassword);
      found.pwSyncFp = fp;
      changed = true;
    }
  }
  return changed;
}

// Applique la synchro du compte fondateur et la sauvegarde si besoin (sans jamais faire échouer la requête).
async function syncOwner(store, persist) {
  const changed = ensureOwnerExists(store);
  if (changed && persist) {
    try { await saveStore(store); } catch (err) { console.error('Owner sync save error:', err.message); }
  }
  return store;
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
  checkBlob,
  getBlobConfig,
  getKvConfig,
  loadStore,
  saveStore,
  pushAudit,
  getAuthenticatedUser,
  buildSeedData,
  syncOwner,
  DEFAULT_ADMIN_PASSWORD
};
