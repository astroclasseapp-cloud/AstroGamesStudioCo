'use strict';

// Routes « business » de l'API v2 : profil du fondateur, clients, devis & factures, paies, Discord, sauvegardes,
// statistiques Roblox, temps passé et vitrine publique. Enregistrées dans le routeur de api/v2.js.

const crypto = require('crypto');
const { sanitizeText, getClientIp } = require('./http');
const { pushAudit } = require('./store');
const C = require('./collections');
const E = require('./earnings');
const N = require('./notify');
const G = require('./gamestats');
const K = require('./cron');
const { getGameIcons, resolveUniverseId, isDigits } = require('./roblox');

const round2 = C.round2;
const today = C.today;
const CURRENCIES = ['ROBUX', 'EUR', 'USD'];

module.exports = function register(api) {
  const { route, fail, requireOwner, arr, raw, toCsv } = api;

  // ------------------------------------------------------------------ profil du fondateur

  const PROFILE_DEFAULT = {
    legalName: '', address: '', email: '', phone: '', taxId: '', iban: '',
    paymentTerms: 'Paiement à 30 jours par virement.', invoiceFooter: '', defaultTaxRate: 0, defaultCurrency: 'EUR', dueDays: 30,
    goals: { ROBUX: 0, EUR: 0, USD: 0 },
    discordWebhook: '',
    alerts: { incidents: true, overdue: true, dueSoon: true, payments: true, weekly: true, applications: true, quotes: true },
    pub: { showcase: true, headline: '', about: '', contactDiscord: '', contactEmail: '', commissionsOpen: true, recruiting: false, showChangelog: false, services: '' }
  };

  function getProfile(store) {
    const p = store.ownerProfile && typeof store.ownerProfile === 'object' ? store.ownerProfile : {};
    return Object.assign({}, PROFILE_DEFAULT, p, {
      goals: Object.assign({}, PROFILE_DEFAULT.goals, p.goals || {}),
      alerts: Object.assign({}, PROFILE_DEFAULT.alerts, p.alerts || {}),
      pub: Object.assign({}, PROFILE_DEFAULT.pub, p.pub || {})
    });
  }
  function maskedProfile(store) {
    const p = getProfile(store);
    const hook = p.discordWebhook;
    p.discordConfigured = N.isValidWebhook(hook);
    p.discordWebhook = hook ? '••••••••' + String(hook).slice(-6) : '';
    return p;
  }
  function flag(v, fallback) { return v === undefined ? fallback : Boolean(v); }

  route('GET', 'profile', 'Profil de facturation, objectifs, vitrine publique et alertes (webhook masqué). Fondateur uniquement.', function (ctx) {
    requireOwner(ctx);
    return { profile: maskedProfile(ctx.store) };
  }, { ownerOnly: true });

  route('PUT', 'profile', 'Met à jour le profil (champs partiels). Webhook Discord : URL https://discord.com/api/webhooks/… ou vide pour l’effacer.', function (ctx) {
    requireOwner(ctx);
    const b = ctx.body || {};
    const cur = getProfile(ctx.store);
    const next = JSON.parse(JSON.stringify(cur));
    [['legalName', 120], ['address', 400], ['email', 160], ['phone', 40], ['taxId', 60], ['iban', 60], ['paymentTerms', 400], ['invoiceFooter', 400]].forEach(function (k) {
      if (b[k[0]] !== undefined) next[k[0]] = sanitizeText(b[k[0]], k[1]);
    });
    if (b.defaultTaxRate !== undefined) next.defaultTaxRate = Math.min(100, Math.max(0, round2(b.defaultTaxRate)));
    if (b.dueDays !== undefined) next.dueDays = Math.min(365, Math.max(0, Math.round(Number(b.dueDays) || 0)));
    if (b.defaultCurrency !== undefined && CURRENCIES.indexOf(b.defaultCurrency) !== -1) next.defaultCurrency = b.defaultCurrency;
    if (b.goals && typeof b.goals === 'object') CURRENCIES.forEach(function (c) { if (b.goals[c] !== undefined) next.goals[c] = Math.min(1e9, Math.max(0, round2(b.goals[c]))); });
    if (b.alerts && typeof b.alerts === 'object') Object.keys(PROFILE_DEFAULT.alerts).forEach(function (k) { if (b.alerts[k] !== undefined) next.alerts[k] = Boolean(b.alerts[k]); });
    if (b.pub && typeof b.pub === 'object') {
      const p = b.pub;
      ['headline', 'contactDiscord', 'contactEmail'].forEach(function (k) { if (p[k] !== undefined) next.pub[k] = sanitizeText(p[k], 160); });
      if (p.about !== undefined) next.pub.about = sanitizeText(p.about, 1500);
      if (p.services !== undefined) next.pub.services = sanitizeText(p.services, 1500);
      ['showcase', 'commissionsOpen', 'recruiting', 'showChangelog'].forEach(function (k) { next.pub[k] = flag(p[k], next.pub[k]); });
    }
    if (b.discordWebhook !== undefined && !/^•+/.test(String(b.discordWebhook))) {
      const url = sanitizeText(b.discordWebhook, 300);
      if (url && !N.isValidWebhook(url)) fail(400, 'URL de webhook invalide : elle doit commencer par https://discord.com/api/webhooks/');
      next.discordWebhook = url;
    }
    ctx.store.ownerProfile = next;
    pushAudit(ctx.store, ctx.user.username, 'PROFILE_UPDATE', 'Profil fondateur mis à jour.', ctx.meta);
    ctx.dirty = true;
    return { profile: maskedProfile(ctx.store) };
  }, { ownerOnly: true });

  // ------------------------------------------------------------------ Mes commissions : export comptable

  route('GET', 'adm_commissions/accounting', 'Export comptable CSV des commissions payées (query : year, month facultatif, currency facultatif). Fondateur uniquement.', function (ctx) {
    requireOwner(ctx);
    const year = /^\d{4}$/.test(String(ctx.query.year || '')) ? String(ctx.query.year) : today().slice(0, 4);
    const month = /^(0[1-9]|1[0-2])$/.test(String(ctx.query.month || '')) ? String(ctx.query.month) : '';
    const cur = CURRENCIES.indexOf(ctx.query.currency) !== -1 ? ctx.query.currency : '';
    const prefix = year + (month ? '-' + month : '');
    const def = C.COLLECTIONS.adm_commissions;
    const invoices = arr(ctx.store, 'adm_invoices');
    const rows = arr(ctx.store, 'adm_commissions').map(function (r) { return C.withVirtuals(def, r); }).filter(function (r) {
      if (r.status !== 'paid') return false;
      if (cur && r.currency !== cur) return false;
      return String(r.paidDate || r.updatedAt || '').slice(0, 10).indexOf(prefix) === 0;
    }).sort(function (a, b) { return String(a.paidDate || a.updatedAt) < String(b.paidDate || b.updatedAt) ? -1 : 1; });
    const totals = {};
    const lines = rows.map(function (r) {
      const gross = r.receivedAmount; const net = r.receivedNet; const fee = round2(gross - net);
      const t = totals[r.currency] = totals[r.currency] || { gross: 0, fee: 0, net: 0 };
      t.gross += gross; t.fee += fee; t.net += net;
      const linked = invoices.filter(function (i) { return i.commissionId === r.id && i.kind === 'invoice' && i.status !== 'cancelled'; });
      const inv = linked.find(function (i) { return i.status === 'paid'; }) || linked[0];
      return [String(r.paidDate || r.updatedAt || '').slice(0, 10), r.client, r.title, inv ? inv.number : '', r.currency, gross, r.feePct, fee, net, r.channel || '', r.notes || ''];
    });
    Object.keys(totals).forEach(function (c) { lines.push(['TOTAL', '', '', '', c, round2(totals[c].gross), '', round2(totals[c].fee), round2(totals[c].net), '', '']); });
    return raw('text/csv; charset=utf-8', toCsv(['Date de paiement', 'Client', 'Mission', 'Facture', 'Monnaie', 'Montant brut', 'Frais (%)', 'Frais', 'Net encaissé', 'Canal', 'Notes'], lines), 'encaissements-' + prefix + '.csv');
  }, { ownerOnly: true });

  // ------------------------------------------------------------------ clients

  function clientIndex(store) {
    const comDef = C.COLLECTIONS.adm_commissions; const invDef = C.COLLECTIONS.adm_invoices;
    const idx = {};
    const get = function (name) {
      const key = String(name || '').trim().toLowerCase();
      if (!key) return null;
      return idx[key] = idx[key] || { key: key, name: String(name).trim(), record: null, commissions: [], invoices: [] };
    };
    arr(store, 'adm_clients').forEach(function (c) { const e = get(c.name); if (e) { e.record = c; e.name = c.name; } });
    arr(store, 'adm_commissions').forEach(function (c) { const e = get(c.client); if (e) e.commissions.push(C.withVirtuals(comDef, c)); });
    arr(store, 'adm_invoices').forEach(function (i) { const e = get(i.client); if (e) e.invoices.push(C.withVirtuals(invDef, i)); });
    return idx;
  }
  function clientTotals(e) {
    const t = {};
    const slot = function (cur) { return t[cur] = t[cur] || { received: 0, receivedNet: 0, toCollect: 0, invoiced: 0, invoicePaid: 0, invoiceLate: 0 }; };
    e.commissions.forEach(function (c) { const s = slot(c.currency); s.received += c.receivedAmount; s.receivedNet += c.receivedNet; s.toCollect += c.balance; });
    e.invoices.forEach(function (i) {
      if (i.kind !== 'invoice' || i.status === 'cancelled' || i.status === 'draft') return;
      const s = slot(i.currency); s.invoiced += i.total;
      if (i.status === 'paid') s.invoicePaid += i.total;
      if (i.isLate) s.invoiceLate += i.total;
    });
    Object.keys(t).forEach(function (c) { Object.keys(t[c]).forEach(function (k) { t[c][k] = round2(t[c][k]); }); });
    return t;
  }

  route('GET', 'adm_clients/overview', 'Clients du registre + clients trouvés dans les commissions et factures, avec totaux par monnaie. Fondateur uniquement.', function (ctx) {
    requireOwner(ctx);
    const idx = clientIndex(ctx.store);
    const list = Object.keys(idx).map(function (k) {
      const e = idx[k];
      const last = e.commissions.map(function (c) { return c.updatedAt || c.createdAt; }).concat(e.invoices.map(function (i) { return i.updatedAt || i.createdAt; })).sort().pop() || (e.record && e.record.createdAt) || '';
      return { name: e.name, id: e.record ? e.record.id : null, status: e.record ? e.record.status : '', commissions: e.commissions.length, openCommissions: e.commissions.filter(function (c) { return c.status === 'doing' || c.status === 'delivered'; }).length, invoices: e.invoices.length, totals: clientTotals(e), lastActivity: last };
    }).sort(function (a, b) { return a.lastActivity < b.lastActivity ? 1 : -1; });
    return { clients: list, unregistered: list.filter(function (c) { return !c.id; }).length };
  }, { ownerOnly: true });

  route('GET', 'adm_clients/sheet', 'Fiche d’un client (query : name) : fiche du registre, commissions, documents et totaux par monnaie. Fondateur uniquement.', function (ctx) {
    requireOwner(ctx);
    const key = String(ctx.query.name || '').trim().toLowerCase();
    const e = clientIndex(ctx.store)[key];
    if (!e) fail(404, 'Client introuvable.');
    return {
      sheet: {
        name: e.name, record: e.record ? C.withVirtuals(C.COLLECTIONS.adm_clients, e.record) : null,
        commissions: e.commissions.sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; }),
        invoices: e.invoices.sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; }),
        totals: clientTotals(e)
      }
    };
  }, { ownerOnly: true });

  route('POST', 'adm_clients/sync', 'Crée une fiche dans le registre pour chaque client trouvé dans les commissions et factures. Fondateur uniquement.', function (ctx) {
    requireOwner(ctx);
    const idx = clientIndex(ctx.store);
    const def = C.COLLECTIONS.adm_clients;
    const list = arr(ctx.store, 'adm_clients');
    let n = 0;
    Object.keys(idx).forEach(function (k) {
      const e = idx[k];
      if (e.record || list.length >= 2000) return;
      const com = e.commissions[0];
      const item = C.newItem(def, { name: e.name, status: 'active', channel: com ? com.channel || '' : '', contact: com ? com.contact || '' : '', email: '', address: '', url: '', notes: '', tags: [] }, ctx.user.username);
      list.unshift(item); n++;
    });
    if (n) { pushAudit(ctx.store, ctx.user.username, 'ADM_CREATE', n + ' fiche(s) client créée(s) depuis les commissions et factures.', ctx.meta); ctx.dirty = true; }
    return { created: n };
  }, { ownerOnly: true });

  // ------------------------------------------------------------------ devis & factures

  const INV = C.COLLECTIONS.adm_invoices;
  function findInvoice(ctx, id) {
    const it = arr(ctx.store, 'adm_invoices').find(function (x) { return x.id === id; });
    if (!it) fail(404, 'Document introuvable.');
    return it;
  }
  function addDays(date, n) { const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

  route('GET', 'adm_invoices/summary', 'Synthèse des documents par monnaie : à encaisser, en retard, payé ce mois-ci, devis en attente. Fondateur uniquement.', function (ctx) {
    requireOwner(ctx);
    const month = today().slice(0, 7);
    const by = {};
    arr(ctx.store, 'adm_invoices').map(function (i) { return C.withVirtuals(INV, i); }).forEach(function (i) {
      const b = by[i.currency] = by[i.currency] || { outstanding: 0, outstandingCount: 0, late: 0, lateCount: 0, paidMonth: 0, quotesPending: 0, quotesPendingCount: 0 };
      if (i.kind === 'invoice' && i.status === 'sent') { b.outstanding += i.total; b.outstandingCount++; }
      if (i.isLate) { b.late += i.total; b.lateCount++; }
      if (i.kind === 'invoice' && i.status === 'paid' && String(i.paidDate || i.updatedAt).slice(0, 7) === month) b.paidMonth += i.total;
      if (i.kind === 'quote' && i.status === 'sent') { b.quotesPending += i.total; b.quotesPendingCount++; }
    });
    Object.keys(by).forEach(function (c) { Object.keys(by[c]).forEach(function (k) { by[c][k] = round2(by[c][k]); }); });
    return { summary: by, currencies: Object.keys(by) };
  }, { ownerOnly: true });

  route('POST', 'adm_invoices/from-commission', 'Crée un devis ou une facture à partir d’une commission (body : commissionId, kind = invoice|quote). Fondateur uniquement.', function (ctx) {
    requireOwner(ctx);
    const com = arr(ctx.store, 'adm_commissions').find(function (c) { return c.id === ctx.body.commissionId; });
    if (!com) fail(404, 'Commission introuvable.');
    const kind = ctx.body.kind === 'quote' ? 'quote' : 'invoice';
    const prof = getProfile(ctx.store);
    const v = C.withVirtuals(C.COLLECTIONS.adm_commissions, com);
    const client = arr(ctx.store, 'adm_clients').find(function (c) { return String(c.name).toLowerCase() === String(com.client).toLowerCase(); });
    const issue = today();
    const amount = kind === 'invoice' && v.balance > 0 && com.paidAmount > 0 ? v.balance : (Number(com.amount) || 0);
    const lines = [{ description: com.title + (kind === 'invoice' && v.balance > 0 && com.paidAmount > 0 ? ' (solde après acompte de ' + com.paidAmount + ')' : ''), qty: 1, unitPrice: amount }];
    const values = { kind: kind, client: com.client, clientAddress: client ? client.address || '' : '', status: 'draft', currency: com.currency, issueDate: issue, dueDate: addDays(issue, kind === 'quote' ? 30 : prof.dueDays), paidDate: '', lines: lines, taxRate: prof.defaultTaxRate, notes: '', commissionId: com.id, remindersCount: 0, lastReminderAt: '', number: '' };
    const bad = INV.beforeSave(ctx.store, values, null); if (bad) fail(400, bad);
    const item = C.newItem(INV, values, ctx.user.username);
    arr(ctx.store, 'adm_invoices').unshift(item);
    pushAudit(ctx.store, ctx.user.username, 'ADM_CREATE', (kind === 'quote' ? 'Devis' : 'Facture') + ' ' + values.number + ' créé(e) depuis une commission.', ctx.meta);
    ctx.dirty = true;
    return { item: C.withVirtuals(INV, item) };
  }, { ownerOnly: true });

  route('POST', 'adm_invoices/convert', 'Transforme un devis en facture (body : id). Le devis passe à « accepté ». Fondateur uniquement.', function (ctx) {
    requireOwner(ctx);
    const q = findInvoice(ctx, ctx.body.id);
    if (q.kind !== 'quote') fail(400, 'Seul un devis peut être transformé en facture.');
    const prof = getProfile(ctx.store);
    const issue = today();
    const values = { kind: 'invoice', client: q.client, clientAddress: q.clientAddress, status: 'draft', currency: q.currency, issueDate: issue, dueDate: addDays(issue, prof.dueDays), paidDate: '', lines: JSON.parse(JSON.stringify(q.lines || [])), taxRate: q.taxRate, notes: q.notes, commissionId: q.commissionId, remindersCount: 0, lastReminderAt: '', number: '' };
    const bad = INV.beforeSave(ctx.store, values, null); if (bad) fail(400, bad);
    const item = C.newItem(INV, values, ctx.user.username);
    arr(ctx.store, 'adm_invoices').unshift(item);
    if (q.status === 'draft' || q.status === 'sent') { q.status = 'accepted'; q.updatedAt = new Date().toISOString(); }
    pushAudit(ctx.store, ctx.user.username, 'ADM_CREATE', 'Devis transformé en facture.', ctx.meta);
    ctx.dirty = true;
    return { item: C.withVirtuals(INV, item), quote: C.withVirtuals(INV, q) };
  }, { ownerOnly: true });

  route('POST', 'adm_invoices/remind', 'Enregistre une relance de paiement (body : id). Fondateur uniquement.', function (ctx) {
    requireOwner(ctx);
    const it = findInvoice(ctx, ctx.body.id);
    it.remindersCount = Math.min(99, (Number(it.remindersCount) || 0) + 1);
    it.lastReminderAt = today(); it.updatedAt = new Date().toISOString();
    pushAudit(ctx.store, ctx.user.username, 'ADM_UPDATE', 'Relance de paiement enregistrée.', ctx.meta);
    ctx.dirty = true;
    return { item: C.withVirtuals(INV, it) };
  }, { ownerOnly: true });

  route('POST', 'adm_invoices/mark-paid', 'Marque une facture payée (body : id, date, syncCommission). Fondateur uniquement.', function (ctx) {
    requireOwner(ctx);
    const it = findInvoice(ctx, ctx.body.id);
    if (it.kind !== 'invoice') fail(400, 'Seule une facture peut être marquée payée.');
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(ctx.body.date || '')) ? ctx.body.date : today();
    it.status = 'paid'; it.paidDate = date; it.updatedAt = new Date().toISOString();
    let commission = null;
    if (ctx.body.syncCommission && it.commissionId) {
      const c = arr(ctx.store, 'adm_commissions').find(function (x) { return x.id === it.commissionId; });
      if (c) { c.status = 'paid'; c.paidDate = date; c.updatedAt = new Date().toISOString(); commission = C.withVirtuals(C.COLLECTIONS.adm_commissions, c); }
    }
    pushAudit(ctx.store, ctx.user.username, 'ADM_UPDATE', 'Facture marquée payée.', ctx.meta);
    ctx.dirty = true;
    const total = C.withVirtuals(INV, it).total;
    ctx.after.push(function () { return N.alert(ctx.store, 'payments', '💰 Facture ' + it.number + ' payée par ' + it.client + ' : ' + N.money(total, it.currency)); });
    return { item: C.withVirtuals(INV, it), commission: commission };
  }, { ownerOnly: true });

  function esc(v) { return String(v === undefined || v === null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(n, cur) {
    const v = Number(n) || 0;
    if (cur === 'ROBUX') return Math.round(v).toLocaleString('fr-FR') + '\u00a0R$';
    return v.toLocaleString('fr-FR', { style: 'currency', currency: cur === 'USD' ? 'USD' : 'EUR', currencyDisplay: cur === 'USD' ? 'narrowSymbol' : 'symbol' });
  }
  function frDate(d) { return d ? String(d).split('-').reverse().join('/') : ''; }
  function multi(t) { return esc(t).replace(/\n/g, '<br>'); }

  route('GET', 'adm_invoices/render', 'Page HTML imprimable du document (query : id, print=1 pour lancer l’impression). Fondateur uniquement.', function (ctx) {
    requireOwner(ctx);
    const it = C.withVirtuals(INV, findInvoice(ctx, ctx.query.id));
    const p = getProfile(ctx.store);
    const quote = it.kind === 'quote';
    const issuer = esc(p.legalName || (ctx.store.settings && ctx.store.settings.studioName) || 'AstroGames Studio');
    const rows = (it.lines || []).map(function (l) {
      return '<tr><td>' + esc(l.description) + '</td><td class="n">' + esc(String(l.qty).replace('.', ',')) + '</td><td class="n">' + esc(fmt(l.unitPrice, it.currency)) + '</td><td class="n">' + esc(fmt(l.qty * l.unitPrice, it.currency)) + '</td></tr>';
    }).join('') || '<tr><td colspan="4" class="muted">Aucune ligne.</td></tr>';
    const state = it.status === 'paid' ? 'PAYÉE' : it.status === 'cancelled' ? 'ANNULÉ' : it.status === 'accepted' ? 'ACCEPTÉ' : it.status === 'refused' ? 'REFUSÉ' : it.status === 'draft' ? 'BROUILLON' : '';
    const html = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc((quote ? 'Devis ' : 'Facture ') + it.number) + '</title><style>' +
      '*{box-sizing:border-box}body{font:14px/1.5 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1c1b22;margin:0;background:#f3f2f7}.bar{position:sticky;top:0;background:#1c1b22;color:#fff;padding:10px 16px;display:flex;gap:12px;align-items:center;justify-content:space-between}.bar button{background:#6d5efc;border:0;color:#fff;padding:8px 14px;border-radius:8px;font:inherit;cursor:pointer}' +
      '.page{max-width:820px;margin:24px auto;background:#fff;padding:48px;border-radius:6px;box-shadow:0 2px 18px rgba(0,0,0,.08);position:relative}h1{margin:0;font-size:26px;letter-spacing:.02em}.top{display:flex;justify-content:space-between;gap:24px;flex-wrap:wrap}.muted{color:#6b6877}.stamp{position:absolute;right:48px;top:112px;border:3px solid #2e9e6b;color:#2e9e6b;padding:2px 12px;font-weight:700;transform:rotate(-8deg);border-radius:6px;letter-spacing:.1em;opacity:.85}.stamp.x{border-color:#c0392b;color:#c0392b}.stamp.d{border-color:#999;color:#999}' +
      '.cols{display:flex;gap:32px;margin:32px 0;flex-wrap:wrap}.cols>div{flex:1;min-width:220px}.label{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#6b6877;margin-bottom:4px}table{width:100%;border-collapse:collapse;margin-top:8px}th{text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#6b6877;border-bottom:2px solid #1c1b22;padding:8px 6px}td{padding:10px 6px;border-bottom:1px solid #e6e4ee;vertical-align:top}.n{text-align:right;white-space:nowrap}' +
      '.tot{margin-left:auto;width:290px;margin-top:16px}.tot div{display:flex;justify-content:space-between;padding:4px 0}.tot .g{border-top:2px solid #1c1b22;margin-top:6px;padding-top:8px;font-size:17px;font-weight:700}.note{margin-top:28px;font-size:13px}@media print{body{background:#fff}.bar{display:none}.page{margin:0;box-shadow:none;max-width:none;padding:0}@page{margin:16mm}}</style></head><body>' +
      '<div class="bar"><span>' + esc((quote ? 'Devis ' : 'Facture ') + it.number) + '</span><button onclick="window.print()">Imprimer / Enregistrer en PDF</button></div>' +
      '<div class="page">' + (state ? '<div class="stamp' + (it.status === 'paid' || it.status === 'accepted' ? '' : it.status === 'draft' ? ' d' : ' x') + '">' + state + '</div>' : '') +
      '<div class="top"><div><h1>' + (quote ? 'DEVIS' : 'FACTURE') + '</h1><div class="muted">N° ' + esc(it.number) + '</div></div><div style="text-align:right"><strong>' + issuer + '</strong>' +
      (p.address ? '<div class="muted">' + multi(p.address) + '</div>' : '') + (p.email ? '<div class="muted">' + esc(p.email) + '</div>' : '') + (p.phone ? '<div class="muted">' + esc(p.phone) + '</div>' : '') + (p.taxId ? '<div class="muted">' + esc(p.taxId) + '</div>' : '') + '</div></div>' +
      '<div class="cols"><div><div class="label">Facturé à</div><strong>' + esc(it.client) + '</strong>' + (it.clientAddress ? '<div class="muted">' + multi(it.clientAddress) + '</div>' : '') + '</div>' +
      '<div><div class="label">Détails</div><div>Émis le <strong>' + esc(frDate(it.issueDate)) + '</strong></div>' + (it.dueDate ? '<div>' + (quote ? 'Valable jusqu’au ' : 'Échéance : ') + '<strong>' + esc(frDate(it.dueDate)) + '</strong></div>' : '') + (it.status === 'paid' && it.paidDate ? '<div>Payée le <strong>' + esc(frDate(it.paidDate)) + '</strong></div>' : '') + '</div></div>' +
      '<table><thead><tr><th>Description</th><th class="n">Qté</th><th class="n">Prix unitaire</th><th class="n">Total</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="tot"><div><span>Sous-total</span><span>' + esc(fmt(it.subtotal, it.currency)) + '</span></div>' + (it.taxRate ? '<div><span>Taxe (' + esc(String(it.taxRate).replace('.', ',')) + ' %)</span><span>' + esc(fmt(it.taxAmount, it.currency)) + '</span></div>' : '') + '<div class="g"><span>' + (quote ? 'Total du devis' : 'Total à payer') + '</span><span>' + esc(fmt(it.total, it.currency)) + '</span></div></div>' +
      (it.notes ? '<div class="note">' + multi(it.notes) + '</div>' : '') +
      (!quote && (p.paymentTerms || p.iban) ? '<div class="note"><div class="label">Paiement</div>' + (p.paymentTerms ? multi(p.paymentTerms) : '') + (p.iban ? '<div>IBAN / coordonnées : <strong>' + esc(p.iban) + '</strong></div>' : '') + '</div>' : '') +
      (p.invoiceFooter ? '<div class="note muted">' + multi(p.invoiceFooter) + '</div>' : '') +
      '</div>' + (ctx.query.print === '1' ? '<script>window.addEventListener("load",function(){setTimeout(function(){window.print()},300)})</script>' : '') + '</body></html>';
    return raw('text/html; charset=utf-8', html, (quote ? 'devis-' : 'facture-') + String(it.number).replace(/[^\w.-]/g, '_') + '.html', { inline: true });
  }, { ownerOnly: true });

  // ------------------------------------------------------------------ paies

  function activeShares(store) {
    return arr(store, 'users').filter(function (u) { return u.active !== false && Number(u.splitPercent) > 0; })
      .map(function (u) { return { person: u.displayName || u.username, pct: Number(u.splitPercent) || 0 }; });
  }
  route('GET', 'payouts/shares', 'Parts par défaut des membres (champ « part » des comptes). Fondateur uniquement.', function (ctx) {
    requireOwner(ctx);
    return { shares: activeShares(ctx.store) };
  }, { ownerOnly: true });

  route('POST', 'payouts/preview', 'Calcule la répartition des revenus Robux (body : from, to, gameId, studioPct, netRobux, shares[], normalize). Fondateur uniquement.', function (ctx) {
    requireOwner(ctx);
    const b = ctx.body || {};
    const from = /^\d{4}-\d{2}-\d{2}$/.test(String(b.from || '')) ? b.from : '0000-00-00';
    const to = /^\d{4}-\d{2}-\d{2}$/.test(String(b.to || '')) ? b.to : '9999-99-99';
    const entries = arr(ctx.store, 'revenues').filter(function (r) { return r.date >= from && r.date <= to && (!b.gameId || r.gameId === b.gameId); });
    const grossTotal = entries.reduce(function (s, r) { return s + (Number(r.grossRobux) || 0); }, 0);
    const entriesNet = entries.reduce(function (s, r) { return s + (Number(r.netRobux) || 0); }, 0);
    const override = b.netRobux !== undefined && b.netRobux !== '' && b.netRobux !== null;
    const netTotal = override ? Math.max(0, Math.round(Number(b.netRobux) || 0)) : entriesNet;
    const studioPct = Math.min(100, Math.max(0, Number(b.studioPct) || 0));
    const studioAmount = Math.round(netTotal * studioPct / 100);
    const distributable = netTotal - studioAmount;
    const shares = (Array.isArray(b.shares) && b.shares.length ? b.shares : activeShares(ctx.store)).slice(0, 40)
      .map(function (s) { return { person: sanitizeText(s.person, 80), pct: Math.max(0, Math.min(100, Number(s.pct) || 0)) }; })
      .filter(function (s) { return s.person && s.pct > 0; });
    const sumPct = round2(shares.reduce(function (s, x) { return s + x.pct; }, 0));
    const warnings = [];
    const scaled = Boolean(b.normalize) || sumPct > 100;
    if (sumPct > 100 && !b.normalize) warnings.push('Les parts dépassent 100 % (' + sumPct + ' %) : elles ont été ramenées proportionnellement à 100 %.');
    if (sumPct < 100 && !b.normalize && shares.length) warnings.push(round2(100 - sumPct) + ' % de la part distribuable reste non attribué.');
    if (!shares.length) warnings.push('Aucune part définie : renseigne les parts ou le champ « part » des comptes.');
    if (override && entries.length && netTotal !== entriesNet) warnings.push('Le montant net saisi (' + netTotal + ' R$) diffère des revenus enregistrés sur la période (' + entriesNet + ' R$).');
    if (!entries.length && !override) warnings.push('Aucun revenu enregistré sur cette période.');
    // Arrondi « plus grand reste » : la somme des lignes est exactement le montant réparti.
    const base = scaled ? sumPct : 100;
    const target = (scaled || sumPct >= 100) ? distributable : Math.round(distributable * sumPct / 100);
    const lines = shares.map(function (s) { const exact = base ? distributable * s.pct / base : 0; return { person: s.person, pct: s.pct, amount: Math.floor(exact), rest: exact - Math.floor(exact) }; });
    let left = target - lines.reduce(function (s, l) { return s + l.amount; }, 0);
    lines.slice().sort(function (x, y) { return y.rest - x.rest; }).forEach(function (l) { if (left > 0) { l.amount++; left--; } });
    const allocated = lines.reduce(function (s, l) { return s + l.amount; }, 0);
    const byGame = {};
    entries.forEach(function (r) { const k = r.gameTitle || 'Studio général'; byGame[k] = (byGame[k] || 0) + (Number(r.netRobux) || 0); });
    return {
      preview: {
        from: b.from || '', to: b.to || '', entries: entries.length, grossTotal: grossTotal, netTotal: netTotal, studioPct: studioPct, studioAmount: studioAmount,
        distributable: distributable, sumPct: sumPct, lines: lines.map(function (l) { return { person: l.person, pct: l.pct, amount: l.amount }; }),
        allocated: allocated, unallocated: distributable - allocated, warnings: warnings,
        byGame: Object.keys(byGame).map(function (k) { return { game: k, net: byGame[k] }; }).sort(function (a, c) { return c.net - a.net; })
      }
    };
  }, { ownerOnly: true });

  // ------------------------------------------------------------------ Discord, résumé, tâche quotidienne, sauvegardes

  route('POST', 'alerts/test', 'Envoie un message de test sur le webhook Discord configuré. Fondateur uniquement.', async function (ctx) {
    requireOwner(ctx);
    const r = await N.sendPayload(ctx.store, { content: '✅ Test réussi : les alertes du portail AstroGames Studio arriveront ici.' });
    if (!r.ok) fail(400, r.error);
    return { message: 'Message de test envoyé.' };
  }, { ownerOnly: true });

  route('GET', 'digest', 'Résumé de la semaine (chiffres, retards, sécurité). Fondateur uniquement.', function (ctx) {
    requireOwner(ctx);
    return { digest: N.buildDigest(ctx.store) };
  }, { ownerOnly: true });

  route('POST', 'digest/send', 'Envoie le résumé de la semaine sur Discord. Fondateur uniquement.', async function (ctx) {
    requireOwner(ctx);
    const r = await N.sendDigest(ctx.store);
    if (!r.ok) fail(400, r.error);
    return { message: 'Résumé envoyé sur Discord.', digest: r.digest };
  }, { ownerOnly: true });

  route('GET', 'admin/backups', 'Sauvegardes tournantes (7 jours + manuelle) et état de la tâche quotidienne. Fondateur uniquement.', function (ctx) {
    requireOwner(ctx);
    const meta = ctx.store.backups || {};
    return { slots: require('./store').BACKUP_SLOTS.map(function (s) { return Object.assign({ slot: s }, meta[s] || null); }), cron: ctx.store.cronState || {}, cronSecret: Boolean(process.env.CRON_SECRET) };
  }, { ownerOnly: true });

  route('POST', 'admin/backups/run', 'Crée la sauvegarde manuelle maintenant. Fondateur uniquement.', async function (ctx) {
    requireOwner(ctx);
    const m = await K.runBackup(ctx.store, 'manual', ctx.user.username);
    pushAudit(ctx.store, ctx.user.username, 'BACKUP', 'Sauvegarde manuelle créée.', ctx.meta);
    ctx.dirty = true;
    return { backup: m };
  }, { ownerOnly: true });

  route('GET', 'admin/backups/download', 'Télécharge une sauvegarde JSON (query : slot). Fondateur uniquement.', async function (ctx) {
    requireOwner(ctx);
    const slot = String(ctx.query.slot || 'manual');
    if (require('./store').BACKUP_SLOTS.indexOf(slot) === -1) fail(400, 'Emplacement inconnu.');
    const snap = await require('./store').backupRead(slot);
    if (!snap) fail(404, 'Cette sauvegarde n’existe pas encore.');
    return raw('application/json; charset=utf-8', JSON.stringify(snap, null, 2), 'sauvegarde-' + slot + '.json');
  }, { ownerOnly: true });

  route('POST', 'admin/backups/restore', 'Restaure une sauvegarde (body : slot, confirm = "RESTAURER"). Comptes, sessions et journal sont conservés. Fondateur uniquement.', async function (ctx) {
    requireOwner(ctx);
    const slot = String(ctx.body.slot || '');
    if (require('./store').BACKUP_SLOTS.indexOf(slot) === -1) fail(400, 'Emplacement inconnu.');
    if (ctx.body.confirm !== 'RESTAURER') fail(400, 'Confirmation manquante : tape RESTAURER.');
    // On vérifie d'abord que la sauvegarde visée existe, avant de toucher à la copie « manuelle ».
    const target = await require('./store').backupRead(slot);
    if (!target || typeof target !== 'object' || Array.isArray(target)) fail(404, 'Cette sauvegarde n’existe pas encore.');
    if (slot !== 'manual') { try { await K.runBackup(ctx.store, 'manual', 'Avant restauration'); } catch (_) {} }
    let out;
    try { out = await K.restoreSlot(ctx.store, slot); } catch (err) { fail(400, err.message); }
    pushAudit(ctx.store, ctx.user.username, 'BACKUP_RESTORE', 'Restauration depuis la sauvegarde « ' + slot + ' ».', ctx.meta);
    ctx.dirty = true;
    return { message: 'Sauvegarde restaurée.', restoredKeys: out.restoredKeys };
  }, { ownerOnly: true });

  route('POST', 'system/cron/run', 'Lance la tâche quotidienne maintenant (sauvegarde, stats Roblox, alertes) ; body : digest = true pour envoyer aussi le résumé. Fondateur uniquement.', async function (ctx) {
    requireOwner(ctx);
    const out = await K.runDaily(ctx.store, { force: true, digest: Boolean(ctx.body.digest), by: ctx.user.username });
    ctx.dirty = true;
    return { result: out };
  }, { ownerOnly: true });

  route('GET', 'system/cron', 'Tâche quotidienne appelée par Vercel Cron (exige CRON_SECRET s’il est défini).', async function (ctx) {
    const secret = process.env.CRON_SECRET;
    if (secret && String(ctx.req.headers.authorization || '') !== 'Bearer ' + secret) fail(401, 'Non autorisé.');
    const out = await K.runDaily(ctx.store, {});
    ctx.dirty = true;
    return { result: out };
  }, { public: true });

  // ------------------------------------------------------------------ statistiques Roblox & temps passé (équipe)

  route('GET', 'stats/games', 'Tendances des jeux : instantanés quotidiens (joueurs en ligne, visites, favoris, votes).', function (ctx) {
    return { stats: G.trends(ctx.store) };
  }, { team: true, perm: 'games' });

  route('POST', 'stats/games/snapshot', 'Prend un instantané des jeux suivis maintenant (administrateurs).', async function (ctx) {
    const r = await G.snapshot(ctx.store);
    ctx.dirty = true;
    return { result: r, stats: G.trends(ctx.store) };
  });

  route('GET', 'adm_timelog/summary', 'Synthèse du temps passé : semaine, mois, par personne et par projet, 14 derniers jours.', function (ctx) {
    const rows = arr(ctx.store, 'adm_timelog');
    const t0 = today();
    const d = new Date(t0 + 'T12:00:00Z'); const dow = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - dow);
    const weekStart = d.toISOString().slice(0, 10);
    const monthPrefix = t0.slice(0, 7);
    const me = [String(ctx.user.displayName || '').toLowerCase(), String(ctx.user.username || '').toLowerCase()];
    const pack = function (list) {
      const byPerson = {}; const byProject = {}; let hours = 0; let billable = 0;
      list.forEach(function (r) {
        const h = Number(r.hours) || 0; hours += h; if (r.billable) billable += h;
        byPerson[r.person || '—'] = (byPerson[r.person || '—'] || 0) + h;
        byProject[r.project || '—'] = (byProject[r.project || '—'] || 0) + h;
      });
      const rank = function (m) { return Object.keys(m).map(function (k) { return { name: k, hours: round2(m[k]) }; }).sort(function (a, b) { return b.hours - a.hours; }).slice(0, 8); };
      return { hours: round2(hours), billable: round2(billable), entries: list.length, byPerson: rank(byPerson), byProject: rank(byProject) };
    };
    const week = rows.filter(function (r) { return r.date >= weekStart && r.date <= t0; });
    const month = rows.filter(function (r) { return String(r.date).slice(0, 7) === monthPrefix; });
    const mine = function (list) { return round2(list.filter(function (r) { return me.indexOf(String(r.person || '').toLowerCase()) !== -1; }).reduce(function (s, r) { return s + (Number(r.hours) || 0); }, 0)); };
    const days = [];
    for (let i = 13; i >= 0; i--) {
      const x = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      days.push({ date: x, hours: round2(rows.filter(function (r) { return r.date === x; }).reduce(function (s, r) { return s + (Number(r.hours) || 0); }, 0)) });
    }
    return { summary: { weekStart: weekStart, week: pack(week), month: pack(month), mine: { week: mine(week), month: mine(month) }, days: days } };
  }, { team: true });

  // ------------------------------------------------------------------ vitrine : icône Roblox

  route('GET', 'portfolio/roblox-icon', 'Icône d’un jeu Roblox (query : universeId ou placeId) pour le logo de la vitrine.', async function (ctx) {
    let id = String(ctx.query.universeId || '').trim();
    if (!id && ctx.query.placeId) id = (await resolveUniverseId(String(ctx.query.placeId).trim())).universeId;
    if (!isDigits(id)) fail(400, 'Universe ID ou Place ID invalide (chiffres uniquement).');
    const map = await getGameIcons([id], '256x256');
    if (!map[id]) fail(404, 'Aucune icône trouvée pour ce jeu.');
    return { universeId: id, url: map[id] };
  });

  // ------------------------------------------------------------------ vitrine publique & formulaires

  function pubSettings(store) { return getProfile(store).pub; }
  function httpsOnly(u) { return /^https:\/\//i.test(String(u || '')) ? String(u) : ''; }

  route('GET', 'public/portfolio', 'Données du site public (le bandeau est toujours renvoyé ; jeux, logiciels et formulaires seulement si la vitrine est affichée). Les jeux « En ligne » de Jeux & Stats y apparaissent automatiquement.', async function (ctx) {
    const pub = pubSettings(ctx.store);
    const studioName = (ctx.store.settings && ctx.store.settings.studioName) || 'AstroGames Studio';
    if (!pub.showcase) return { enabled: false, studioName: studioName, headline: pub.headline, about: pub.about, items: [], changelog: [] };
    const items = arr(ctx.store, 'adm_portfolio').filter(function (x) { return x.public; })
      .sort(function (a, b) { return (Number(a.order) || 0) - (Number(b.order) || 0) || (a.createdAt < b.createdAt ? 1 : -1); })
      .map(function (x) {
        const v = C.withVirtuals(C.COLLECTIONS.adm_portfolio, x);
        return { id: x.id, title: x.title, kind: x.kind, description: x.description, url: x.url, downloadUrl: x.downloadUrl, imageUrl: httpsOnly(x.imageUrl), logo: x.logoData ? v.logoSrc : httpsOnly(x.logoUrl), platform: x.platform, version: x.version, tags: x.tags || [] };
      });
    // Jeux « En ligne » de Jeux & Stats : affichés automatiquement, sauf si une fiche de la vitrine porte déjà le même nom ou le même jeu.
    const known = {}; const knownIds = {};
    arr(ctx.store, 'adm_portfolio').forEach(function (x) { known[String(x.title || '').trim().toLowerCase()] = true; if (x.universeId) knownIds[String(x.universeId)] = true; });
    const auto = (Array.isArray(ctx.store.games) ? ctx.store.games : []).filter(function (g) {
      return g && g.status === 'live' && String(g.title || '').trim() && !known[String(g.title).trim().toLowerCase()] && !(g.universeId && knownIds[String(g.universeId)]);
    });
    let icons = {};
    const uids = auto.map(function (g) { return g.universeId; }).filter(isDigits);
    if (uids.length) {
      try { icons = await Promise.race([getGameIcons(uids, '256x256'), new Promise(function (r) { setTimeout(function () { r({}); }, 2500); })]) || {}; } catch (_) { icons = {}; }
    }
    auto.forEach(function (g) {
      const genre = g.genre && g.genre !== 'All' ? String(g.genre) : '';
      items.push({ id: 'game-' + g.id, title: g.title, kind: 'game', description: g.subtitle || '', url: isDigits(g.placeId) ? 'https://www.roblox.com/games/' + g.placeId : '', downloadUrl: '', imageUrl: '', logo: httpsOnly(icons[String(g.universeId)]), platform: 'Roblox', version: '', tags: genre ? [genre] : [] });
    });
    const changelog = pub.showChangelog ? arr(ctx.store, 'adm_changelog').filter(function (x) { return x.public; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; }).slice(0, 8)
      .map(function (x) { return { title: x.title, game: x.game, version: x.version, date: x.date, kind: x.kind, notes: String(x.notes || '').slice(0, 400) }; }) : [];
    return { enabled: true, studioName: studioName, headline: pub.headline, about: pub.about, services: pub.services, contactDiscord: pub.contactDiscord, contactEmail: pub.contactEmail, commissionsOpen: pub.commissionsOpen, recruiting: pub.recruiting, items: items, changelog: changelog };
  }, { public: true });

  route('GET', 'public/logo', 'Logo d’une réalisation (query : id).', function (ctx) {
    const it = arr(ctx.store, 'adm_portfolio').find(function (x) { return x.id === String(ctx.query.id || ''); });
    const m = it && /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(it.logoData || '');
    if (!m) fail(404, 'Logo introuvable.');
    return raw(m[1], Buffer.from(m[2], 'base64'), 'logo', { inline: true, cacheControl: 'public, max-age=86400' });
  }, { public: true });

  // Limitation des formulaires publics : par adresse (hachée) et globale par jour.
  function limited(store, key, max, windowMs) {
    if (!store.publicRate || typeof store.publicRate !== 'object') store.publicRate = {};
    const now = Date.now();
    const keys = Object.keys(store.publicRate);
    if (keys.length > 300) keys.forEach(function (k) { store.publicRate[k] = store.publicRate[k].filter(function (t) { return now - t < 86400000; }); if (!store.publicRate[k].length) delete store.publicRate[k]; });
    const list = (store.publicRate[key] || []).filter(function (t) { return now - t < windowMs; });
    if (list.length >= max) return true;
    list.push(now); store.publicRate[key] = list;
    return false;
  }
  // Champ piège : un robot le remplit, un visiteur ne le voit pas.
  function honeypot(ctx) { if ((ctx.body || {}).website) fail(400, 'Envoi refusé.'); }
  // À appeler une fois la demande validée : seules les demandes acceptées comptent dans la limite.
  function rateLimit(ctx, kind) {
    const h = crypto.createHash('sha256').update(String(ctx.ip) + '|ag').digest('hex').slice(0, 16);
    if (limited(ctx.store, kind + ':' + h, 3, 3600000) || limited(ctx.store, 'global:' + today(), 40, 86400000)) fail(429, 'Trop de demandes pour le moment. Réessaie plus tard.');
    ctx.dirty = true;
  }
  function cleanMsg(t, min, label) {
    const s = sanitizeText(t, 2000);
    if (s.length < min) fail(400, label + ' : au moins ' + min + ' caractères.');
    if ((s.match(/https?:\/\//gi) || []).length > 4) fail(400, 'Trop de liens dans le message.');
    return s;
  }

  route('POST', 'public/quote', 'Formulaire public « Demander une commission » (crée un prospect). Limité à 3 envois par heure et par visiteur.', function (ctx) {
    const pub = pubSettings(ctx.store);
    if (!pub.showcase || !pub.commissionsOpen) fail(403, 'Les demandes ne sont pas ouvertes pour le moment.');
    honeypot(ctx);
    const b = ctx.body || {};
    const name = sanitizeText(b.name, 80); if (name.length < 2) fail(400, 'Indique ton nom ou pseudo.');
    const contact = sanitizeText(b.contact, 160); if (contact.length < 3) fail(400, 'Indique comment te recontacter (Discord, e-mail…).');
    const message = cleanMsg(b.message, 15, 'Message');
    const budget = Math.min(1e9, Math.max(0, Number(b.budget) || 0));
    const currency = CURRENCIES.indexOf(b.currency) !== -1 ? b.currency : 'ROBUX';
    const def = C.COLLECTIONS.adm_commissions;
    const list = arr(ctx.store, 'adm_commissions');
    if (list.length >= 2000) fail(503, 'Les demandes sont momentanément fermées.');
    const v = C.validate(def, { title: 'Demande : ' + message.replace(/\s+/g, ' ').slice(0, 70), client: name, kind: 'other', status: 'lead', currency: currency, amount: budget, channel: 'Site web', contact: contact, description: message, tags: ['demande-site'] }, 'create');
    if (v.error) fail(400, v.error);
    rateLimit(ctx, 'quote');
    const item = C.newItem(def, v.values, 'Formulaire public');
    list.unshift(item);
    ctx.after.push(function () { return N.alert(ctx.store, 'quotes', '📩 Nouvelle demande de commission de **' + name + '** (' + contact + ')' + (budget ? ' — budget ' + N.money(budget, currency) : '')); });
    return { message: 'Merci ! Ta demande a bien été envoyée, je te réponds très vite.' };
  }, { public: true });

  route('POST', 'public/apply', 'Formulaire public de candidature (crée une candidature). Limité à 3 envois par heure et par visiteur.', function (ctx) {
    const pub = pubSettings(ctx.store);
    if (!pub.showcase || !pub.recruiting) fail(403, 'Les candidatures ne sont pas ouvertes pour le moment.');
    honeypot(ctx);
    const b = ctx.body || {};
    const name = sanitizeText(b.name, 80); if (name.length < 2) fail(400, 'Indique ton nom ou pseudo.');
    const contact = sanitizeText(b.contact, 160); if (contact.length < 3) fail(400, 'Indique comment te recontacter (Discord, Roblox…).');
    const message = cleanMsg(b.message, 20, 'Présentation');
    const def = C.COLLECTIONS.adm_applications;
    const list = arr(ctx.store, 'adm_applications');
    if (list.length >= 2000) fail(503, 'Les candidatures sont momentanément fermées.');
    const v = C.validate(def, { name: name, role: b.role, status: 'new', contact: contact, url: b.url, source: 'site', experience: message }, 'create');
    if (v.error) fail(400, v.error);
    rateLimit(ctx, 'apply');
    list.unshift(C.newItem(def, v.values, 'Formulaire public'));
    ctx.after.push(function () { return N.alert(ctx.store, 'applications', '🧑‍💻 Nouvelle candidature : **' + name + '** (' + contact + ')'); });
    return { message: 'Merci ! Ta candidature a bien été envoyée.' };
  }, { public: true });
};
