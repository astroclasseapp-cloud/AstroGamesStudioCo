'use strict';

// API v2 — console d'administration. UNE seule fonction serverless (le plan Hobby de Vercel est limité à 12)
// qui expose plus de 150 routes. Appel : /api/v2?route=<chemin>  (ou /api/v2/<chemin>, réécrit par vercel.json).
// Niveaux : « team » (tout compte connecté : pipeline, bugs, calendrier…), « admin » (fondateur + rôle admin), « owner » (fondateur).
// Les routes publiques (ping, vitrine, formulaires) sont limitées et ne renvoient que des données non sensibles.

const { sendJson, sendError, readJsonBody, getQuery, getClientIp, getUserAgent, sanitizeText } = require('./_lib/http');
const { isSuperAdmin, createSessionCookie, hasPermission } = require('./_lib/auth');
const { loadStore, saveStore, pushAudit, getSecurity, getAuthenticatedUser, getStorageMode, checkBlob } = require('./_lib/store');
const C = require('./_lib/collections');
const S = require('./_lib/security');
const E = require('./_lib/earnings');
const N = require('./_lib/notify');

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function fail(status, message) { throw new HttpError(status, message); }

function levelOf(user) { return isSuperAdmin(user) ? 'owner' : (user && user.role === 'admin') ? 'admin' : 'team'; }
function isAdminUser(user) { return Boolean(user && user.active !== false && (isSuperAdmin(user) || user.role === 'admin')); }

function raw(contentType, body, filename, extra) { return { __raw: Object.assign({ contentType: contentType, body: body, filename: filename }, extra || {}) }; }

