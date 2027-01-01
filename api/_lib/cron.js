'use strict';

// Tâche quotidienne (Vercel Cron) : sauvegarde tournante, instantané des stats Roblox, alertes Discord,
// résumé hebdomadaire le lundi. Chaque job a un délai minimal pour que des appels répétés restent sans effet.

const { backupWrite, backupRead } = require('./store');
const { COLLECTIONS, withVirtuals, today } = require('./collections');
const S = require('./security');
const N = require('./notify');
const G = require('./gamestats');

const HOUR = 3600000;

// Copie de sauvegarde sans aucun secret (mots de passe, TOTP, webhook).
function snapshotOf(store) {
  const copy = JSON.parse(JSON.stringify(store));
  (copy.users || []).forEach(function (u) { delete u.passwordHash; delete u.pwSyncFp; delete u.totp; });
  if (copy.ownerProfile) delete copy.ownerProfile.discordWebhook;
  delete copy.backups; delete copy.cronState; delete copy.publicRate;
  return copy;
}

function countItems(store) {
  let n = 0;
  Object.keys(COLLECTIONS).forEach(function (k) { n += Array.isArray(store[k]) ? store[k].length : 0; });
  return n;
}

function slotForToday() { return 'd' + new Date().getUTCDay(); }

async function runBackup(store, slot, by) {
  const snap = snapshotOf(store);
  const text = JSON.stringify(snap);
  const where = await backupWrite(slot, snap);
  if (!store.backups || typeof store.backups !== 'object') store.backups = {};
  store.backups[slot] = { at: new Date().toISOString(), bytes: text.length, by: by || 'Système', where: where, items: countItems(store), users: (store.users || []).length };
  return store.backups[slot];
}

const KEEP = ['users', 'security', 'auditLogs', 'backups', 'cronState'];
async function restoreSlot(store, slot) {
  const snap = await backupRead(slot);
  if (!snap || typeof snap !== 'object' || Array.isArray(snap)) throw new Error('Sauvegarde introuvable ou illisible.');
  if (snap.users && !Array.isArray(snap.users)) throw new Error('Sauvegarde invalide.');
  const webhook = store.ownerProfile && store.ownerProfile.discordWebhook;
  Object.keys(store).forEach(function (k) { if (KEEP.indexOf(k) === -1) delete store[k]; });
  Object.keys(snap).forEach(function (k) { if (KEEP.indexOf(k) === -1) store[k] = snap[k]; });
  if (webhook) store.ownerProfile = Object.assign({}, store.ownerProfile || {}, { discordWebhook: webhook });
  return { restoredKeys: Object.keys(snap).filter(function (k) { return KEEP.indexOf(k) === -1; }).length };
}

function dueAlerts(store) {
  const lines = [];
  const invs = (store.adm_invoices || []).map(function (i) { return withVirtuals(COLLECTIONS.adm_invoices, i); }).filter(function (i) { return i.isLate; });
  if (invs.length) lines.push('💶 ' + invs.length + ' facture(s) en retard : ' + invs.slice(0, 3).map(function (i) { return i.number + ' (' + i.client + ')'; }).join(', '));
  const coms = (store.adm_commissions || []).map(function (c) { return withVirtuals(COLLECTIONS.adm_commissions, c); }).filter(function (c) { return c.isLate; });
  if (coms.length) lines.push('🧾 ' + coms.length + ' commission(s) en retard : ' + coms.slice(0, 3).map(function (c) { return c.title + ' (' + c.client + ')'; }).join(', '));
  return lines;
}
function soonAlerts(store) {
  const dl = S.deadlines(store, { owner: true, to: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10), includeOverdue: false });
  return dl.length ? ['⏰ Échéances dans les 2 jours : ' + dl.slice(0, 5).map(function (d) { return d.title + ' (' + d.date.slice(5).split('-').reverse().join('/') + ')'; }).join(' ; ')] : [];
}

async function runDaily(store, opts) {
  const o = opts || {};
  const st = store.cronState = store.cronState && typeof store.cronState === 'object' ? store.cronState : {};
  const now = Date.now();
  const ago = function (k) { return now - (Date.parse(st[k]) || 0); };
  const out = { ran: [], skipped: [], errors: [] };

  if (o.force || ago('backupAt') > 20 * HOUR) {
    try { const m = await runBackup(store, slotForToday(), o.by || 'Tâche quotidienne'); st.backupAt = new Date().toISOString(); out.ran.push('Sauvegarde (' + slotForToday() + ', ' + Math.round(m.bytes / 1024) + ' Ko)'); }
    catch (err) { out.errors.push('Sauvegarde : ' + err.message); }
  } else out.skipped.push('Sauvegarde déjà faite récemment');

  if (o.force || ago('statsAt') > 20 * HOUR) {
    try {
      const r = await G.snapshot(store); st.statsAt = new Date().toISOString();
      out.ran.push('Statistiques Roblox (' + r.taken + ' jeu(x))'); r.errors.forEach(function (e) { out.errors.push(e); });
    } catch (err) { out.errors.push('Statistiques : ' + err.message); }
  } else out.skipped.push('Statistiques déjà prises récemment');

  if (o.force || ago('alertsAt') > 20 * HOUR) {
    const overdue = N.enabled(store, 'overdue') ? dueAlerts(store) : [];
    const soon = N.enabled(store, 'dueSoon') ? soonAlerts(store) : [];
    const lines = overdue.concat(soon);
    if (lines.length) {
      const r = await N.sendPayload(store, { content: '**Points d’attention du jour**\n' + lines.join('\n') });
      if (r.ok) out.ran.push('Alerte Discord (' + lines.length + ' point(s))'); else out.errors.push('Alerte Discord : ' + r.error);
    } else out.skipped.push('Rien à signaler pour Discord');
    st.alertsAt = new Date().toISOString();
  }

  const isMonday = new Date().getUTCDay() === 1;
  if (N.enabled(store, 'weekly') && ((isMonday && st.digestDate !== today()) || (o.force && o.digest))) {
    const r = await N.sendDigest(store);
    if (r.ok) { st.digestDate = today(); out.ran.push('Résumé hebdomadaire envoyé'); } else out.errors.push('Résumé : ' + r.error);
  }

  st.lastRun = new Date().toISOString();
  st.lastResult = out.ran.concat(out.errors.map(function (e) { return '⚠ ' + e; })).join(' · ').slice(0, 400) || 'Rien à faire';
  return out;
}

module.exports = { runBackup, restoreSlot, runDaily, snapshotOf, slotForToday };
