'use strict';

// Calculs de la console d'administration : sécurité, comptes, connexions, échéances, recherche, rapport.
// Tout est dérivé du contenu du store (aucune requête externe).

const crypto = require('crypto');
const { getBlobConfig, getKvConfig, getStorageMode, getSecurity } = require('./store');
const { isSuperAdmin } = require('./auth');
const { COLLECTIONS, withVirtuals, today, daysBetween, visibleNames } = require('./collections');

const DAY = 86400000;

function list(store, name) { return Array.isArray(store[name]) ? store[name] : []; }
function ts(iso) { const t = Date.parse(iso || ''); return Number.isFinite(t) ? t : 0; }
function count(arr, fn) { let n = 0; arr.forEach(function (x) { if (fn(x)) n++; }); return n; }

// ---------- connexions ----------

const LOGIN_ACTIONS = ['LOGIN', 'LOGIN_FAIL', 'LOGIN_BLOCKED'];

function loginStats(store, now) {
  const t = now || Date.now();
  const logs = list(store, 'auditLogs').filter(function (l) { return LOGIN_ACTIONS.indexOf(l.action) !== -1; });
  const within = function (ms) { return logs.filter(function (l) { return t - ts(l.createdAt) <= ms; }); };

  const last24 = within(DAY);
  const last7 = within(7 * DAY);
  const kinds = function (arr) {
    return {
      ok: count(arr, function (l) { return l.action === 'LOGIN'; }),
      fail: count(arr, function (l) { return l.action === 'LOGIN_FAIL'; }),
      blocked: count(arr, function (l) { return l.action === 'LOGIN_BLOCKED'; })
    };
  };

  const hourly = [];
  for (let i = 23; i >= 0; i--) {
    const start = Math.floor((t - i * 3600000) / 3600000) * 3600000;
    const bucket = logs.filter(function (l) { const x = ts(l.createdAt); return x >= start && x < start + 3600000; });
    const k = kinds(bucket);
    hourly.push({ start: new Date(start).toISOString(), ok: k.ok, fail: k.fail + k.blocked });
  }
  const daily = [];
  for (let d = 13; d >= 0; d--) {
    const day = new Date(t - d * DAY).toISOString().slice(0, 10);
    const bucket = logs.filter(function (l) { return String(l.createdAt).slice(0, 10) === day; });
    const k = kinds(bucket);
    daily.push({ day: day, ok: k.ok, fail: k.fail + k.blocked });
  }

  const tally = function (arr, keyFn) {
    const m = {};
    arr.forEach(function (l) { const k = keyFn(l); if (k) m[k] = (m[k] || 0) + 1; });
    return Object.keys(m).map(function (k) { return { key: k, count: m[k] }; })
      .sort(function (a, b) { return b.count - a.count; }).slice(0, 8);
  };
  const fails7 = last7.filter(function (l) { return l.action === 'LOGIN_FAIL'; });

  return {
    last24h: kinds(last24), last7d: kinds(last7), hourly: hourly, daily: daily,
    topFailedUsernames: tally(fails7, function (l) { return l.actor; }),
    topFailedIps: tally(fails7, function (l) { return l.ip; }),
    bruteForce: detectBruteForce(logs.filter(function (l) { return l.action === 'LOGIN_FAIL'; })),
    recent: logs.slice(0, 60)
  };
}

// ≥5 échecs en 15 minutes pour une même adresse IP ou un même identifiant.
function detectBruteForce(fails) {
  const groups = {};
  fails.forEach(function (l) {
    [['ip', l.ip], ['user', l.actor]].forEach(function (p) {
      if (!p[1]) return;
      const k = p[0] + ':' + p[1];
      (groups[k] = groups[k] || []).push(ts(l.createdAt));
    });
  });
  const hits = [];
  Object.keys(groups).forEach(function (k) {
    const times = groups[k].sort(function (a, b) { return a - b; });
    let j = 0;
    let best = 0;
    for (let i = 0; i < times.length; i++) {
      while (times[i] - times[j] > 15 * 60000) j++;
      best = Math.max(best, i - j + 1);
    }
    if (best >= 5) hits.push({ kind: k.split(':')[0], target: k.slice(k.indexOf(':') + 1), attempts: best, last: new Date(times[times.length - 1]).toISOString() });
  });
  return hits.sort(function (a, b) { return b.attempts - a.attempts; });
}

