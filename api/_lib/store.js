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

// Mot de passe FIXE du compte fondateur « Astroclasse » : Robin2012!
// Il ne dépend d'aucune variable d'environnement et ne peut pas être remplacé : le compte est
// resynchronisé automatiquement, même s'il existait déjà dans le stockage avec un ancien mot de passe.
const DEFAULT_ADMIN_PASSWORD = 'Robin2012!';

function getInitialPassword() {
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

async function blobAttempt(blob, cfg, access, action, value, path) {
  const target = path || BLOB_PATH;
  if (action === 'GET') {
    // get() gère les Stores publics et privés (le token est envoyé automatiquement).
    // useCache:false → toujours la dernière version écrite, même après un PUT récent.
    let result;
    try {
      result = await blob.get(target, Object.assign({ access: access, useCache: false }, blobAuthOptions(cfg)));
    } catch (err) {
      if (err && (err.name === 'BlobNotFoundError' || /not.?found/i.test(String(err.message)))) return null;
      throw err;
    }
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    return await new Response(result.stream).text();
  }
  if (action === 'PUT') {
    await blob.put(target, JSON.stringify(value), Object.assign({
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

async function blobCommand(action, value, path) {
  const cfg = getBlobConfig();
  if (!cfg) return null;

  const blob = require('@vercel/blob');
  try {
    return await blobAttempt(blob, cfg, cfg.access, action, value, path);
  } catch (err) {
    // Le type du Store (public/privé) ne correspond pas à BLOB_ACCESS : on essaie l'autre mode
    // et on le mémorise, pour que la connexion fonctionne sans réglage manuel.
    if (looksLikeAccessMismatch(err)) {
      const other = cfg.access === 'private' ? 'public' : 'private';
      try {
        const out = await blobAttempt(blob, cfg, other, action, value, path);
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
    // Applique le mot de passe fixe du fondateur à un compte déjà existant (une seule fois par valeur).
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

// ---------- sauvegardes tournantes (7 jours + une sauvegarde manuelle) ----------
// Chaque sauvegarde est écrite dans son propre emplacement (jamais dans le fichier principal, sinon il doublerait de taille).
const BACKUP_SLOTS = ['d0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'manual'];

function backupLocation(slot) {
  const safe = BACKUP_SLOTS.indexOf(slot) !== -1 ? slot : 'manual';
  return { blob: 'astrogames/backups/slot-' + safe + '.json', kv: 'astrogames:backup:' + safe, file: path.join(process.env.TMPDIR || process.env.TEMP || '/tmp', 'astrogames_backup_' + safe + '.json') };
}

async function backupWrite(slot, value) {
  const loc = backupLocation(slot);
  if (getBlobConfig()) { await blobCommand('PUT', value, loc.blob); return 'blob'; }
  if (getKvConfig()) { await kvCommand(['SET', loc.kv, JSON.stringify(value)]); return 'kv'; }
  fs.writeFileSync(loc.file, JSON.stringify(value), 'utf8');
  return 'tmp';
}

async function backupRead(slot) {
  const loc = backupLocation(slot);
  let raw = null;
  if (getBlobConfig()) raw = await blobCommand('GET', undefined, loc.blob);
  else if (getKvConfig()) raw = await kvCommand(['GET', loc.kv]);
  else if (fs.existsSync(loc.file)) raw = fs.readFileSync(loc.file, 'utf8');
  if (!raw || typeof raw !== 'string') return null;
  return JSON.parse(raw);
}

// meta (facultatif) : { ip, ua } — conservé pour la surveillance des connexions.
function pushAudit(store, actor, action, details, meta) {
  if (!Array.isArray(store.auditLogs)) store.auditLogs = [];
  const entry = {
    id: makeId('aud'),
    actor: actor || 'Système',
    action: action || 'INFO',
    details: String(details || '').slice(0, 500),
    createdAt: new Date().toISOString()
  };
  if (meta && meta.ip) entry.ip = String(meta.ip).slice(0, 64);
  if (meta && meta.ua) entry.ua = String(meta.ua).slice(0, 200);
  store.auditLogs.unshift(entry);
  if (store.auditLogs.length > 800) {
    store.auditLogs = store.auditLogs.slice(0, 800);
  }
}

// Paramètres de sécurité persistés : révocation globale des sessions, adresses IP bloquées.
function getSecurity(store) {
  if (!store.security || typeof store.security !== 'object') store.security = {};
  if (!Array.isArray(store.security.blockedIps)) store.security.blockedIps = [];
  if (typeof store.security.sessionEpoch !== 'number') store.security.sessionEpoch = 0;
  return store.security;
}

async function getAuthenticatedUser(req, store) {
  const { getSessionPayload } = require('./auth');
  const payload = getSessionPayload(req);
  if (!payload) return null;
  const db = store || await loadStore();
  const epoch = db.security && Number(db.security.sessionEpoch);
  if (epoch && Number(payload.iat || 0) < epoch) return null; // session révoquée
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
  getSecurity,
  getAuthenticatedUser,
  buildSeedData,
  syncOwner,
  backupWrite,
  backupRead,
  BACKUP_SLOTS,
  DEFAULT_ADMIN_PASSWORD
};
