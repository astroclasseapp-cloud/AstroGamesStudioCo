'use strict';

const { sendJson, sendError, readJsonBody, getQuery, getClientIp, getUserAgent } = require('./_lib/http');
const {
  verifyPassword,
  hashPassword,
  createSessionCookie,
  clearSessionCookie,
  sanitizeUserForClient,
  isUsingDefaultSecret,
  isSuperAdmin,
  ROLE_LABELS,
  ALL_PERMISSIONS
} = require('./_lib/auth');
const T = require('./_lib/totp');
const { loadStore, saveStore, pushAudit, getSecurity, getAuthenticatedUser, getStorageMode, DEFAULT_ADMIN_PASSWORD } = require('./_lib/store');

const MAX_CODE_FAILS = 5;
const LOCK_MS = 10 * 60 * 1000;

function totpOn(user) { return Boolean(user && user.totp && user.totp.enabled) && process.env.TOTP_DISABLED !== '1'; }
function twoFaState(user) {
  const t = (user && user.totp) || {};
  return { enabled: Boolean(t.enabled), suspendedByEnv: Boolean(t.enabled) && process.env.TOTP_DISABLED === '1', recoveryLeft: Array.isArray(t.recovery) ? t.recovery.filter(function (r) { return !r.used; }).length : 0, enabledAt: t.enabledAt || null };
}
// Vérifie un code à 6 chiffres ou un code de secours. Bloque 10 minutes après 5 échecs. Renvoie { ok, error, status }.
function checkSecondFactor(user, code) {
  const t = user.totp;
  if (t.lockUntil && Date.parse(t.lockUntil) > Date.now()) return { ok: false, status: 429, error: 'Trop d’essais. Réessaie dans quelques minutes.' };
  const c = String(code || '').trim();
  let good = false;
  if (/^\d[\d\s]{5,7}$/.test(c)) {
    const step = T.verify(t.secret, c, t.lastStep);
    if (step > 0) { t.lastStep = step; good = true; }
  } else if (c) {
    good = T.useRecovery(t.recovery, c);
  }
  if (good) { t.fails = 0; t.lockUntil = ''; return { ok: true }; }
  t.fails = (Number(t.fails) || 0) + 1;
  if (t.fails >= MAX_CODE_FAILS) { t.lockUntil = new Date(Date.now() + LOCK_MS).toISOString(); t.fails = 0; }
  return { ok: false, status: 401, error: 'Code de vérification incorrect.' };
}