// ---------- comptes ----------

function accountsReport(store, now) {
  const t = now || Date.now();
  return list(store, 'users').map(function (u) {
    const last = ts(u.lastLoginAt);
    const created = ts(u.createdAt);
    const flags = [];
    if (u.active === false) flags.push('disabled');
    else {
      if (!last && created && t - created > 14 * DAY) flags.push('never_logged_in');
      if (last && t - last > 60 * DAY) flags.push('dormant');
    }
    const superAdmin = isSuperAdmin(u);
    if (superAdmin || u.role === 'admin') flags.push('privileged');
    return {
      id: u.id, username: u.username, displayName: u.displayName || u.username,
      role: superAdmin ? 'owner' : (u.role || 'viewer'), active: u.active !== false, isSuperAdmin: superAdmin,
      lastLoginAt: u.lastLoginAt || null, createdAt: u.createdAt || null,
      permissionsCount: Array.isArray(u.permissions) ? u.permissions.length : null, flags: flags
    };
  });
}

// ---------- score de sécurité ----------

function check(id, title, status, detail, weight, route) {
  return { id: id, title: title, status: status, detail: detail, weight: weight, route: route || null };
}

function securityOverview(store, ctx) {
  const now = (ctx && ctx.now) || Date.now();
  const sec = getSecurity(store);
  const logins = loginStats(store, now);
  const accounts = accountsReport(store, now);
  const secretLen = String(process.env.SESSION_SECRET || '').trim().length;
  const mode = getStorageMode();
  const checks = [];

  checks.push(secretLen >= 32
    ? check('session-secret', 'Secret de session', 'ok', 'SESSION_SECRET défini (' + secretLen + ' caractères).', 3)
    : check('session-secret', 'Secret de session', 'warn', secretLen ? 'SESSION_SECRET trop court (' + secretLen + ' caractères) : 32 recommandés.' : 'SESSION_SECRET absent : un secret dérivé du projet est utilisé. Définissez-en un de 32+ caractères dans Vercel.', 3));
  checks.push(mode === 'tmp'
    ? check('storage', 'Stockage persistant', 'fail', 'Stockage temporaire : les données peuvent disparaître. Connectez un Blob Vercel.', 3)
    : check('storage', 'Stockage persistant', 'ok', 'Stockage ' + (mode === 'blob' ? 'Vercel Blob' : 'KV') + ' actif.', 3));
  if (mode === 'blob') {
    const cfg = getBlobConfig();
    checks.push(cfg && cfg.access === 'private'
      ? check('blob-private', 'Blob privé', 'ok', 'Les données ne sont pas lisibles par simple URL.', 2)
      : check('blob-private', 'Blob privé', 'warn', 'Le Blob est en accès public : les données sont lisibles par URL.', 2));
  }
  checks.push(ctx && ctx.secure === false
    ? check('https', 'Connexion HTTPS', 'warn', 'Cette requête n’est pas en HTTPS.', 2)
    : check('https', 'Connexion HTTPS', 'ok', 'Cookies de session marqués Secure + HttpOnly.', 2));
  checks.push(check('owner-password', 'Mot de passe du fondateur', 'warn', 'Le mot de passe d’Astroclasse est fixe et écrit dans le code du dépôt : toute personne qui lit le dépôt le connaît.', 2, 'sec-accounts'));

  const privileged = count(accounts, function (a) { return a.active && a.flags.indexOf('privileged') !== -1; });
  checks.push(privileged <= 2
    ? check('privileged', 'Comptes à privilèges', 'ok', privileged + ' compte(s) administrateur actif(s).', 2, 'sec-accounts')
    : check('privileged', 'Comptes à privilèges', 'warn', privileged + ' comptes administrateur actifs : limitez-les au strict nécessaire.', 2, 'sec-accounts'));
  const dormant = count(accounts, function (a) { return a.flags.indexOf('dormant') !== -1 || a.flags.indexOf('never_logged_in') !== -1; });
  checks.push(dormant === 0
    ? check('dormant', 'Comptes dormants', 'ok', 'Aucun compte inutilisé.', 1, 'sec-accounts')
    : check('dormant', 'Comptes dormants', 'warn', dormant + ' compte(s) jamais utilisé(s) ou inactif(s) depuis 60 jours.', 1, 'sec-accounts'));

  const f24 = logins.last24h.fail + logins.last24h.blocked;
  checks.push(f24 === 0
    ? check('failed-logins', 'Échecs de connexion (24 h)', 'ok', 'Aucun échec.', 2, 'sec-logins')
    : check('failed-logins', 'Échecs de connexion (24 h)', f24 >= 10 ? 'fail' : 'warn', f24 + ' tentative(s) échouée(s) ou bloquée(s).', 2, 'sec-logins'));
  checks.push(logins.bruteForce.length === 0
    ? check('brute-force', 'Attaque par force brute', 'ok', 'Aucun motif suspect détecté.', 3, 'sec-logins')
    : check('brute-force', 'Attaque par force brute', 'fail', logins.bruteForce.length + ' source(s) avec 5 échecs ou plus en 15 minutes.', 3, 'sec-logins'));

  const lastBackup = list(store, 'auditLogs').find(function (l) { return l.action === 'BACKUP_EXPORT'; });
  checks.push(lastBackup && now - ts(lastBackup.createdAt) <= 30 * DAY
    ? check('backup', 'Sauvegarde récente', 'ok', 'Dernier export : ' + lastBackup.createdAt.slice(0, 10) + '.', 2, 'adm-backup')
    : check('backup', 'Sauvegarde récente', 'warn', 'Aucun export de sauvegarde ces 30 derniers jours.', 2, 'adm-backup'));

  const openIncidents = list(store, 'adm_incidents').filter(function (i) { return ['resolved', 'postmortem'].indexOf(i.status) === -1 && ['high', 'critical'].indexOf(i.severity) !== -1; });
  checks.push(openIncidents.length === 0
    ? check('incidents', 'Incidents graves ouverts', 'ok', 'Aucun incident grave en cours.', 2, 'adm-incidents')
    : check('incidents', 'Incidents graves ouverts', 'fail', openIncidents.length + ' incident(s) grave(s) non résolu(s).', 2, 'adm-incidents'));
  const highRisks = list(store, 'adm_risks').filter(function (r) { return r.status !== 'closed' && r.status !== 'accepted' && Number(r.likelihood) * Number(r.impact) >= 15; });
  checks.push(highRisks.length === 0
    ? check('risks', 'Risques élevés', 'ok', 'Aucun risque élevé non traité.', 1, 'adm-risks')
    : check('risks', 'Risques élevés', 'warn', highRisks.length + ' risque(s) élevé(s) (score ≥ 15) à traiter.', 1, 'adm-risks'));

  const access = list(store, 'adm_access');
  const overdueReviews = count(access, function (a) { return a.nextReview && a.nextReview < today(); });
  const noMfa = count(access, function (a) { return !a.mfa; });
  checks.push(access.length === 0
    ? check('access-register', 'Registre des accès', 'warn', 'Registre vide : listez les services et personnes ayant des accès.', 1, 'adm-access')
    : check('access-register', 'Registre des accès', overdueReviews ? 'warn' : 'ok', overdueReviews ? overdueReviews + ' revue(s) d’accès en retard.' : access.length + ' accès référencé(s), revues à jour.', 1, 'adm-access'));
  if (access.length) {
    checks.push(noMfa === 0
      ? check('mfa', 'Double authentification', 'ok', 'Activée sur tous les accès référencés.', 2, 'adm-access')
      : check('mfa', 'Double authentification', 'warn', noMfa + ' accès référencé(s) sans double authentification.', 2, 'adm-access'));
  }

  checks.push(check('revocation', 'Révocation des sessions', 'info', sec.sessionEpoch ? 'Dernière révocation globale : ' + new Date(sec.sessionEpoch).toISOString().slice(0, 16).replace('T', ' ') + ' UTC.' : 'Aucune révocation globale effectuée.', 0, 'sec-accounts'));
  checks.push(check('blocklist', 'Adresses IP bloquées', 'info', sec.blockedIps.length + ' adresse(s) bloquée(s).', 0, 'sec-firewall'));
  checks.push(check('roblox-cookie', 'Cookie Roblox serveur', 'info', process.env.ROBLOX_COOKIE ? 'ROBLOX_COOKIE configuré : secret très sensible, ne jamais le partager.' : 'Non configuré.', 0));

  let weight = 0;
  let got = 0;
  checks.forEach(function (c) {
    if (c.status === 'info') return;
    weight += c.weight;
    got += c.weight * (c.status === 'ok' ? 1 : c.status === 'warn' ? 0.5 : 0);
  });
  const score = weight ? Math.round(got / weight * 100) : 100;
  const grade = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'E';
  return {
    score: score, grade: grade, checks: checks,
    summary: {
      ok: count(checks, function (c) { return c.status === 'ok'; }),
      warn: count(checks, function (c) { return c.status === 'warn'; }),
      fail: count(checks, function (c) { return c.status === 'fail'; })
    }
  };
}

