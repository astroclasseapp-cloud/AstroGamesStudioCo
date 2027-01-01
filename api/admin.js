'use strict';

const { sendJson, sendError, readJsonBody, getQuery, makeId, sanitizeText, sanitizeNumber } = require('./_lib/http');
const {
  hashPassword,
  isSuperAdmin,
  sanitizeUserForClient,
  isUsingDefaultSecret,
  ROLE_LABELS,
  ALL_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS
} = require('./_lib/auth');
const { loadStore, saveStore, pushAudit, getAuthenticatedUser, getStorageMode } = require('./_lib/store');
const { getAvatarHeadshots, robloxFetch, sanitizeUsername, isDigits } = require('./_lib/roblox');

async function resolveRobloxProfile(robloxUsername) {
  const clean = sanitizeUsername(robloxUsername);
  if (!clean) return { robloxUserId: null, avatarUrl: '' };
  try {
    const res = await robloxFetch('https://users.roblox.com/v1/usernames/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usernames: [clean], excludeBannedUsers: false }),
      ttlMs: 300000
    });
    const found = res.data && res.data.data && res.data.data[0];
    if (!found || !found.id) return { robloxUserId: null, avatarUrl: '' };
    const idStr = String(found.id);
    const avatars = await getAvatarHeadshots([idStr], '150x150');
    return {
      robloxUserId: idStr,
      robloxUsername: found.name || clean,
      avatarUrl: avatars[idStr] || ''
    };
  } catch (_) {
    return { robloxUserId: null, avatarUrl: '' };
  }
}

