'use strict';

// Alertes Discord (webhook) et résumé hebdomadaire. Le webhook est configuré dans « Profil & alertes » (fondateur).
// Sécurité : seules les URLs https://discord.com/api/webhooks/… sont acceptées (pas de requête vers un autre site).

const { COLLECTIONS, withVirtuals, today, daysBetween, round2 } = require('./collections');
const S = require('./security');
const E = require('./earnings');

const HOSTS = ['discord.com', 'discordapp.com', 'ptb.discord.com', 'canary.discord.com'];
const DAY = 86400000;
const hooks = { fetch: function () { return fetch.apply(null, arguments); } }; // remplaçable dans les tests

function isValidWebhook(url) {
  try {
    const u = new URL(String(url || ''));
    return u.protocol === 'https:' && HOSTS.indexOf(u.hostname) !== -1 && /^\/api\/webhooks\/\d+\/[\w-]+$/.test(u.pathname) && !u.port;
  } catch (_) { return false; }
}

function profileOf(store) { return (store && store.ownerProfile) || {}; }
function configured(store) { return isValidWebhook(profileOf(store).discordWebhook); }
function enabled(store, key) {
  const p = profileOf(store);
  return configured(store) && !(p.alerts && p.alerts[key] === false);
}

async function post(url, payload) {
  const res = await hooks.fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(5000) });
  if (res.status === 204 || res.status === 200) return { ok: true };
  let detail = '';
  try { detail = (await res.text()).slice(0, 160); } catch (_) {}
  return { ok: false, error: 'Discord a répondu ' + res.status + (detail ? ' : ' + detail : '') };
}

// Envoie un message court si l'alerte « key » est activée. Ne lève jamais d'erreur.
async function alert(store, key, text) {
  try {
    if (!enabled(store, key)) return { ok: false, skipped: true };
    return await post(profileOf(store).discordWebhook, { username: 'AstroGames Studio', content: String(text).slice(0, 1800), allowed_mentions: { parse: [] } });
  } catch (err) { return { ok: false, error: String(err && err.message || err) }; }
}

async function sendPayload(store, payload) {
  if (!configured(store)) return { ok: false, error: 'Aucun webhook Discord valide n’est configuré.' };
  try { return await post(profileOf(store).discordWebhook, Object.assign({ username: 'AstroGames Studio', allowed_mentions: { parse: [] } }, payload)); }
  catch (err) { return { ok: false, error: String(err && err.message || err) }; }
}

