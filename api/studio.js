'use strict';

const { sendJson, sendError, readJsonBody, getQuery, makeId, sanitizeText, sanitizeNumber } = require('./_lib/http');
const { isSuperAdmin, hasPermission, sanitizeUserForClient } = require('./_lib/auth');
const { loadStore, saveStore, pushAudit, getAuthenticatedUser, getStorageMode } = require('./_lib/store');
const { isDigits, resolveUniverseId } = require('./_lib/roblox');

function normalizeTags(raw) {
  if (Array.isArray(raw)) {
    return raw.map(function (t) { return sanitizeText(t, 24); }).filter(Boolean).slice(0, 8);
  }
  if (typeof raw === 'string') {
    return raw.split(',').map(function (t) { return sanitizeText(t, 24); }).filter(Boolean).slice(0, 8);
  }
  return [];
}

module.exports = async function handler(req, res) {
  const query = getQuery(req);
  const resource = String(query.resource || 'snapshot').toLowerCase();

  try {
    const store = await loadStore();
    const user = await getAuthenticatedUser(req, store);
    if (!user) return sendError(res, 401, 'Authentification requise.');

    // Instantané complet pour un chargement ultra-rapide du dashboard
    if (resource === 'snapshot' && req.method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        storageMode: getStorageMode(),
        settings: store.settings,
        users: (store.users || []).map(sanitizeUserForClient),
        games: store.games || [],
        revenues: hasPermission(user, 'revenues') || isSuperAdmin(user) ? (store.revenues || []) : [],
        commissions: hasPermission(user, 'commissions') || isSuperAdmin(user) ? (store.commissions || []) : [],
        tasks: store.tasks || [],
        notes: store.notes || [],
        software: isSuperAdmin(user) ? (store.software || []) : [],
        channels: store.channels || [],
        auditPreview: isSuperAdmin(user) ? (store.auditLogs || []).slice(0, 12) : []
      });
    }

    // Paramètres du studio
    if (resource === 'settings') {
      if (req.method === 'GET') {
        return sendJson(res, 200, { ok: true, settings: store.settings });
      }
      if (req.method === 'PATCH' || req.method === 'PUT' || req.method === 'POST') {
        if (!isSuperAdmin(user)) {
          return sendError(res, 403, 'Seul Astroclasse peut modifier les paramètres globaux du studio.');
        }
        const body = await readJsonBody(req);
        const s = store.settings || {};
        if (body.studioName !== undefined) s.studioName = sanitizeText(body.studioName, 60) || 'AstroGames Studio';
        if (body.studioTagline !== undefined) s.studioTagline = sanitizeText(body.studioTagline, 80);
        if (body.defaultGroupId !== undefined) {
          const gid = String(body.defaultGroupId || '').trim();
          s.defaultGroupId = isDigits(gid) ? gid : '';
        }
        if (body.currency === 'EUR' || body.currency === 'USD') s.currency = body.currency;
        if (body.devexUsdPerRobux !== undefined) {
          const r = sanitizeNumber(body.devexUsdPerRobux, 0.0035);
          if (r > 0 && r < 1) s.devexUsdPerRobux = r;
        }
        if (body.eurPerUsd !== undefined) {
          const e = sanitizeNumber(body.eurPerUsd, 0.92);
          if (e > 0.1 && e < 10) s.eurPerUsd = e;
        }
        if (body.marketplaceFeeRate !== undefined) {
          const f = sanitizeNumber(body.marketplaceFeeRate, 0.30);
          if (f >= 0 && f <= 0.9) s.marketplaceFeeRate = f;
        }
        if (body.defaultTheme === 'light' || body.defaultTheme === 'dark') s.defaultTheme = body.defaultTheme;
        store.settings = s;
        pushAudit(store, user.username, 'SETTINGS_UPDATE', 'Paramètres du studio mis à jour.');
        await saveStore(store);
        return sendJson(res, 200, { ok: true, settings: store.settings });
      }
    }

    // JEUX ROBLOX
    if (resource === 'games') {
      if (!hasPermission(user, 'games')) return sendError(res, 403, 'Permission jeux manquante.');
      if (!Array.isArray(store.games)) store.games = [];

      if (req.method === 'GET') return sendJson(res, 200, { ok: true, items: store.games });

      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        const title = sanitizeText(body.title, 80);
        let placeId = String(body.placeId || '').trim();
        let universeId = String(body.universeId || '').trim();
        if (placeId && !isDigits(placeId)) return sendError(res, 400, 'Place ID invalide (chiffres uniquement).');
        if (universeId && !isDigits(universeId)) return sendError(res, 400, 'Universe ID invalide (chiffres uniquement).');
        if (!title) return sendError(res, 400, 'Le titre du jeu est requis.');

        if (placeId && !universeId) {
          try {
            const resolved = await resolveUniverseId(placeId);
            universeId = resolved.universeId;
          } catch (_) {}
        }

        const item = {
          id: makeId('game'),
          title: title,
          subtitle: sanitizeText(body.subtitle, 160),
          placeId: placeId,
          universeId: universeId,
          status: sanitizeText(body.status || 'development', 24),
          genre: sanitizeText(body.genre || 'All', 40),
          targetCcu: Math.max(0, sanitizeNumber(body.targetCcu, 100)),
          notes: sanitizeText(body.notes, 1000),
          createdAt: new Date().toISOString(),
          liveCache: null
        };
        store.games.unshift(item);
        pushAudit(store, user.username, 'GAME_ADD', 'Jeu ajouté : ' + item.title);
        await saveStore(store);
        return sendJson(res, 201, { ok: true, item: item });
      }

      if (req.method === 'PATCH' || req.method === 'PUT') {
        const body = await readJsonBody(req);
        const target = store.games.find(function (g) { return g.id === body.id; });
        if (!target) return sendError(res, 404, 'Jeu introuvable.');
        if (body.title !== undefined) target.title = sanitizeText(body.title, 80) || target.title;
        if (body.subtitle !== undefined) target.subtitle = sanitizeText(body.subtitle, 160);
        if (body.placeId !== undefined) {
          const p = String(body.placeId || '').trim();
          if (p && !isDigits(p)) return sendError(res, 400, 'Place ID invalide.');
          target.placeId = p;
        }
        if (body.universeId !== undefined) {
          const u = String(body.universeId || '').trim();
          if (u && !isDigits(u)) return sendError(res, 400, 'Universe ID invalide.');
          target.universeId = u;
        }
        if (target.placeId && !target.universeId) {
          try {
            const resolved = await resolveUniverseId(target.placeId);
            target.universeId = resolved.universeId;
          } catch (_) {}
        }
        if (body.status !== undefined) target.status = sanitizeText(body.status, 24);
        if (body.genre !== undefined) target.genre = sanitizeText(body.genre, 40);
        if (body.targetCcu !== undefined) target.targetCcu = Math.max(0, sanitizeNumber(body.targetCcu, 0));
        if (body.notes !== undefined) target.notes = sanitizeText(body.notes, 1000);
        await saveStore(store);
        return sendJson(res, 200, { ok: true, item: target });
      }

      if (req.method === 'DELETE') {
        const idx = store.games.findIndex(function (g) { return g.id === query.id; });
        if (idx === -1) return sendError(res, 404, 'Jeu introuvable.');
        const removed = store.games.splice(idx, 1)[0];
        pushAudit(store, user.username, 'GAME_DELETE', 'Jeu supprimé : ' + removed.title);
        await saveStore(store);
        return sendJson(res, 200, { ok: true, deletedId: query.id });
      }
    }

    // COMMISSIONS (recrutements & prestations)
    if (resource === 'commissions') {
      if (!hasPermission(user, 'commissions')) return sendError(res, 403, 'Permission commissions manquante.');
      if (!Array.isArray(store.commissions)) store.commissions = [];

      if (req.method === 'GET') return sendJson(res, 200, { ok: true, items: store.commissions });

      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        const title = sanitizeText(body.title, 100);
        if (!title) return sendError(res, 400, 'Le titre de la commission est requis.');
        const grossRobux = Math.max(0, Math.round(sanitizeNumber(body.grossRobux, 0)));
        const commissionPercent = Math.max(0, Math.min(100, sanitizeNumber(body.commissionPercent, 10)));
        const commissionRobux = body.commissionRobux !== undefined && body.commissionRobux !== ''
          ? Math.max(0, Math.round(sanitizeNumber(body.commissionRobux, 0)))
          : Math.round(grossRobux * (commissionPercent / 100));

        const item = {
          id: makeId('com'),
          title: title,
          category: sanitizeText(body.category || 'recruitment', 30),
          developerName: sanitizeText(body.developerName, 60),
          recruiterName: sanitizeText(body.recruiterName || user.displayName, 60),
          gameTitle: sanitizeText(body.gameTitle, 80),
          grossRobux: grossRobux,
          commissionPercent: commissionPercent,
          commissionRobux: commissionRobux,
          status: ['pending', 'approved', 'paid', 'cancelled'].indexOf(body.status) !== -1 ? body.status : 'pending',
          dueDate: sanitizeText(body.dueDate, 16),
          paidDate: sanitizeText(body.paidDate, 16),
          notes: sanitizeText(body.notes, 1000),
          createdBy: user.displayName || user.username,
          createdAt: new Date().toISOString()
        };
        store.commissions.unshift(item);
        pushAudit(store, user.username, 'COMMISSION_ADD', item.title + ' (' + item.commissionRobux + ' R$)');
        await saveStore(store);
        return sendJson(res, 201, { ok: true, item: item });
      }

      if (req.method === 'PATCH' || req.method === 'PUT') {
        const body = await readJsonBody(req);
        const target = store.commissions.find(function (c) { return c.id === body.id; });
        if (!target) return sendError(res, 404, 'Commission introuvable.');
        if (body.title !== undefined) target.title = sanitizeText(body.title, 100) || target.title;
        if (body.category !== undefined) target.category = sanitizeText(body.category, 30);
        if (body.developerName !== undefined) target.developerName = sanitizeText(body.developerName, 60);
        if (body.recruiterName !== undefined) target.recruiterName = sanitizeText(body.recruiterName, 60);
        if (body.gameTitle !== undefined) target.gameTitle = sanitizeText(body.gameTitle, 80);
        if (body.grossRobux !== undefined) target.grossRobux = Math.max(0, Math.round(sanitizeNumber(body.grossRobux, 0)));
        if (body.commissionPercent !== undefined) target.commissionPercent = Math.max(0, Math.min(100, sanitizeNumber(body.commissionPercent, 0)));
        if (body.commissionRobux !== undefined && body.commissionRobux !== '') {
          target.commissionRobux = Math.max(0, Math.round(sanitizeNumber(body.commissionRobux, 0)));
        } else if (body.grossRobux !== undefined || body.commissionPercent !== undefined) {
          target.commissionRobux = Math.round(target.grossRobux * (target.commissionPercent / 100));
        }
        if (body.status !== undefined && ['pending', 'approved', 'paid', 'cancelled'].indexOf(body.status) !== -1) {
          target.status = body.status;
          if (body.status === 'paid' && !target.paidDate) {
            target.paidDate = new Date().toISOString().slice(0, 10);
          }
        }
        if (body.dueDate !== undefined) target.dueDate = sanitizeText(body.dueDate, 16);
        if (body.paidDate !== undefined) target.paidDate = sanitizeText(body.paidDate, 16);
        if (body.notes !== undefined) target.notes = sanitizeText(body.notes, 1000);
        pushAudit(store, user.username, 'COMMISSION_UPDATE', target.title + ' -> ' + target.status);
        await saveStore(store);
        return sendJson(res, 200, { ok: true, item: target });
      }

      if (req.method === 'DELETE') {
        const idx = store.commissions.findIndex(function (c) { return c.id === query.id; });
        if (idx === -1) return sendError(res, 404, 'Commission introuvable.');
        const removed = store.commissions.splice(idx, 1)[0];
        pushAudit(store, user.username, 'COMMISSION_DELETE', removed.title);
        await saveStore(store);
        return sendJson(res, 200, { ok: true, deletedId: query.id });
      }
    }

    // REVENUS DU STUDIO
    if (resource === 'revenues') {
      if (!hasPermission(user, 'revenues')) return sendError(res, 403, 'Permission revenus manquante.');
      if (!Array.isArray(store.revenues)) store.revenues = [];

      if (req.method === 'GET') return sendJson(res, 200, { ok: true, items: store.revenues });

      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        const grossRobux = Math.max(0, Math.round(sanitizeNumber(body.grossRobux, 0)));
        if (grossRobux <= 0) return sendError(res, 400, 'Le montant en Robux doit être positif.');
        const applyFee = body.marketplaceFee !== false;
        const feeRate = (store.settings && typeof store.settings.marketplaceFeeRate === 'number')
          ? store.settings.marketplaceFeeRate
          : 0.30;
        const netRobux = applyFee ? Math.round(grossRobux * (1 - feeRate)) : grossRobux;

        const item = {
          id: makeId('rev'),
          gameId: sanitizeText(body.gameId, 60),
          gameTitle: sanitizeText(body.gameTitle || 'Studio général', 80),
          source: sanitizeText(body.source || 'gamepasses', 32),
          grossRobux: grossRobux,
          marketplaceFee: applyFee,
          netRobux: netRobux,
          date: sanitizeText(body.date || new Date().toISOString().slice(0, 10), 16),
          notes: sanitizeText(body.notes, 600),
          createdBy: user.displayName || user.username,
          createdAt: new Date().toISOString()
        };
        store.revenues.unshift(item);
        pushAudit(store, user.username, 'REVENUE_ADD', item.gameTitle + ' : +' + item.netRobux + ' R$ net');
        await saveStore(store);
        return sendJson(res, 201, { ok: true, item: item });
      }

      if (req.method === 'PATCH' || req.method === 'PUT') {
        const body = await readJsonBody(req);
        const target = store.revenues.find(function (r) { return r.id === body.id; });
        if (!target) return sendError(res, 404, 'Entrée de revenu introuvable.');
        const feeRate = (store.settings && typeof store.settings.marketplaceFeeRate === 'number')
          ? store.settings.marketplaceFeeRate
          : 0.30;
        if (body.gameId !== undefined) target.gameId = sanitizeText(body.gameId, 60);
        if (body.gameTitle !== undefined) target.gameTitle = sanitizeText(body.gameTitle, 80);
        if (body.source !== undefined) target.source = sanitizeText(body.source, 32);
        if (body.grossRobux !== undefined) target.grossRobux = Math.max(0, Math.round(sanitizeNumber(body.grossRobux, 0)));
        if (body.marketplaceFee !== undefined) target.marketplaceFee = Boolean(body.marketplaceFee);
        target.netRobux = target.marketplaceFee ? Math.round(target.grossRobux * (1 - feeRate)) : target.grossRobux;
        if (body.date !== undefined) target.date = sanitizeText(body.date, 16);
        if (body.notes !== undefined) target.notes = sanitizeText(body.notes, 600);
        await saveStore(store);
        return sendJson(res, 200, { ok: true, item: target });
      }

      if (req.method === 'DELETE') {
        const idx = store.revenues.findIndex(function (r) { return r.id === query.id; });
        if (idx === -1) return sendError(res, 404, 'Entrée introuvable.');
        const removed = store.revenues.splice(idx, 1)[0];
        pushAudit(store, user.username, 'REVENUE_DELETE', removed.gameTitle + ' (' + removed.netRobux + ' R$)');
        await saveStore(store);
        return sendJson(res, 200, { ok: true, deletedId: query.id });
      }
    }

    // TÂCHES
    if (resource === 'tasks') {
      if (!hasPermission(user, 'tasks')) return sendError(res, 403, 'Permission tâches manquante.');
      if (!Array.isArray(store.tasks)) store.tasks = [];

      if (req.method === 'GET') return sendJson(res, 200, { ok: true, items: store.tasks });

      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        const title = sanitizeText(body.title, 120);
        if (!title) return sendError(res, 400, 'Le titre de la tâche est requis.');
        const item = {
          id: makeId('tsk'),
          title: title,
          description: sanitizeText(body.description, 1500),
          assignee: sanitizeText(body.assignee || user.displayName, 60),
          status: ['todo', 'in_progress', 'review', 'done'].indexOf(body.status) !== -1 ? body.status : 'todo',
          priority: ['low', 'normal', 'high', 'urgent'].indexOf(body.priority) !== -1 ? body.priority : 'normal',
          category: sanitizeText(body.category || 'Dev', 32),
          dueDate: sanitizeText(body.dueDate, 16),
          createdBy: user.displayName || user.username,
          createdAt: new Date().toISOString()
        };
        store.tasks.unshift(item);
        pushAudit(store, user.username, 'TASK_ADD', item.title + ' → ' + item.assignee);
        await saveStore(store);
        return sendJson(res, 201, { ok: true, item: item });
      }

      if (req.method === 'PATCH' || req.method === 'PUT') {
        const body = await readJsonBody(req);
        const target = store.tasks.find(function (t) { return t.id === body.id; });
        if (!target) return sendError(res, 404, 'Tâche introuvable.');
        if (body.title !== undefined) target.title = sanitizeText(body.title, 120) || target.title;
        if (body.description !== undefined) target.description = sanitizeText(body.description, 1500);
        if (body.assignee !== undefined) target.assignee = sanitizeText(body.assignee, 60);
        if (body.status !== undefined && ['todo', 'in_progress', 'review', 'done'].indexOf(body.status) !== -1) {
          target.status = body.status;
        }
        if (body.priority !== undefined && ['low', 'normal', 'high', 'urgent'].indexOf(body.priority) !== -1) {
          target.priority = body.priority;
        }
        if (body.category !== undefined) target.category = sanitizeText(body.category, 32);
        if (body.dueDate !== undefined) target.dueDate = sanitizeText(body.dueDate, 16);
        await saveStore(store);
        return sendJson(res, 200, { ok: true, item: target });
      }

      if (req.method === 'DELETE') {
        const idx = store.tasks.findIndex(function (t) { return t.id === query.id; });
        if (idx === -1) return sendError(res, 404, 'Tâche introuvable.');
        store.tasks.splice(idx, 1);
        await saveStore(store);
        return sendJson(res, 200, { ok: true, deletedId: query.id });
      }
    }

    // NOTES (pour des personnes ou l'équipe)
    if (resource === 'notes') {
      if (!hasPermission(user, 'notes')) return sendError(res, 403, 'Permission notes manquante.');
      if (!Array.isArray(store.notes)) store.notes = [];

      if (req.method === 'GET') return sendJson(res, 200, { ok: true, items: store.notes });

      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        const title = sanitizeText(body.title, 120);
        const content = sanitizeText(body.content, 4000);
        if (!title && !content) return sendError(res, 400, 'La note doit avoir un titre ou un contenu.');
        const nowIso = new Date().toISOString();
        const item = {
          id: makeId('note'),
          title: title || 'Note sans titre',
          content: content,
          targetPerson: sanitizeText(body.targetPerson || 'Équipe', 60),
          color: ['terracotta', 'sage', 'amber', 'blue', 'neutral'].indexOf(body.color) !== -1 ? body.color : 'terracotta',
          tags: normalizeTags(body.tags),
          pinned: Boolean(body.pinned),
          author: user.displayName || user.username,
          createdAt: nowIso,
          updatedAt: nowIso
        };
        store.notes.unshift(item);
        await saveStore(store);
        return sendJson(res, 201, { ok: true, item: item });
      }

      if (req.method === 'PATCH' || req.method === 'PUT') {
        const body = await readJsonBody(req);
        const target = store.notes.find(function (n) { return n.id === body.id; });
        if (!target) return sendError(res, 404, 'Note introuvable.');
        if (body.title !== undefined) target.title = sanitizeText(body.title, 120) || 'Note sans titre';
        if (body.content !== undefined) target.content = sanitizeText(body.content, 4000);
        if (body.targetPerson !== undefined) target.targetPerson = sanitizeText(body.targetPerson, 60);
        if (body.color !== undefined && ['terracotta', 'sage', 'amber', 'blue', 'neutral'].indexOf(body.color) !== -1) {
          target.color = body.color;
        }
        if (body.tags !== undefined) target.tags = normalizeTags(body.tags);
        if (body.pinned !== undefined) target.pinned = Boolean(body.pinned);
        target.updatedAt = new Date().toISOString();
        await saveStore(store);
        return sendJson(res, 200, { ok: true, item: target });
      }

      if (req.method === 'DELETE') {
        const idx = store.notes.findIndex(function (n) { return n.id === query.id; });
        if (idx === -1) return sendError(res, 404, 'Note introuvable.');
        store.notes.splice(idx, 1);
        await saveStore(store);
        return sendJson(res, 200, { ok: true, deletedId: query.id });
      }
    }

    // LOGICIELS (STRICTEMENT RÉSERVÉ AU FONDATEUR ASTROCLASSE)
    if (resource === 'software') {
      if (!isSuperAdmin(user)) {
        return sendError(res, 403, 'Accès refusé : la section Logiciels est strictement réservée au fondateur Astroclasse.');
      }
      if (!Array.isArray(store.software)) store.software = [];

      if (req.method === 'GET') {
        return sendJson(res, 200, { ok: true, items: store.software });
      }

      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        const name = sanitizeText(body.name, 100);
        if (!name) return sendError(res, 400, 'Le nom du logiciel est requis.');
        const nowIso = new Date().toISOString();
        const sanitizeUrl = function (u) {
          const s = sanitizeText(u, 400);
          if (!s) return '';
          if (/^https?:\/\//i.test(s)) return s;
          return '';
        };
        const item = {
          id: makeId('sw'),
          name: name,
          description: sanitizeText(body.description, 1500),
          category: sanitizeText(body.category || 'Outil Dev', 40),
          status: ['dev', 'beta', 'published', 'private', 'archived'].indexOf(body.status) !== -1 ? body.status : 'dev',
          version: sanitizeText(body.version || '1.0.0', 24),
          platform: sanitizeText(body.platform, 80),
          access: ['private', 'studio', 'public'].indexOf(body.access) !== -1 ? body.access : 'private',
          price: sanitizeText(body.price || 'Gratuit', 40),
          downloadUrl: sanitizeUrl(body.downloadUrl),
          repoUrl: sanitizeUrl(body.repoUrl),
          docsUrl: sanitizeUrl(body.docsUrl),
          notes: sanitizeText(body.notes, 3000),
          createdBy: user.displayName || user.username,
          createdAt: nowIso,
          updatedAt: nowIso
        };
        store.software.unshift(item);
        pushAudit(store, user.username, 'SOFTWARE_ADD', 'Logiciel ajouté : ' + item.name + ' v' + item.version);
        await saveStore(store);
        return sendJson(res, 201, { ok: true, item: item });
      }

      if (req.method === 'PATCH' || req.method === 'PUT') {
        const body = await readJsonBody(req);
        const target = store.software.find(function (s) { return s.id === body.id; });
        if (!target) return sendError(res, 404, 'Logiciel introuvable.');
        const sanitizeUrl = function (u) {
          const s = sanitizeText(u, 400);
          if (!s) return '';
          if (/^https?:\/\//i.test(s)) return s;
          return '';
        };
        if (body.name !== undefined) target.name = sanitizeText(body.name, 100) || target.name;
        if (body.description !== undefined) target.description = sanitizeText(body.description, 1500);
        if (body.category !== undefined) target.category = sanitizeText(body.category, 40);
        if (body.status !== undefined && ['dev', 'beta', 'published', 'private', 'archived'].indexOf(body.status) !== -1) {
          target.status = body.status;
        }
        if (body.version !== undefined) target.version = sanitizeText(body.version, 24);
        if (body.platform !== undefined) target.platform = sanitizeText(body.platform, 80);
        if (body.access !== undefined && ['private', 'studio', 'public'].indexOf(body.access) !== -1) {
          target.access = body.access;
        }
        if (body.price !== undefined) target.price = sanitizeText(body.price, 40);
        if (body.downloadUrl !== undefined) target.downloadUrl = sanitizeUrl(body.downloadUrl);
        if (body.repoUrl !== undefined) target.repoUrl = sanitizeUrl(body.repoUrl);
        if (body.docsUrl !== undefined) target.docsUrl = sanitizeUrl(body.docsUrl);
        if (body.notes !== undefined) target.notes = sanitizeText(body.notes, 3000);
        target.updatedAt = new Date().toISOString();
        pushAudit(store, user.username, 'SOFTWARE_UPDATE', 'Logiciel modifié : ' + target.name + ' v' + target.version);
        await saveStore(store);
        return sendJson(res, 200, { ok: true, item: target });
      }

      if (req.method === 'DELETE') {
        const idx = store.software.findIndex(function (s) { return s.id === query.id; });
        if (idx === -1) return sendError(res, 404, 'Logiciel introuvable.');
        const removed = store.software.splice(idx, 1)[0];
        pushAudit(store, user.username, 'SOFTWARE_DELETE', 'Logiciel supprimé : ' + removed.name);
        await saveStore(store);
        return sendJson(res, 200, { ok: true, deletedId: query.id });
      }
    }

    return sendError(res, 404, 'Ressource inconnue.');
  } catch (err) {
    console.error('Studio API error:', err);
    return sendError(res, 500, err.message || 'Erreur interne du serveur.');
  }
};