module.exports = async function handler(req, res) {
  const query = getQuery(req);
  const action = String(query.action || 'me').toLowerCase();

  try {
    if (action === 'me' && req.method === 'GET') {
      const store = await loadStore();
      const user = await getAuthenticatedUser(req, store);
      if (!user) {
        return sendJson(res, 200, {
          ok: true,
          authenticated: false,
          user: null,
          studioName: (store.settings && store.settings.studioName) || 'AstroGames Studio'
        });
      }
      return sendJson(res, 200, {
        ok: true,
        authenticated: true,
        user: sanitizeUserForClient(user),
        settings: store.settings,
        storageMode: getStorageMode(),
        usingDefaultSecret: isUsingDefaultSecret(),
        robloxCookieConfigured: Boolean(process.env.ROBLOX_COOKIE),
        roleLabels: ROLE_LABELS,
        allPermissions: ALL_PERMISSIONS
      });
    }

    if (action === 'login' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const username = String(body.username || '').trim();
      const password = String(body.password || '');

      if (!username || !password) {
        return sendError(res, 400, 'Veuillez renseigner votre identifiant et votre mot de passe.');
      }

      const store = await loadStore();
      const meta = { ip: getClientIp(req), ua: getUserAgent(req) };

      // Pare-feu applicatif : adresses IP bloquées depuis la console admin (désactivable avec IP_BLOCKLIST_DISABLED=1).
      if (process.env.IP_BLOCKLIST_DISABLED !== '1' && meta.ip &&
          getSecurity(store).blockedIps.some(function (b) { return b.ip === meta.ip; })) {
        pushAudit(store, username || 'Inconnu', 'LOGIN_BLOCKED', 'Connexion refusée : adresse IP bloquée.', meta);
        await saveStore(store);
        return sendError(res, 403, 'Accès refusé depuis cette adresse.');
      }

      const user = store.users.find(function (u) {
        return String(u.username || '').toLowerCase() === username.toLowerCase();
      });

      let passwordOk = Boolean(user) && verifyPassword(password, user.passwordHash);
      // Filet de sécurité : le mot de passe d'Astroclasse est fixe (Robin2012!). S'il est correct mais que
      // le hash enregistré est périmé, on le remet d'aplomb au lieu de refuser la connexion.
      if (user && !passwordOk && isSuperAdmin(user) && password === DEFAULT_ADMIN_PASSWORD) {
        user.passwordHash = hashPassword(DEFAULT_ADMIN_PASSWORD);
        passwordOk = true;
      }

      if (!user || !passwordOk) {
        pushAudit(store, username || 'Inconnu', 'LOGIN_FAIL', 'Tentative de connexion échouée.', meta);
        await saveStore(store);
        return sendError(res, 401, 'Identifiant ou mot de passe incorrect.');
      }

      if (user.active === false) {
        return sendError(res, 403, 'Ce compte a été désactivé par l’administrateur.');
      }

      // Double authentification (facultative, activée par chaque utilisateur dans Paramètres).
      if (totpOn(user)) {
        if (!body.code) return sendJson(res, 200, { ok: true, needs2fa: true });
        const chk = checkSecondFactor(user, body.code);
        if (!chk.ok) {
          pushAudit(store, user.username, 'LOGIN_FAIL', 'Code de double authentification incorrect.', meta);
          await saveStore(store);
          return sendError(res, chk.status, chk.error);
        }
      }

      user.lastLoginAt = new Date().toISOString();
      pushAudit(store, user.username, 'LOGIN', 'Connexion réussie au portail studio.' + (totpOn(user) ? ' (double authentification)' : ''), meta);
      await saveStore(store);

      createSessionCookie(req, res, user);

      return sendJson(res, 200, {
        ok: true,
        user: sanitizeUserForClient(user),
        settings: store.settings,
        storageMode: getStorageMode(),
        usingDefaultSecret: isUsingDefaultSecret(),
        robloxCookieConfigured: Boolean(process.env.ROBLOX_COOKIE),
        roleLabels: ROLE_LABELS,
        allPermissions: ALL_PERMISSIONS
      });
    }

    if (action === 'logout' && req.method === 'POST') {
      clearSessionCookie(req, res);
      return sendJson(res, 200, { ok: true });
    }

    if (action === 'change-password' && req.method === 'POST') {
      const store = await loadStore();
      const user = await getAuthenticatedUser(req, store);
      if (!user) return sendError(res, 401, 'Authentification requise.');
      if (isSuperAdmin(user)) {
        return sendError(res, 403, 'Le mot de passe du compte Astroclasse est fixe et ne peut pas être modifié.');
      }

      const body = await readJsonBody(req);
      const currentPassword = String(body.currentPassword || '');
      const newPassword = String(body.newPassword || '');

      if (!verifyPassword(currentPassword, user.passwordHash)) {
        return sendError(res, 400, 'Le mot de passe actuel est incorrect.');
      }
      if (newPassword.length < 6) {
        return sendError(res, 400, 'Le nouveau mot de passe doit contenir au moins 6 caractères.');
      }

      user.passwordHash = hashPassword(newPassword);
      pushAudit(store, user.username, 'PASSWORD_CHANGE', 'Mot de passe personnel modifié.');
      await saveStore(store);

      return sendJson(res, 200, { ok: true, message: 'Mot de passe mis à jour.' });
    }

    // ------- double authentification (TOTP) : état, activation, désactivation, codes de secours -------
    if (action.indexOf('2fa-') === 0) {
      const store = await loadStore();
      const user = await getAuthenticatedUser(req, store);
      if (!user) return sendError(res, 401, 'Authentification requise.');
      const meta2 = { ip: getClientIp(req), ua: getUserAgent(req) };

      if (action === '2fa-status' && req.method === 'GET') return sendJson(res, 200, { ok: true, twoFactor: twoFaState(user) });
      if (req.method !== 'POST') return sendError(res, 405, 'Méthode non autorisée.');
      const body = await readJsonBody(req);
      const pwOk = function () { return verifyPassword(String(body.password || ''), user.passwordHash) || (isSuperAdmin(user) && String(body.password || '') === DEFAULT_ADMIN_PASSWORD); };

      if (action === '2fa-setup') {
        if (user.totp && user.totp.enabled) return sendError(res, 400, 'La double authentification est déjà active.');
        if (!pwOk()) return sendError(res, 400, 'Mot de passe incorrect.');
        const secret = T.generateSecret();
        user.totp = { enabled: false, pending: secret };
        await saveStore(store);
        return sendJson(res, 200, { ok: true, secret: secret.replace(/(.{4})/g, '$1 ').trim(), uri: T.otpauthUri(user.username, 'AstroGames Studio', secret) });
      }

      if (action === '2fa-enable') {
        if (!user.totp || !user.totp.pending) return sendError(res, 400, 'Commence par générer une clé.');
        const step = T.verify(user.totp.pending, body.code, 0);
        if (step < 0) return sendError(res, 400, 'Code incorrect. Vérifie l’heure de ton téléphone et réessaie.');
        const codes = T.generateRecoveryCodes(10);
        user.totp = { enabled: true, secret: user.totp.pending, lastStep: step, recovery: T.recoveryList(codes), enabledAt: new Date().toISOString(), fails: 0, lockUntil: '' };
        pushAudit(store, user.username, '2FA_ENABLE', 'Double authentification activée.', meta2);
        await saveStore(store);
        return sendJson(res, 200, { ok: true, recoveryCodes: codes, twoFactor: twoFaState(user) });
      }

      if (action === '2fa-disable' || action === '2fa-recovery') {
        if (!user.totp || !user.totp.enabled) return sendError(res, 400, 'La double authentification n’est pas active.');
        if (!pwOk()) return sendError(res, 400, 'Mot de passe incorrect.');
        const chk = checkSecondFactor(user, body.code);
        if (!chk.ok) { await saveStore(store); return sendError(res, chk.status === 429 ? 429 : 400, chk.error); }
        if (action === '2fa-disable') {
          user.totp = null; delete user.totp;
          pushAudit(store, user.username, '2FA_DISABLE', 'Double authentification désactivée.', meta2);
          await saveStore(store);
          return sendJson(res, 200, { ok: true, twoFactor: twoFaState(user) });
        }
        const codes = T.generateRecoveryCodes(10);
        user.totp.recovery = T.recoveryList(codes);
        pushAudit(store, user.username, '2FA_RECOVERY', 'Codes de secours régénérés.', meta2);
        await saveStore(store);
        return sendJson(res, 200, { ok: true, recoveryCodes: codes, twoFactor: twoFaState(user) });
      }
      return sendError(res, 405, 'Action ou méthode non autorisée.');
    }

    return sendError(res, 405, 'Action ou méthode non autorisée.');
  } catch (err) {
    console.error('Auth API error:', err);
    return sendError(res, 500, err.message || 'Erreur interne du serveur.');
  }
};