// ---------- audit de configuration (aucune valeur secrète n'est renvoyée) ----------

function configAudit() {
  const env = process.env;
  const flag = function (name) { return Boolean(env[name] && String(env[name]).length); };
  let deps = {};
  try { deps = require('../../package.json').dependencies || {}; } catch (_) {}
  const mem = process.memoryUsage();
  return {
    runtime: { node: process.version, platform: process.platform, uptimeSec: Math.round(process.uptime()), rssMb: Math.round(mem.rss / 1048576), heapMb: Math.round(mem.heapUsed / 1048576) },
    deployment: {
      vercel: env.VERCEL === '1', environment: env.VERCEL_ENV || 'local', region: env.VERCEL_REGION || '—',
      commit: env.VERCEL_GIT_COMMIT_SHA ? String(env.VERCEL_GIT_COMMIT_SHA).slice(0, 7) : '—',
      branch: env.VERCEL_GIT_COMMIT_REF || '—', url: env.VERCEL_URL || '—'
    },
    storage: { mode: getStorageMode(), blobConfigured: Boolean(getBlobConfig()), kvConfigured: Boolean(getKvConfig()) },
    variables: [
      { name: 'SESSION_SECRET', set: flag('SESSION_SECRET'), note: flag('SESSION_SECRET') ? String(env.SESSION_SECRET).length + ' caractères' : 'absent' },
      { name: 'BLOB_STORE_ID', set: flag('BLOB_STORE_ID') },
      { name: 'BLOB_READ_WRITE_TOKEN', set: flag('BLOB_READ_WRITE_TOKEN') },
      { name: 'BLOB_ACCESS', set: flag('BLOB_ACCESS'), note: env.BLOB_ACCESS || 'private (défaut)' },
      { name: 'ROBLOX_COOKIE', set: flag('ROBLOX_COOKIE') },
      { name: 'UPSTASH / KV', set: flag('KV_REST_API_URL') || flag('UPSTASH_REDIS_REST_URL') },
      { name: 'IP_BLOCKLIST_DISABLED', set: flag('IP_BLOCKLIST_DISABLED') }
    ],
    dependencies: Object.keys(deps).map(function (k) { return { name: k, range: deps[k] }; })
  };
}

