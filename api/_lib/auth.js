'use strict';

const crypto = require('crypto');
const { parseCookies, setCookie, isSecureRequest } = require('./http');

const SESSION_COOKIE_NAME = 'ag_studio_session';
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 7; // 7 jours

const ROLE_LABELS = {
  owner: 'Fondateur',
  admin: 'Administrateur',
  lead_dev: 'Lead Dev',
  developer: 'Développeur',
  designer: 'Designer / UI',
  builder: 'Builder / Map',
  recruiter: 'Recruteur',
  moderator: 'Modérateur',
  viewer: 'Observateur'
};

const ALL_PERMISSIONS = [
  'dashboard',
  'chat',
  'tasks',
  'notes',
  'commissions',
  'revenues',
  'games',
  'group',
  'api_explorer'
];

const DEFAULT_ROLE_PERMISSIONS = {
  owner: ALL_PERMISSIONS.slice(),
  admin: ALL_PERMISSIONS.slice(),
  lead_dev: ['dashboard', 'chat', 'tasks', 'notes', 'commissions', 'games', 'group', 'api_explorer'],
  developer: ['dashboard', 'chat', 'tasks', 'notes', 'commissions', 'games', 'group', 'api_explorer'],
  designer: ['dashboard', 'chat', 'tasks', 'notes', 'commissions', 'games', 'group'],
  builder: ['dashboard', 'chat', 'tasks', 'notes', 'commissions', 'games', 'group'],
  recruiter: ['dashboard', 'chat', 'tasks', 'notes', 'commissions', 'group'],
  moderator: ['dashboard', 'chat', 'tasks', 'notes', 'games', 'group'],
  viewer: ['dashboard', 'notes', 'games', 'group']
};

// Le secret de signature DOIT être identique sur toutes les instances serverless, sinon
// la connexion réussit sur une instance et le cookie est refusé par la suivante.
// Ordre : SESSION_SECRET (même courte) → valeur privée Vercel → identifiants stables du projet → constante.
function getSessionSecret() {
  const fromEnv = String(process.env.SESSION_SECRET || '').trim();
  if (fromEnv.length >= 16) return fromEnv;
  if (fromEnv) {
    return crypto.createHash('sha256').update('astrogames-session-env:' + fromEnv).digest('hex');
  }
  const priv = process.env.BLOB_READ_WRITE_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
  if (priv) {
    return crypto.createHash('sha256').update('astrogames-session:' + priv).digest('hex');
  }
  const stable = process.env.BLOB_STORE_ID || process.env.VERCEL_PROJECT_ID || process.env.VERCEL_PROJECT_PRODUCTION_URL || 'astrogames-studio';
  return crypto.createHash('sha256').update('astrogames-session-stable:' + stable).digest('hex');
}

function isUsingDefaultSecret() {
  return !(process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16);
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return salt + ':' + derived;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const salt = parts[0];
  const expectedHex = parts[1];
  try {
    const derived = crypto.scryptSync(String(password), salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch (_) {
    return false;
  }
}

function base64urlEncode(str) {
  return Buffer.from(str, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64urlDecode(str) {
  let b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  return Buffer.from(b64, 'base64').toString('utf8');
}

function signToken(payload) {
  const encoded = base64urlEncode(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  return encoded + '.' + sig;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const dot = token.indexOf('.');
  if (dot === -1) return null;
  const encoded = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(base64urlDecode(encoded));
    if (!payload || !payload.uid || !payload.exp) return null;
    if (Date.now() > payload.exp) return null;
    return payload;
  } catch (_) {
    return null;
  }
}

function createSessionCookie(req, res, user) {
  const now = Date.now();
  const payload = {
    uid: user.id,
    username: user.username,
    iat: now,
    exp: now + SESSION_MAX_AGE_SEC * 1000
  };
  const token = signToken(payload);
  setCookie(res, SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'Lax',
    maxAge: SESSION_MAX_AGE_SEC,
    secure: isSecureRequest(req)
  });
}

function clearSessionCookie(req, res) {
  setCookie(res, SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'Lax',
    maxAge: 0,
    secure: isSecureRequest(req)
  });
}

function getSessionPayload(req) {
  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return null;
  return verifyToken(token);
}

function isSuperAdmin(user) {
  if (!user) return false;
  return Boolean(
    user.isPrimaryOwner === true ||
    String(user.username || '').toLowerCase() === 'astroclasse'
  );
}

function sanitizeUserForClient(user) {
  if (!user) return null;
  const superAdmin = isSuperAdmin(user);
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName || user.username,
    role: superAdmin ? 'owner' : (user.role || 'viewer'),
    roleLabel: superAdmin ? ROLE_LABELS.owner : (ROLE_LABELS[user.role] || user.role || 'Membre'),
    title: user.title || '',
    robloxUsername: user.robloxUsername || '',
    robloxUserId: user.robloxUserId || null,
    avatarUrl: user.avatarUrl || '',
    email: user.email || '',
    splitPercent: typeof user.splitPercent === 'number' ? user.splitPercent : 0,
    permissions: superAdmin
      ? ALL_PERMISSIONS.slice()
      : Array.isArray(user.permissions)
        ? user.permissions.slice()
        : (DEFAULT_ROLE_PERMISSIONS[user.role] || DEFAULT_ROLE_PERMISSIONS.viewer).slice(),
    active: user.active !== false,
    isPrimaryOwner: superAdmin,
    isSuperAdmin: superAdmin,
    twoFactor: Boolean(user.totp && user.totp.enabled),
    createdAt: user.createdAt || null,
    lastLoginAt: user.lastLoginAt || null
  };
}

function hasPermission(user, perm) {
  if (!user || user.active === false) return false;
  if (isSuperAdmin(user)) return true;
  if (!perm) return true;
  const perms = Array.isArray(user.permissions)
    ? user.permissions
    : (DEFAULT_ROLE_PERMISSIONS[user.role] || []);
  return perms.indexOf(perm) !== -1;
}

module.exports = {
  SESSION_COOKIE_NAME,
  ROLE_LABELS,
  ALL_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS,
  hashPassword,
  verifyPassword,
  createSessionCookie,
  clearSessionCookie,
  getSessionPayload,
  isSuperAdmin,
  isUsingDefaultSecret,
  sanitizeUserForClient,
  hasPermission
};