function csvCell(v) {
  const s = Array.isArray(v) ? v.map(function (x) { return x && x.text !== undefined ? (x.done ? '[x] ' : '[ ] ') + x.text : x; }).join(' | ') : (v === null || v === undefined ? '' : v);
  return '"' + String(s).replace(/"/g, '""') + '"';
}
function toCsv(headers, rows) {
  return '\uFEFF' + [headers.map(csvCell).join(';')].concat(rows.map(function (r) { return r.map(csvCell).join(';'); })).join('\n');
}

function ctxSecure(req) { return (req.headers && req.headers['x-forwarded-proto']) === 'https' || process.env.VERCEL === '1'; }
function isOwnerCtx(ctx) { return Boolean(ctx.user) && isSuperAdmin(ctx.user); }
function levelCtx(ctx) { return levelOf(ctx.user); }
function secCtx(ctx) { return { secure: ctxSecure(ctx.req), owner: isOwnerCtx(ctx) }; }
const todayIso = function () { return new Date().toISOString().slice(0, 10); };
function requireOwner(ctx) { if (!isSuperAdmin(ctx.user)) fail(403, 'Action réservée au fondateur.'); }
function arr(store, name) { if (!Array.isArray(store[name])) store[name] = []; return store[name]; }

function stripSecrets(store) {
  const copy = JSON.parse(JSON.stringify(store));
  (copy.users || []).forEach(function (u) { delete u.passwordHash; delete u.pwSyncFp; delete u.totp; });
  if (copy.ownerProfile) delete copy.ownerProfile.discordWebhook;
  delete copy.publicRate;
  return copy;
}

// ------------------------------------------------------------------ routes statiques

const ROUTES = {};
function route(method, path, desc, handler, opts) {
  ROUTES[method + ' ' + path] = Object.assign({ method: method, path: path, desc: desc, handler: handler }, opts || {});
}

// ----- système
route('GET', 'meta', 'Schémas des registres accessibles (champs, statuts, mises en page) et modèles de checklists.', function (ctx) {
  return { level: levelCtx(ctx), collections: C.publicMeta(levelCtx(ctx)), templates: Object.keys(C.CHECKLIST_TEMPLATES).map(function (k) { return { id: k, title: C.CHECKLIST_TEMPLATES[k].title, items: C.CHECKLIST_TEMPLATES[k].items.length }; }) };
}, { team: true });
route('GET', 'system/ping', 'Test de disponibilité (public).', function () { return { pong: true, time: new Date().toISOString() }; }, { public: true });
route('GET', 'system/time', 'Heure du serveur (UTC et timestamp).', function () { const d = new Date(); return { iso: d.toISOString(), timestamp: d.getTime(), date: d.toISOString().slice(0, 10) }; });
route('GET', 'system/health', 'Santé du stockage, uptime, mémoire et volumes de données.', async function (ctx) {
  let blob = null;
  try { blob = await checkBlob(); } catch (err) { blob = { ok: false, error: err.message }; }
  const cfg = S.configAudit();
  return { storageMode: getStorageMode(), blob: blob, runtime: cfg.runtime, deployment: cfg.deployment, counts: S.collectionCounts(ctx.store, isOwnerCtx(ctx)), users: arr(ctx.store, 'users').length, auditEntries: arr(ctx.store, 'auditLogs').length };
});
route('GET', 'system/info', 'Environnement : runtime, déploiement, variables présentes (jamais leurs valeurs), dépendances.', function () { return S.configAudit(); });
route('GET', 'system/endpoints', 'Catalogue des routes de l’API v2 accessibles à votre niveau.', function (ctx) { return { endpoints: catalogue(levelCtx(ctx)) }; }, { team: true });
route('GET', 'admin/whoami', 'Votre session : identifiant, rôle, adresse IP et navigateur vus par le serveur.', function (ctx) {
  return { username: ctx.user.username, role: isSuperAdmin(ctx.user) ? 'owner' : ctx.user.role, ip: ctx.ip, userAgent: getUserAgent(ctx.req), https: ctxSecure(ctx.req) };
});

// ----- tableau de bord / pilotage
route('GET', 'admin/overview', 'Indicateurs du tableau de bord admin : sécurité, incidents, risques, contrats, tâches, échéances.', function (ctx) { return { overview: S.adminOverview(ctx.store, secCtx(ctx)) }; });
route('GET', 'admin/notifications', 'Alertes : contrôles critiques, échéances en retard ou proches.', function (ctx) { return S.notifications(ctx.store, secCtx(ctx)); });
route('GET', 'admin/deadlines', 'Échéances (tâches, contrats, revues…). Paramètres : from, to (AAAA-MM-JJ), includeOverdue=0.', function (ctx) {
  return { deadlines: S.deadlines(ctx.store, { from: ctx.query.from, to: ctx.query.to, includeOverdue: ctx.query.includeOverdue !== '0', owner: isOwnerCtx(ctx) }) };
});
route('GET', 'admin/search', 'Recherche globale dans tous les registres et comptes. Paramètre : q (2 caractères min.).', function (ctx) { return { results: S.search(ctx.store, ctx.query.q, isOwnerCtx(ctx)) }; });
route('GET', 'admin/counts', 'Nombre d’éléments dans chaque registre.', function (ctx) { return { counts: S.collectionCounts(ctx.store, isOwnerCtx(ctx)) }; });
route('GET', 'admin/stats', 'Répartition par statut de chaque registre.', function (ctx) {
  const out = {};
  C.visibleNames(isOwnerCtx(ctx)).forEach(function (n) {
    const def = C.COLLECTIONS[n];
    const rows = arr(ctx.store, n);
    const by = {};
    if (def.statusField) rows.forEach(function (r) { by[r[def.statusField]] = (by[r[def.statusField]] || 0) + 1; });
    out[n] = { total: rows.length, byStatus: by };
  });
  return { stats: out };
});
route('GET', 'admin/export', 'Sauvegarde complète du portail en JSON (sans mots de passe). Réservé au fondateur.', function (ctx) {
  requireOwner(ctx);
  const backup = { exportedAt: new Date().toISOString(), exportedBy: ctx.user.username, version: 2, data: stripSecrets(ctx.store) };
  pushAudit(ctx.store, ctx.user.username, 'BACKUP_EXPORT', 'Sauvegarde complète exportée.', ctx.meta);
  ctx.dirty = true;
  return raw('application/json; charset=utf-8', JSON.stringify(backup, null, 2), 'astrogames-sauvegarde-' + new Date().toISOString().slice(0, 10) + '.json');
});

// ----- mes commissions (revenus de développeur freelance — fondateur uniquement)
route('GET', 'adm_commissions/summary', 'Synthèse des commissions par monnaie : pipeline, à encaisser, encaissé, 12 derniers mois, meilleurs clients. Fondateur uniquement.', function (ctx) {
  requireOwner(ctx);
  const goals = (ctx.store.ownerProfile && ctx.store.ownerProfile.goals) || {};
  return { summary: E.summary(ctx.store), goals: { ROBUX: Number(goals.ROBUX) || 0, EUR: Number(goals.EUR) || 0, USD: Number(goals.USD) || 0 } };
}, { ownerOnly: true });

// ----- cybersécurité
route('GET', 'security/overview', 'Score de sécurité (0-100) et liste des contrôles avec recommandations.', function (ctx) { return { security: S.securityOverview(ctx.store, secCtx(ctx)) }; });
route('GET', 'security/logins', 'Surveillance des connexions : 24 h, 7 jours, courbes, sources d’échecs, force brute.', function (ctx) { return { logins: S.loginStats(ctx.store) }; });
route('GET', 'security/accounts', 'Comptes du portail avec indicateurs de risque (dormants, privilégiés, désactivés).', function (ctx) { return { accounts: S.accountsReport(ctx.store) }; });
route('POST', 'security/accounts/disable', 'Désactive un compte (body : id). Fondateur uniquement.', function (ctx) { return setActive(ctx, false); });
route('POST', 'security/accounts/enable', 'Réactive un compte (body : id). Fondateur uniquement.', function (ctx) { return setActive(ctx, true); });
route('POST', 'security/revoke-sessions', 'Déconnecte tout le monde (body : keepMe, défaut true). Fondateur uniquement.', function (ctx, res) {
  requireOwner(ctx);
  const sec = getSecurity(ctx.store);
  sec.sessionEpoch = Date.now();
  pushAudit(ctx.store, ctx.user.username, 'SESSIONS_REVOKED', 'Toutes les sessions ont été révoquées.', ctx.meta);
  ctx.dirty = true;
  if (ctx.body.keepMe !== false) createSessionCookie(ctx.req, res, ctx.user);
  return { message: 'Sessions révoquées.', revokedAt: new Date(sec.sessionEpoch).toISOString() };
});
route('GET', 'security/blocklist', 'Adresses IP bloquées à la connexion.', function (ctx) { return { blocked: getSecurity(ctx.store).blockedIps, yourIp: ctx.ip }; });
route('POST', 'security/blocklist', 'Bloque une adresse IP (body : ip, reason). Fondateur uniquement.', function (ctx) {
  requireOwner(ctx);
  const ip = sanitizeText(ctx.body.ip, 64);
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  const okV4 = v4 && v4.slice(1).every(function (o) { return Number(o) <= 255; });
  const okV6 = ip.indexOf(':') !== -1 && /^[0-9a-fA-F:.]+$/.test(ip);
  if (!okV4 && !okV6) fail(400, 'Adresse IP invalide.');
  if (ip === ctx.ip) fail(400, 'C’est votre adresse actuelle : vous vous enfermeriez dehors.');
  const sec = getSecurity(ctx.store);
  if (sec.blockedIps.some(function (b) { return b.ip === ip; })) fail(409, 'Cette adresse est déjà bloquée.');
  if (sec.blockedIps.length >= 200) fail(400, 'Liste pleine (200 adresses).');
  sec.blockedIps.unshift({ ip: ip, reason: sanitizeText(ctx.body.reason, 200), createdAt: new Date().toISOString(), by: ctx.user.username });
  pushAudit(ctx.store, ctx.user.username, 'IP_BLOCKED', 'Adresse bloquée : ' + ip, ctx.meta);
  ctx.dirty = true;
  return { blocked: sec.blockedIps };
});
route('DELETE', 'security/blocklist', 'Débloque une adresse IP (query : ip). Fondateur uniquement.', function (ctx) {
  requireOwner(ctx);
  const ip = sanitizeText(ctx.query.ip || ctx.body.ip, 64);
  const sec = getSecurity(ctx.store);
  const before = sec.blockedIps.length;
  sec.blockedIps = sec.blockedIps.filter(function (b) { return b.ip !== ip; });
  if (sec.blockedIps.length === before) fail(404, 'Adresse introuvable dans la liste.');
  pushAudit(ctx.store, ctx.user.username, 'IP_UNBLOCKED', 'Adresse débloquée : ' + ip, ctx.meta);
  ctx.dirty = true;
  return { blocked: sec.blockedIps };
});
route('GET', 'security/config', 'Audit de configuration (variables présentes, stockage, déploiement).', function () { return { config: S.configAudit() }; });
route('GET', 'security/audit', 'Journal d’audit filtrable. Paramètres : q, action, actor, from, to, limit (≤500), offset.', function (ctx) {
  const rows = filterAudit(ctx);
  const limit = Math.min(500, Math.max(1, Number(ctx.query.limit) || 100));
  const offset = Math.max(0, Number(ctx.query.offset) || 0);
  const actions = {};
  arr(ctx.store, 'auditLogs').forEach(function (l) { actions[l.action] = (actions[l.action] || 0) + 1; });
  return { total: rows.length, offset: offset, limit: limit, logs: rows.slice(offset, offset + limit), actions: actions };
});
route('GET', 'security/audit/fingerprint', 'Empreinte SHA-256 du journal d’audit actuel.', function (ctx) { return { fingerprint: S.auditFingerprint(ctx.store) }; });
route('GET', 'security/audit/export', 'Export CSV du journal d’audit (mêmes filtres que security/audit).', function (ctx) {
  const rows = filterAudit(ctx);
  return raw('text/csv; charset=utf-8', toCsv(['Date', 'Action', 'Acteur', 'Détails', 'IP', 'Navigateur'], rows.map(function (l) { return [l.createdAt, l.action, l.actor, l.details, l.ip || '', l.ua || '']; })), 'journal-audit-' + new Date().toISOString().slice(0, 10) + '.csv');
});
route('POST', 'security/audit/note', 'Ajoute une note manuelle au journal d’audit (body : text).', function (ctx) {
  const text = sanitizeText(ctx.body.text, 400);
  if (!text) fail(400, 'Le texte est obligatoire.');
  pushAudit(ctx.store, ctx.user.username, 'ADMIN_NOTE', text, ctx.meta);
  ctx.dirty = true;
  return { message: 'Note ajoutée au journal.' };
});
route('GET', 'security/report', 'Rapport de sécurité complet en Markdown (ou JSON avec format=json).', function (ctx) {
  if (ctx.query.format === 'json') return { report: { overview: S.securityOverview(ctx.store, secCtx(ctx)), logins: S.loginStats(ctx.store), accounts: S.accountsReport(ctx.store) } };
  return raw('text/markdown; charset=utf-8', S.securityReportMarkdown(ctx.store, secCtx(ctx)), 'rapport-securite-' + new Date().toISOString().slice(0, 10) + '.md');
});

function setActive(ctx, active) {
  requireOwner(ctx);
  const target = arr(ctx.store, 'users').find(function (u) { return u.id === ctx.body.id; });
  if (!target) fail(404, 'Compte introuvable.');
  if (isSuperAdmin(target)) fail(400, 'Le compte du fondateur ne peut pas être désactivé.');
  if (target.id === ctx.user.id) fail(400, 'Vous ne pouvez pas modifier votre propre compte ici.');
  target.active = active;
  pushAudit(ctx.store, ctx.user.username, active ? 'ACCOUNT_ENABLED' : 'ACCOUNT_DISABLED', (active ? 'Compte réactivé : ' : 'Compte désactivé : ') + target.username, ctx.meta);
  ctx.dirty = true;
  return { accounts: S.accountsReport(ctx.store) };
}

function filterAudit(ctx) {
  const q = String(ctx.query.q || '').toLowerCase();
  const action = String(ctx.query.action || '');
  const actor = String(ctx.query.actor || '').toLowerCase();
  const from = ctx.query.from ? Date.parse(ctx.query.from) : 0;
  const to = ctx.query.to ? Date.parse(ctx.query.to) + 86400000 : Infinity;
  return arr(ctx.store, 'auditLogs').filter(function (l) {
    const t = Date.parse(l.createdAt);
    if (t < from || t >= to) return false;
    if (action && l.action !== action) return false;
    if (actor && String(l.actor).toLowerCase().indexOf(actor) === -1) return false;
    if (q && (l.details + ' ' + l.actor + ' ' + l.action + ' ' + (l.ip || '')).toLowerCase().indexOf(q) === -1) return false;
    return true;
  });
}

// ------------------------------------------------------------------ registres (CRUD générique)

function titleOf(def, it) { return it[def.titleField] || '(sans titre)'; }
// Les registres réservés au fondateur n'écrivent jamais leur contenu dans le journal d'audit (visible des autres admins).
function auditSubject(def, it) { return def.ownerOnly ? '.' : ' : ' + titleOf(def, it); }

function listItems(ctx, name) {
  const def = C.COLLECTIONS[name];
  let rows = arr(ctx.store, name).map(function (it) { return C.withVirtuals(def, it); });
  const q = String(ctx.query.q || '').toLowerCase();
  if (q) rows = rows.filter(function (it) { return def.search.some(function (k) { const v = it[k]; return (Array.isArray(v) ? v.join(' ') : String(v || '')).toLowerCase().indexOf(q) !== -1; }); });
  if (ctx.query.status && def.statusField) rows = rows.filter(function (it) { return it[def.statusField] === ctx.query.status; });
  if (ctx.query.overdue === '1' && def.overdue) rows = rows.filter(def.overdue);
  const sort = ctx.query.sort || (rows.some(function (r) { return 'pinned' in r; }) ? 'pinned' : 'createdAt');
  const dir = ctx.query.order === 'asc' ? 1 : -1;
  rows.sort(function (a, b) {
    if (sort === 'pinned' && Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    const key = sort === 'pinned' ? 'createdAt' : sort;
    const x = a[key]; const y = b[key];
    if (x === y) return 0;
    return (x > y ? 1 : -1) * dir;
  });
  return rows;
}

function collectionRoute(ctx, name, rest) {
  const def = C.COLLECTIONS[name];
  const m = ctx.method;
  const head = rest[0];
  const store = ctx.store;

  if (m === 'GET' && !head) {
    const rows = listItems(ctx, name);
    const limit = Math.min(500, Math.max(1, Number(ctx.query.limit) || 200));
    const offset = Math.max(0, Number(ctx.query.offset) || 0);
    return { total: rows.length, offset: offset, limit: limit, items: rows.slice(offset, offset + limit) };
  }
  if (m === 'GET' && head === 'stats') {
    const rows = arr(store, name);
    const by = {};
    if (def.statusField) rows.forEach(function (r) { by[r[def.statusField]] = (by[r[def.statusField]] || 0) + 1; });
    const month = Date.now() - 30 * 86400000;
    return { stats: { total: rows.length, byStatus: by, createdLast30d: rows.filter(function (r) { return Date.parse(r.createdAt) >= month; }).length, overdue: def.overdue ? rows.filter(def.overdue).length : 0 } };
  }
  if (m === 'GET' && head === 'export') {
    const rows = listItems(ctx, name);
    const fields = def.fields;
    if (ctx.query.format === 'json') return raw('application/json; charset=utf-8', JSON.stringify(rows, null, 2), name + '.json');
    return raw('text/csv; charset=utf-8', toCsv(['Créé le'].concat(fields.map(function (f) { return f.label; })), rows.map(function (r) { return [r.createdAt].concat(fields.map(function (f) { return r[f.key]; })); })), name + '-' + new Date().toISOString().slice(0, 10) + '.csv');
  }
  if (name === 'adm_checklists' && m === 'GET' && head === 'templates') {
    return { templates: Object.keys(C.CHECKLIST_TEMPLATES).map(function (k) { return Object.assign({ id: k }, C.CHECKLIST_TEMPLATES[k]); }) };
  }
  if (name === 'adm_checklists' && m === 'POST' && head === 'from-template') {
    const tpl = C.CHECKLIST_TEMPLATES[ctx.body.template];
    if (!tpl) fail(400, 'Modèle inconnu.');
    const item = C.newItem(def, { title: tpl.title, category: tpl.category, dueDate: '', items: tpl.items.map(function (t) { return { text: t, done: false }; }) }, ctx.user.username);
    arr(store, name).unshift(item);
    pushAudit(store, ctx.user.username, 'ADM_CREATE', 'Checklist créée depuis un modèle : ' + tpl.title, ctx.meta);
    ctx.dirty = true;
    return { item: C.withVirtuals(def, item) };
  }
  if (m === 'POST' && head === 'bulk') {
    const ids = Array.isArray(ctx.body.ids) ? ctx.body.ids.slice(0, 200) : [];
    if (!ids.length) fail(400, 'Aucun élément sélectionné.');
    const rows = arr(store, name);
    if (ctx.body.action === 'delete') {
      const before = rows.length;
      store[name] = rows.filter(function (r) { return ids.indexOf(r.id) === -1; });
      pushAudit(store, ctx.user.username, 'ADM_BULK_DELETE', (before - store[name].length) + ' élément(s) supprimé(s) dans « ' + def.label + ' ».', ctx.meta);
      ctx.dirty = true;
      return { affected: before - store[name].length };
    }
    if (ctx.body.action === 'update') {
      const v = C.validate(def, ctx.body.patch || {}, 'update');
      if (v.error) fail(400, v.error);
      let n = 0;
      rows.forEach(function (r) { if (ids.indexOf(r.id) !== -1) { Object.assign(r, v.values, { updatedAt: new Date().toISOString() }); n++; } });
      pushAudit(store, ctx.user.username, 'ADM_BULK_UPDATE', n + ' élément(s) modifié(s) dans « ' + def.label + ' ».', ctx.meta);
      ctx.dirty = true;
      return { affected: n };
    }
    fail(400, 'Action groupée inconnue (delete ou update).');
  }
  if (m === 'GET' && head) {
    const it = arr(store, name).find(function (r) { return r.id === head; });
    if (!it) fail(404, 'Élément introuvable.');
    return { item: C.withVirtuals(def, it) };
  }
  if (m === 'POST' && !head) {
    const v = C.validate(def, ctx.body, 'create');
    if (v.error) fail(400, v.error);
    if (arr(store, name).length >= 2000) fail(400, 'Limite de 2000 éléments atteinte pour ce registre.');
    if (def.beforeSave) { const bad = def.beforeSave(store, v.values, null); if (bad) fail(400, bad); }
    const item = C.newItem(def, v.values, ctx.user.username);
    arr(store, name).unshift(item);
    pushAudit(store, ctx.user.username, 'ADM_CREATE', def.singular + ' créé(e)' + auditSubject(def, item), ctx.meta);
    ctx.dirty = true;
    if (name === 'adm_incidents' && (item.severity === 'critical' || item.severity === 'high')) ctx.after.push(function () { return N.alert(store, 'incidents', '🚨 Incident ' + (item.severity === 'critical' ? 'critique' : 'important') + ' : ' + item.title); });
    return { item: C.withVirtuals(def, item) };
  }
  if ((m === 'PATCH' || m === 'PUT') && (head || ctx.body.id)) {
    const id = head || ctx.body.id;
    const it = arr(store, name).find(function (r) { return r.id === id; });
    if (!it) fail(404, 'Élément introuvable.');
    const v = C.validate(def, ctx.body, 'update');
    if (v.error) fail(400, v.error);
    if (def.beforeSave) { const bad = def.beforeSave(store, v.values, it); if (bad) fail(400, bad); }
    Object.assign(it, v.values, { updatedAt: new Date().toISOString() });
    pushAudit(store, ctx.user.username, 'ADM_UPDATE', def.singular + ' modifié(e)' + auditSubject(def, it), ctx.meta);
    ctx.dirty = true;
    return { item: C.withVirtuals(def, it) };
  }
  if (m === 'DELETE' && (head || ctx.query.id)) {
    const id = head || ctx.query.id;
    const rows = arr(store, name);
    const idx = rows.findIndex(function (r) { return r.id === id; });
    if (idx === -1) fail(404, 'Élément introuvable.');
    const removed = rows.splice(idx, 1)[0];
    pushAudit(store, ctx.user.username, 'ADM_DELETE', def.singular + ' supprimé(e)' + auditSubject(def, removed), ctx.meta);
    ctx.dirty = true;
    return { deleted: id };
  }
  fail(405, 'Méthode ou chemin non pris en charge pour ce registre.');
}

// ------------------------------------------------------------------ catalogue

function catalogue(level) {
  const out = [];
  Object.keys(ROUTES).forEach(function (k) {
    const r = ROUTES[k];
    if (r.ownerOnly && level !== 'owner') return;
    if (!r.team && !r.public && level === 'team') return;
    out.push({ method: r.method, path: r.path, group: r.path.split('/')[0], desc: r.desc, public: Boolean(r.public) });
  });
  C.visibleNames(level).forEach(function (n) {
    const l = C.COLLECTIONS[n].label;
    [['GET', n, 'Liste de « ' + l + ' » (q, status, sort, order, limit, offset, overdue).'],
      ['GET', n + '/stats', 'Statistiques de « ' + l + ' ».'],
      ['GET', n + '/export', 'Export CSV (ou format=json) de « ' + l + ' ».'],
      ['GET', n + '/:id', 'Un élément de « ' + l + ' ».'],
      ['POST', n, 'Crée un élément dans « ' + l + ' ».'],
      ['PATCH', n + '/:id', 'Modifie un élément de « ' + l + ' ».'],
      ['DELETE', n + '/:id', 'Supprime un élément de « ' + l + ' ».'],
      ['POST', n + '/bulk', 'Action groupée (body : action = delete|update, ids, patch).']
    ].forEach(function (e) { out.push({ method: e[0], path: e[1], group: n, desc: e[2], public: false }); });
  });
  if (level === 'team') return out;
  out.push({ method: 'GET', path: 'adm_checklists/templates', group: 'adm_checklists', desc: 'Modèles de checklists disponibles.', public: false });
  out.push({ method: 'POST', path: 'adm_checklists/from-template', group: 'adm_checklists', desc: 'Crée une checklist depuis un modèle (body : template).', public: false });
  return out;
}

// ------------------------------------------------------------------ point d'entrée

function respond(res, result) {
  if (result && result.__raw) {
    const r = result.__raw;
    res.statusCode = 200;
    res.setHeader('Content-Type', r.contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', r.cacheControl || 'no-store, max-age=0');
    if (r.filename) res.setHeader('Content-Disposition', (r.inline ? 'inline' : 'attachment') + '; filename="' + r.filename + '"');
    return res.end(r.body);
  }
  return sendJson(res, 200, Object.assign({ ok: true }, result || {}));
}

// Actions secondaires exécutées après l'enregistrement (alertes Discord…) : jamais bloquantes pour la requête.
async function runAfter(ctx) {
  if (!ctx.after || !ctx.after.length) return;
  await Promise.all(ctx.after.map(function (fn) { return Promise.resolve().then(fn).catch(function (err) { console.error('after-hook:', err && err.message); }); }));
}

module.exports = async function handler(req, res) {
  try {
    const query = getQuery(req);
    const path = String(query.route || '').replace(/^\/+|\/+$/g, '');
    const segs = path ? path.split('/') : [];
    const method = req.method === 'HEAD' ? 'GET' : String(req.method || 'GET').toUpperCase();
    if (!path) return sendError(res, 400, 'Paramètre « route » manquant. Exemple : /api/v2?route=system/endpoints');

    const store = await loadStore();
    const found = ROUTES[method + ' ' + path];
    const ip = getClientIp(req);
    const baseCtx = { req: req, store: store, query: query, method: method, ip: ip, meta: { ip: ip, ua: getUserAgent(req) }, dirty: false, after: [], body: {} };

    if (found && found.public) {
      if (method !== 'GET') {
        try { baseCtx.body = await readJsonBody(req, 300 * 1024); } catch (err) { return sendError(res, 400, err.message); }
      }
      const out = await found.handler(baseCtx, res);
      if (baseCtx.dirty) await saveStore(store);
      await runAfter(baseCtx);
      return respond(res, out);
    }

    const user = await getAuthenticatedUser(req, store);
    if (!user) return sendError(res, 401, 'Authentification requise.');
    const level = levelOf(user);

    // Comptes « équipe » : uniquement les routes marquées team et les registres d'accès équipe.
    const def = C.COLLECTIONS[segs[0]];
    if (level === 'team') {
      const okRoute = found && found.team;
      const okColl = !found && def && C.canAccess(def, 'team');
      if (!okRoute && !okColl) return sendError(res, 403, 'Accès réservé aux administrateurs.');
      if (found && found.perm && !hasPermission(user, found.perm)) return sendError(res, 403, 'Permission manquante pour cette fonction.');
      if (method !== 'GET' && user.role === 'viewer') return sendError(res, 403, 'Compte en lecture seule.');
    } else if (!isAdminUser(user)) {
      return sendError(res, 403, 'Accès réservé aux administrateurs.');
    }

    if (method !== 'GET') {
      try { baseCtx.body = await readJsonBody(req); } catch (err) { return sendError(res, 400, err.message); }
    }
    const ctx = Object.assign(baseCtx, { user: user });

    let result;
    if (found) result = await found.handler(ctx, res);
    else if (def) {
      if (!C.canAccess(def, level)) return sendError(res, 403, def.ownerOnly ? 'Section réservée au fondateur.' : 'Accès réservé aux administrateurs.');
      result = collectionRoute(ctx, segs[0], segs.slice(1));
    }
    else return sendError(res, 404, 'Route inconnue : ' + method + ' ' + path + '. Voir /api/v2?route=system/endpoints');

    if (ctx.dirty) await saveStore(store);
    await runAfter(ctx);
    return respond(res, result);
  } catch (err) {
    if (err instanceof HttpError) return sendError(res, err.status, err.message);
    console.error('API v2 error:', err);
    return sendError(res, 500, err.message || 'Erreur interne du serveur.');
  }
};

// Routes « business » (factures, clients, paies, Discord, sauvegardes, statistiques, vitrine publique…)
require('./_lib/routes-biz')({ route: route, fail: fail, requireOwner: requireOwner, arr: arr, raw: raw, toCsv: toCsv, levelCtx: levelCtx, isOwnerCtx: isOwnerCtx, HttpError: HttpError });