function money(n, cur) {
  const v = Number(n) || 0;
  if (cur === 'EUR') return v.toLocaleString('fr-FR', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' €';
  if (cur === 'USD') return v.toLocaleString('fr-FR', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' $';
  return Math.round(v).toLocaleString('fr-FR') + ' R$';
}

function list(store, name) { return Array.isArray(store[name]) ? store[name] : []; }

// Résumé de la semaine : chiffres clés, retards et points d'attention (fondateur).
function buildDigest(store) {
  const t0 = today();
  const weekAgo = new Date(Date.now() - 7 * DAY).toISOString().slice(0, 10);
  const sections = [];

  // Revenus du studio
  const revs = list(store, 'revenues');
  const week = revs.filter(function (r) { return r.date >= weekAgo; });
  const netWeek = week.reduce(function (s, r) { return s + (Number(r.netRobux) || 0); }, 0);
  const month = revs.filter(function (r) { return String(r.date).slice(0, 7) === t0.slice(0, 7); }).reduce(function (s, r) { return s + (Number(r.netRobux) || 0); }, 0);
  sections.push({ title: 'Revenus du studio', lines: ['Cette semaine : **' + money(netWeek, 'ROBUX') + '** net (' + week.length + ' entrée(s))', 'Ce mois-ci : **' + money(month, 'ROBUX') + '** net'] });

  // Mes commissions
  const sum = E.summary(store);
  const cl = [];
  sum.currencies.forEach(function (cur) {
    const b = sum.byCurrency[cur];
    cl.push(cur + ' — à encaisser **' + money(b.toCollect, cur) + '**, encaissé ce mois **' + money(b.thisMonthNet, cur) + '** net' + (b.lateCount ? ', ⚠️ ' + b.lateCount + ' en retard' : ''));
  });
  if (!cl.length) cl.push('Aucune commission enregistrée.');
  sections.push({ title: 'Mes commissions', lines: cl });

  // Factures
  const invs = list(store, 'adm_invoices').map(function (i) { return withVirtuals(COLLECTIONS.adm_invoices, i); });
  const late = invs.filter(function (i) { return i.isLate; });
  const waiting = invs.filter(function (i) { return i.kind === 'quote' && i.status === 'sent'; });
  const il = [];
  if (late.length) il.push('⚠️ ' + late.length + ' facture(s) en retard : ' + late.slice(0, 4).map(function (i) { return i.number + ' (' + i.client + ', ' + money(i.total, i.currency) + ')'; }).join(' ; '));
  else il.push('Aucune facture en retard.');
  if (waiting.length) il.push(waiting.length + ' devis en attente de réponse.');
  sections.push({ title: 'Devis & factures', lines: il });

  // Travail
  const tasks = list(store, 'adm_tasks').map(function (x) { return withVirtuals(COLLECTIONS.adm_tasks, x); });
  const lateTasks = tasks.filter(function (x) { return COLLECTIONS.adm_tasks.overdue ? COLLECTIONS.adm_tasks.overdue(x) : (x.status !== 'done' && x.dueDate && x.dueDate < t0); });
  const bugs = list(store, 'adm_bugs');
  const openBugs = bugs.filter(function (b) { return ['fixed', 'verified', 'wontfix'].indexOf(b.status) === -1; });
  const hours = list(store, 'adm_timelog').filter(function (x) { return x.date >= weekAgo; }).reduce(function (s, x) { return s + (Number(x.hours) || 0); }, 0);
  const incidents = list(store, 'adm_incidents').filter(function (x) { return ['resolved', 'postmortem'].indexOf(x.status) === -1; });
  const apps = list(store, 'adm_applications').filter(function (a) { return a.status === 'new'; });
  sections.push({ title: 'Équipe & projets', lines: [
    lateTasks.length + ' tâche(s) admin en retard · ' + incidents.length + ' incident(s) ouvert(s)',
    openBugs.length + ' bug(s) ouvert(s) dont ' + openBugs.filter(function (b) { return b.severity === 'critical'; }).length + ' critique(s)',
    round2(hours) + ' h de travail enregistrées cette semaine',
    apps.length + ' nouvelle(s) candidature(s)'
  ] });

  // Sécurité + échéances
  let sec = null;
  try { sec = S.securityOverview(store, { secure: true, owner: true }); } catch (_) {}
  const dl = S.deadlines(store, { owner: true, to: new Date(Date.now() + 7 * DAY).toISOString().slice(0, 10), includeOverdue: false });
  sections.push({ title: 'Sécurité & échéances', lines: [
    sec ? 'Score de sécurité : **' + sec.score + '/100** (note ' + sec.grade + ')' : 'Score de sécurité indisponible.',
    dl.length ? 'Échéances à 7 jours : ' + dl.slice(0, 5).map(function (d) { return d.title + ' (' + d.date.slice(5).split('-').reverse().join('/') + ')'; }).join(' ; ') + (dl.length > 5 ? ' …' : '') : 'Aucune échéance dans les 7 prochains jours.'
  ] });

  const text = '**Résumé de la semaine — ' + t0.split('-').reverse().join('/') + '**\n\n' + sections.map(function (s) { return '__' + s.title + '__\n' + s.lines.map(function (l) { return '• ' + l; }).join('\n'); }).join('\n\n');
  return { generatedAt: new Date().toISOString(), from: weekAgo, to: t0, sections: sections, text: text };
}

async function sendDigest(store) {
  const d = buildDigest(store);
  const embed = {
    title: 'Résumé de la semaine',
    color: 0x6d5efc,
    timestamp: d.generatedAt,
    footer: { text: 'AstroGames Studio · du ' + d.from + ' au ' + d.to },
    fields: d.sections.map(function (s) { return { name: s.title, value: s.lines.map(function (l) { return '• ' + l; }).join('\n').slice(0, 1000), inline: false }; })
  };
  const out = await sendPayload(store, { embeds: [embed] });
  return Object.assign({ digest: d }, out);
}

module.exports = { isValidWebhook, configured, enabled, alert, sendPayload, sendDigest, buildDigest, money, hooks };