// ---------- échéances ----------

const DEADLINE_SOURCES = [
  ['adm_tasks', 'dueDate', 'Tâche', function (i) { return i.status !== 'done'; }, 'title'],
  ['adm_contracts', 'endDate', 'Contrat', function (i) { return i.status === 'active'; }, 'title'],
  ['adm_risks', 'reviewDate', 'Revue de risque', function (i) { return i.status !== 'closed'; }, 'title'],
  ['adm_access', 'nextReview', 'Revue d’accès', function () { return true; }, 'service'],
  ['adm_decisions', 'reviewDate', 'Revue de décision', function (i) { return i.status === 'adopted'; }, 'title'],
  ['adm_meetings', 'nextMeeting', 'Réunion', function () { return true; }, 'title'],
  ['adm_checklists', 'dueDate', 'Checklist', function (i) { return !(Array.isArray(i.items) && i.items.length && i.items.every(function (x) { return x.done; })); }, 'title'],
  ['adm_members', 'nextReview', 'Point membre', function (i) { return i.status !== 'alumni'; }, 'member'],
  ['adm_notes', 'reviewDate', 'Note à relire', function () { return true; }, 'title'],
  ['adm_policies', 'reviewDate', 'Politique à réviser', function (i) { return i.status !== 'archived'; }, 'title'],
  ['adm_budget', 'date', 'Dépense prévue', function (i) { return i.status === 'planned'; }, 'title'],
  ['adm_commissions', 'dueDate', 'Commission', function (i) { return i.status === 'doing' || i.status === 'delivered'; }, 'title'],
  ['adm_invoices', 'dueDate', 'Facture à encaisser', function (i) { return i.kind === 'invoice' && i.status === 'sent'; }, 'number'],
  ['adm_applications', 'nextStep', 'Candidature', function (i) { return ['accepted', 'rejected'].indexOf(i.status) === -1; }, 'name'],
  ['adm_pipeline', 'targetDate', 'Sortie de jeu', function (i) { return i.stage !== 'live' && i.stage !== 'paused'; }, 'title'],
  ['adm_bugs', 'dueDate', 'Bug à corriger', function (i) { return ['fixed', 'verified', 'wontfix'].indexOf(i.status) === -1; }, 'title'],
  ['adm_events', 'date', 'Calendrier', function (i) { return i.date >= today() && i.kind !== 'leave'; }, 'title']
];