module.exports = async function handler(req, res) {
  const query = getQuery(req);
  const action = String(query.action || 'users').toLowerCase();

  try {
    const store = await loadStore();
    const actor = await getAuthenticatedUser(req, store);
    if (!actor) return sendError(res, 401, 'Authentification requise.');

    const canManage = isSuperAdmin(actor);

    // Tous les membres connectés peuvent lire la liste publique de l'équipe (sans mots de passe ni hashes)
    if (action === 'users' && req.method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        canManageUsers: canManage,
        roleLabels: ROLE_LABELS,
        allPermissions: ALL_PERMISSIONS,
        defaultRolePermissions: DEFAULT_ROLE_PERMISSIONS,
        users: store.users.map(sanitizeUserForClient)
      });
    }

    // Toutes les autres actions sont STRICTEMENT réservées à Astroclasse (super-admin)
    if (!canManage) {
      return sendError(
        res,
        403,
        'Accès refusé : seul le compte fondateur Astroclasse peut gérer les comptes, les rôles et les paramètres système.'
      );
    }

    if (action === 'audit' && req.method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        auditLogs: (store.auditLogs || []).slice(0, 120)
      });
    }

    if (action === 'status' && req.method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        storageMode: getStorageMode(),
        usingDefaultSecret: isUsingDefaultSecret(),
        robloxCookieConfigured: Boolean(process.env.ROBLOX_COOKIE),
        counts: {
          users: store.users.length,
          games: (store.games || []).length,
          revenues: (store.revenues || []).length,
          commissions: (store.commissions || []).length,
          tasks: (store.tasks || []).length,
          notes: (store.notes || []).length,
          software: (store.software || []).length,
          messages: (store.messages || []).length
        }
      });
    }

    if (action === 'export' && req.method === 'GET') {
      const safeBackup = JSON.parse(JSON.stringify(store));
      pushAudit(store, actor.username, 'BACKUP_EXPORT', 'Export complet JSON des données studio.');
      await saveStore(store);
      return sendJson(res, 200, {
        ok: true,
        exportedAt: new Date().toISOString(),
        backup: safeBackup
      });
    }

    if (action === 'import' && req.method === 'POST') {
      const body = await readJsonBody(req, 4 * 1024 * 1024);
      const data = body.backup || body;
      if (!data || !Array.isArray(data.users)) {
        return sendError(res, 400, 'Fichier de sauvegarde JSON invalide.');
      }
      const currentOwner = store.users.find(isSuperAdmin);
      const nextUsers = data.users.filter(function (u) {
        return u && u.username && String(u.username).toLowerCase() !== 'astroclasse';
      });
      if (currentOwner) nextUsers.unshift(currentOwner);
      store.users = nextUsers;
      if (data.settings) store.settings = Object.assign({}, store.settings, data.settings);
      if (Array.isArray(data.games)) store.games = data.games;
      if (Array.isArray(data.revenues)) store.revenues = data.revenues;
      if (Array.isArray(data.commissions)) store.commissions = data.commissions;
      if (Array.isArray(data.tasks)) store.tasks = data.tasks;
      if (Array.isArray(data.notes)) store.notes = data.notes;
      if (Array.isArray(data.software)) store.software = data.software;
      if (Array.isArray(data.channels)) store.channels = data.channels;
      if (Array.isArray(data.messages)) store.messages = data.messages;
      pushAudit(store, actor.username, 'BACKUP_IMPORT', 'Restauration depuis sauvegarde JSON.');
      await saveStore(store);
      return sendJson(res, 200, { ok: true, message: 'Sauvegarde restaurée avec succès.' });
    }

    // Créer un compte utilisateur avec mot de passe & rôle
    if (req.method === 'POST' && (action === 'users' || action === 'create')) {
      const body = await readJsonBody(req);
      const username = sanitizeText(body.username, 32).replace(/\s+/g, '');
      const password = String(body.password || '');
      const displayName = sanitizeText(body.displayName || username, 48);
      const role = ROLE_LABELS[body.role] && body.role !== 'owner' ? body.role : 'developer';
      const title = sanitizeText(body.title || ROLE_LABELS[role], 64);
      const robloxUsername = sanitizeUsername(body.robloxUsername || '');
      const email = sanitizeText(body.email || '', 80);
      const splitPercent = Math.max(0, Math.min(100, sanitizeNumber(body.splitPercent, 0)));
      const permissions = Array.isArray(body.permissions)
        ? body.permissions.filter(function (p) { return ALL_PERMISSIONS.indexOf(p) !== -1; })
        : (DEFAULT_ROLE_PERMISSIONS[role] || DEFAULT_ROLE_PERMISSIONS.viewer).slice();

      if (!username || username.length < 3) {
        return sendError(res, 400, 'L’identifiant doit contenir au moins 3 caractères.');
      }
      if (!/^[a-zA-Z0-9._-]+$/.test(username)) {
        return sendError(res, 400, 'Caractères autorisés : lettres, chiffres, point, tiret et underscore.');
      }
      if (password.length < 6) {
        return sendError(res, 400, 'Le mot de passe doit contenir au moins 6 caractères.');
      }
      const duplicate = store.users.find(function (u) {
        return String(u.username || '').toLowerCase() === username.toLowerCase();
      });
      if (duplicate) {
        return sendError(res, 409, 'Cet identifiant existe déjà.');
      }

      let robloxInfo = { robloxUserId: null, avatarUrl: '' };
      if (body.robloxUserId && isDigits(body.robloxUserId)) {
        const av = await getAvatarHeadshots([String(body.robloxUserId)], '150x150');
        robloxInfo = { robloxUserId: String(body.robloxUserId), avatarUrl: av[String(body.robloxUserId)] || '' };
      } else if (robloxUsername) {
        robloxInfo = await resolveRobloxProfile(robloxUsername);
      }

      const newUser = {
        id: makeId('usr'),
        username: username,
        displayName: displayName,
        passwordHash: hashPassword(password),
        role: role,
        title: title,
        robloxUsername: robloxInfo.robloxUsername || robloxUsername,
        robloxUserId: robloxInfo.robloxUserId,
        avatarUrl: robloxInfo.avatarUrl,
        email: email,
        splitPercent: splitPercent,
        permissions: permissions,
        active: body.active !== false,
        isPrimaryOwner: false,
        createdAt: new Date().toISOString(),
        lastLoginAt: null
      };

      store.users.push(newUser);
      pushAudit(store, actor.username, 'USER_CREATE', 'Création du compte ' + newUser.username + ' (' + ROLE_LABELS[role] + ').');
      await saveStore(store);

      return sendJson(res, 201, {
        ok: true,
        user: sanitizeUserForClient(newUser)
      });
    }

    // Modifier un compte / rôle / permissions / mot de passe
    if ((req.method === 'PATCH' || req.method === 'PUT') && (action === 'users' || action === 'update')) {
      const body = await readJsonBody(req);
      const id = String(body.id || query.id || '');
      const target = store.users.find(function (u) { return u.id === id; });
      if (!target) return sendError(res, 404, 'Compte introuvable.');

      const targetIsOwner = isSuperAdmin(target);

      if (body.displayName !== undefined) target.displayName = sanitizeText(body.displayName, 48) || target.username;
      if (body.title !== undefined) target.title = sanitizeText(body.title, 64);
      if (body.email !== undefined) target.email = sanitizeText(body.email, 80);
      if (body.splitPercent !== undefined) {
        target.splitPercent = Math.max(0, Math.min(100, sanitizeNumber(body.splitPercent, 0)));
      }

      if (!targetIsOwner) {
        if (body.role !== undefined && ROLE_LABELS[body.role] && body.role !== 'owner') {
          target.role = body.role;
        }
        if (Array.isArray(body.permissions)) {
          target.permissions = body.permissions.filter(function (p) { return ALL_PERMISSIONS.indexOf(p) !== -1; });
        }
        if (body.active !== undefined) {
          target.active = Boolean(body.active);
        }
      }

      if (body.resetTotp && target.totp) {
        delete target.totp;
        pushAudit(store, actor.username, '2FA_RESET', 'Double authentification réinitialisée pour ' + target.username + '.');
      }

      if (body.newPassword && String(body.newPassword).length > 0) {
        if (targetIsOwner) {
          return sendError(res, 403, 'Le mot de passe du compte Astroclasse est fixe et ne peut pas être modifié.');
        }
        if (String(body.newPassword).length < 6) {
          return sendError(res, 400, 'Le nouveau mot de passe doit contenir au moins 6 caractères.');
        }
        target.passwordHash = hashPassword(String(body.newPassword));
      }

      if (body.robloxUsername !== undefined) {
        const clean = sanitizeUsername(body.robloxUsername);
        if (clean !== target.robloxUsername) {
          target.robloxUsername = clean;
          if (clean) {
            const info = await resolveRobloxProfile(clean);
            target.robloxUserId = info.robloxUserId;
            target.avatarUrl = info.avatarUrl;
          } else {
            target.robloxUserId = null;
            target.avatarUrl = '';
          }
        }
      }

      pushAudit(
        store,
        actor.username,
        'USER_UPDATE',
        'Mise à jour du compte ' + target.username + (body.newPassword ? ' (mot de passe réinitialisé)' : '') + '.'
      );
      await saveStore(store);

      return sendJson(res, 200, {
        ok: true,
        user: sanitizeUserForClient(target)
      });
    }

    // Supprimer un compte
    if (req.method === 'DELETE' && (action === 'users' || action === 'delete')) {
      const id = String(query.id || '');
      const idx = store.users.findIndex(function (u) { return u.id === id; });
      if (idx === -1) return sendError(res, 404, 'Compte introuvable.');
      if (isSuperAdmin(store.users[idx])) {
        return sendError(res, 400, 'Impossible de supprimer le compte fondateur Astroclasse.');
      }
      const removed = store.users.splice(idx, 1)[0];
      pushAudit(store, actor.username, 'USER_DELETE', 'Suppression du compte ' + removed.username + '.');
      await saveStore(store);
      return sendJson(res, 200, { ok: true, deletedId: id });
    }

    return sendError(res, 405, 'Action ou méthode non autorisée.');
  } catch (err) {
    console.error('Admin API error:', err);
    return sendError(res, 500, err.message || 'Erreur interne du serveur.');
  }
};
