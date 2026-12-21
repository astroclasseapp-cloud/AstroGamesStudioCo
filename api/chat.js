'use strict';

const { sendJson, sendError, readJsonBody, getQuery, makeId, sanitizeText } = require('./_lib/http');
const { isSuperAdmin, hasPermission, ROLE_LABELS } = require('./_lib/auth');
const { loadStore, saveStore, pushAudit, getAuthenticatedUser } = require('./_lib/store');

module.exports = async function handler(req, res) {
  const query = getQuery(req);
  const action = String(query.action || 'messages').toLowerCase();

  try {
    const store = await loadStore();
    const user = await getAuthenticatedUser(req, store);
    if (!user) return sendError(res, 401, 'Authentification requise.');
    if (!hasPermission(user, 'chat')) return sendError(res, 403, 'Permission chat manquante.');

    if (!Array.isArray(store.channels)) store.channels = [];
    if (!Array.isArray(store.messages)) store.messages = [];

    if (action === 'channels' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, channels: store.channels });
    }

    if (action === 'channels' && req.method === 'POST') {
      if (!isSuperAdmin(user)) {
        return sendError(res, 403, 'Seul Astroclasse peut créer de nouveaux salons.');
      }
      const body = await readJsonBody(req);
      const rawName = sanitizeText(body.name, 30).toLowerCase().replace(/[^a-z0-9àâäéèêëîïôöùûüç_-]/g, '-');
      const id = rawName.replace(/-+/g, '-').replace(/^-|-$/g, '') || makeId('ch');
      if (store.channels.some(function (c) { return c.id === id; })) {
        return sendError(res, 409, 'Ce salon existe déjà.');
      }
      const ch = {
        id: id,
        name: rawName || id,
        description: sanitizeText(body.description, 120)
      };
      store.channels.push(ch);
      pushAudit(store, user.username, 'CHANNEL_CREATE', 'Nouveau salon #' + ch.name);
      await saveStore(store);
      return sendJson(res, 201, { ok: true, channel: ch });
    }

    if (action === 'messages' && req.method === 'GET') {
      const channelId = String(query.channelId || '');
      const list = channelId
        ? store.messages.filter(function (m) { return m.channelId === channelId; })
        : store.messages;
      return sendJson(res, 200, {
        ok: true,
        channels: store.channels,
        messages: list.slice(-200)
      });
    }

    if (action === 'messages' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const channelId = sanitizeText(body.channelId || 'general', 40);
      const content = sanitizeText(body.content, 2000);
      if (!content) return sendError(res, 400, 'Le message est vide.');

      const msg = {
        id: makeId('msg'),
        channelId: channelId,
        authorId: user.id,
        authorName: user.displayName || user.username,
        authorRole: isSuperAdmin(user) ? ROLE_LABELS.owner : (ROLE_LABELS[user.role] || user.role),
        authorAvatar: user.avatarUrl || '',
        content: content,
        replyTo: body.replyTo && body.replyTo.id ? {
          id: sanitizeText(body.replyTo.id, 60),
          authorName: sanitizeText(body.replyTo.authorName, 50),
          snippet: sanitizeText(body.replyTo.snippet, 100)
        } : null,
        pinned: false,
        reactions: {},
        createdAt: new Date().toISOString()
      };
      store.messages.push(msg);
      if (store.messages.length > 600) {
        store.messages = store.messages.slice(-600);
      }
      await saveStore(store);
      return sendJson(res, 201, { ok: true, message: msg });
    }

    if (action === 'react' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const msg = store.messages.find(function (m) { return m.id === body.messageId; });
      if (!msg) return sendError(res, 404, 'Message introuvable.');
      const emoji = sanitizeText(body.emoji, 10);
      if (!emoji) return sendError(res, 400, 'Emoji invalide.');
      if (!msg.reactions || typeof msg.reactions !== 'object') msg.reactions = {};
      if (!Array.isArray(msg.reactions[emoji])) msg.reactions[emoji] = [];
      const me = user.displayName || user.username;
      const idx = msg.reactions[emoji].indexOf(me);
      if (idx === -1) {
        msg.reactions[emoji].push(me);
      } else {
        msg.reactions[emoji].splice(idx, 1);
        if (msg.reactions[emoji].length === 0) delete msg.reactions[emoji];
      }
      await saveStore(store);
      return sendJson(res, 200, { ok: true, message: msg });
    }

    if (action === 'pin' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const msg = store.messages.find(function (m) { return m.id === body.messageId; });
      if (!msg) return sendError(res, 404, 'Message introuvable.');
      msg.pinned = !msg.pinned;
      await saveStore(store);
      return sendJson(res, 200, { ok: true, message: msg });
    }

    if (action === 'messages' && req.method === 'DELETE') {
      const id = String(query.id || '');
      const idx = store.messages.findIndex(function (m) { return m.id === id; });
      if (idx === -1) return sendError(res, 404, 'Message introuvable.');
      const msg = store.messages[idx];
      if (!isSuperAdmin(user) && msg.authorId !== user.id) {
        return sendError(res, 403, 'Vous ne pouvez supprimer que vos propres messages.');
      }
      store.messages.splice(idx, 1);
      await saveStore(store);
      return sendJson(res, 200, { ok: true, deletedId: id });
    }

    return sendError(res, 405, 'Action ou méthode non autorisée.');
  } catch (err) {
    console.error('Chat API error:', err);
    return sendError(res, 500, err.message || 'Erreur interne du serveur.');
  }
};