function deadlines(store, opts) {
  const o = opts || {};
  const t0 = today();
  const from = o.from || t0;
  const to = o.to || new Date(Date.now() + 45 * DAY).toISOString().slice(0, 10);
  const out = [];
  DEADLINE_SOURCES.forEach(function (s) {
    if (COLLECTIONS[s[0]].ownerOnly && !o.owner) return;
    list(store, s[0]).forEach(function (it) {
      const date = it[s[1]];
      if (!date || !s[3](it)) return;
      const left = daysBetween(t0, date);
      const overdue = date < t0;
      if (!(overdue && o.includeOverdue !== false) && (date < from || date > to)) return;
      out.push({
        date: date, collection: s[0], id: it.id, kind: s[2], title: it[s[4]] || '(sans titre)',
        daysLeft: left, state: overdue ? 'overdue' : left === 0 ? 'today' : left <= 7 ? 'soon' : 'upcoming'
      });
    });
  });
  return out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
}

// ---------- vue d'ensemble + notifications ----------

function countBy(arr, key) {
  const m = {};
  arr.forEach(function (x) { const k = x[key] || '—'; m[k] = (m[k] || 0) + 1; });
  return m;
}

function adminOverview(store, ctx) {
  const sec = securityOverview(store, ctx);
  const logins = loginStats(store);
  const accounts = accountsReport(store);
  const incidents = list(store, 'adm_incidents');
  const risks = list(store, 'adm_risks').map(function (r) { return withVirtuals(COLLECTIONS.adm_risks, r); });
  const contracts = list(store, 'adm_contracts');
  const checklists = list(store, 'adm_checklists').map(function (c) { return withVirtuals(COLLECTIONS.adm_checklists, c); });
  const owner = Boolean(ctx && ctx.owner);
  const dl = deadlines(store, { owner: owner });
  const openInc = incidents.filter(function (i) { return ['resolved', 'postmortem'].indexOf(i.status) === -1; });
  return {
    security: { score: sec.score, grade: sec.grade, summary: sec.summary },
    logins: { last24h: logins.last24h, bruteForce: logins.bruteForce.length },
    accounts: {
      total: accounts.length, active: count(accounts, function (a) { return a.active; }),
      privileged: count(accounts, function (a) { return a.active && a.flags.indexOf('privileged') !== -1; }),
      dormant: count(accounts, function (a) { return a.flags.indexOf('dormant') !== -1 || a.flags.indexOf('never_logged_in') !== -1; })
    },
    incidents: { open: openInc.length, bySeverity: countBy(openInc, 'severity'), total: incidents.length },
    risks: {
      open: risks.filter(function (r) { return r.status !== 'closed'; }).length,
      high: risks.filter(function (r) { return r.status !== 'closed' && r.score >= 15; }).length,
      matrix: risks.filter(function (r) { return r.status !== 'closed'; }).map(function (r) { return { id: r.id, title: r.title, likelihood: r.likelihood, impact: r.impact, score: r.score }; })
    },
    contracts: {
      active: count(contracts, function (c) { return c.status === 'active'; }),
      expiring30: count(contracts, function (c) { return c.status === 'active' && c.endDate && daysBetween(today(), c.endDate) >= 0 && daysBetween(today(), c.endDate) <= 30; }),
      expired: count(contracts, function (c) { return c.status === 'active' && c.endDate && c.endDate < today(); })
    },
    tasks: { open: count(list(store, 'adm_tasks'), function (t) { return t.status !== 'done'; }), overdue: count(list(store, 'adm_tasks'), function (t) { return COLLECTIONS.adm_tasks.overdue(t); }), byStatus: countBy(list(store, 'adm_tasks'), 'status') },
    checklists: { total: checklists.length, avgProgress: checklists.length ? Math.round(checklists.reduce(function (s, c) { return s + c.progressPct; }, 0) / checklists.length) : 0 },
    notes: { total: list(store, 'adm_notes').length, pinned: count(list(store, 'adm_notes'), function (n) { return n.pinned; }) },
    deadlines: dl.slice(0, 12),
    overdueDeadlines: count(dl, function (d) { return d.state === 'overdue'; }),
    pinnedNotes: list(store, 'adm_notes').filter(function (n) { return n.pinned; }).slice(0, 4).map(function (n) { return { id: n.id, title: n.title, category: n.category }; }),
    recentAudit: list(store, 'auditLogs').slice(0, 10),
    storageMode: getStorageMode(),
    counts: collectionCounts(store, owner)
  };
}

