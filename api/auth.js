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
const { loadStore, saveStore, pushAudit, getSecurity, getAuthenticatedUser, getStorageMode, DEFAULT_ADMIN_PASSWORD } = require('./_lib/store');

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

      user.lastLoginAt = new Date().toISOString();
      pushAudit(store, user.username, 'LOGIN', 'Connexion réussie au portail studio.', meta);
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

    return sendError(res, 405, 'Action ou méthode non autorisée.');
  } catch (err) {
    console.error('Auth API error:', err);
    return sendError(res, 500, err.message || 'Erreur interne du serveur.');
  }
};