function collectionCounts(store, owner) {
  const out = {};
  visibleNames(owner).forEach(function (n) { out[n] = list(store, n).length; });
  return out;
}

function notifications(store, ctx) {
  const items = [];
  const sec = securityOverview(store, ctx);
  sec.checks.forEach(function (c) {
    if (c.status === 'fail') items.push({ level: 'critical', title: c.title, detail: c.detail, route: c.route || 'sec-center' });
  });
  deadlines(store, { to: new Date(Date.now() + 7 * DAY).toISOString().slice(0, 10), owner: Boolean(ctx && ctx.owner) }).forEach(function (d) {
    if (d.state === 'overdue') items.push({ level: 'warn', title: d.kind + ' en retard', detail: d.title + ' (' + d.date + ')', route: COLLECTIONS[d.collection].route });
    else if (d.state === 'today' || d.state === 'soon') items.push({ level: 'info', title: d.kind + (d.daysLeft === 0 ? ' aujourd’hui' : ' dans ' + d.daysLeft + ' j'), detail: d.title, route: COLLECTIONS[d.collection].route });
  });
  const rank = { critical: 0, warn: 1, info: 2 };
  items.sort(function (a, b) { return rank[a.level] - rank[b.level]; });
  return { count: items.length, critical: count(items, function (i) { return i.level === 'critical'; }), items: items.slice(0, 30) };
}

// ---------- recherche globale ----------

function search(store, q, owner) {
  const needle = String(q || '').trim().toLowerCase();
  if (needle.length < 2) return [];
  const results = [];
  visibleNames(owner).forEach(function (name) {
    const def = COLLECTIONS[name];
    list(store, name).forEach(function (it) {
      const hay = def.search.map(function (k) { const v = it[k]; return Array.isArray(v) ? v.join(' ') : String(v || ''); }).join(' \n ');
      const idx = hay.toLowerCase().indexOf(needle);
      if (idx === -1) return;
      const start = Math.max(0, idx - 30);
      results.push({ collection: name, label: def.label, id: it.id, title: it[def.titleField] || '(sans titre)', snippet: hay.slice(start, idx + needle.length + 60).replace(/\s+/g, ' ') });
    });
  });
  list(store, 'users').forEach(function (u) {
    if (String(u.username + ' ' + (u.displayName || '')).toLowerCase().indexOf(needle) !== -1) {
      results.push({ collection: 'users', label: 'Compte', id: u.id, title: u.displayName || u.username, snippet: '@' + u.username + ' · ' + (u.role || '') });
    }
  });
  return results.slice(0, 60);
}

// ---------- rapport ----------

function securityReportMarkdown(store, ctx) {
  const sec = securityOverview(store, ctx);
  const logins = loginStats(store);
  const accounts = accountsReport(store);
  const icon = { ok: '✅', warn: '⚠️', fail: '❌', info: 'ℹ️' };
  const lines = [];
  lines.push('# Rapport de sécurité — AstroGames Studio');
  lines.push('');
  lines.push('Généré le ' + new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC');
  lines.push('');
  lines.push('**Score : ' + sec.score + '/100 (note ' + sec.grade + ')** — ' + sec.summary.ok + ' conformes, ' + sec.summary.warn + ' à améliorer, ' + sec.summary.fail + ' critiques.');
  lines.push('');
  lines.push('## Contrôles');
  sec.checks.forEach(function (c) { lines.push('- ' + icon[c.status] + ' **' + c.title + '** — ' + c.detail); });
  lines.push('');
  lines.push('## Connexions');
  lines.push('- 24 h : ' + logins.last24h.ok + ' réussies, ' + logins.last24h.fail + ' échecs, ' + logins.last24h.blocked + ' bloquées');
  lines.push('- 7 jours : ' + logins.last7d.ok + ' réussies, ' + logins.last7d.fail + ' échecs, ' + logins.last7d.blocked + ' bloquées');
  logins.bruteForce.forEach(function (b) { lines.push('- ❌ Force brute probable : ' + b.kind + ' « ' + b.target + ' » (' + b.attempts + ' échecs / 15 min)'); });
  lines.push('');
  lines.push('## Comptes (' + accounts.length + ')');
  accounts.forEach(function (a) { lines.push('- ' + a.username + ' — ' + a.role + (a.active ? '' : ' (désactivé)') + (a.flags.length ? ' [' + a.flags.join(', ') + ']' : '') + ' — dernière connexion : ' + (a.lastLoginAt ? a.lastLoginAt.slice(0, 10) : 'jamais')); });
  lines.push('');
  return lines.join('\n');
}

function auditFingerprint(store) {
  const logs = list(store, 'auditLogs');
  const h = crypto.createHash('sha256').update(JSON.stringify(logs)).digest('hex');
  return { sha256: h, entries: logs.length, oldest: logs.length ? logs[logs.length - 1].createdAt : null, newest: logs.length ? logs[0].createdAt : null };
}

module.exports = {
  loginStats, accountsReport, securityOverview, configAudit, deadlines, adminOverview, notifications,
  search, securityReportMarkdown, auditFingerprint, collectionCounts
};
