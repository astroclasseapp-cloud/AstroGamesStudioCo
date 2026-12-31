'use strict';

// Synthèse des « Mes commissions » : missions de développeur payées par des clients (revenus personnels du fondateur).
// Les montants de monnaies différentes ne sont jamais additionnés : tout est calculé monnaie par monnaie.

const { COLLECTIONS, withVirtuals, today, round2 } = require('./collections');

const CURRENCIES = ['ROBUX', 'EUR', 'USD'];
const NAME = 'adm_commissions';

function blank() {
  return {
    count: 0, pipeline: 0, pipelineCount: 0, active: 0, activeCount: 0, toCollect: 0, toCollectCount: 0,
    received: 0, receivedNet: 0, deposits: 0, paidCount: 0, avgTicket: 0, thisMonthNet: 0, yearNet: 0,
    lateCount: 0, lateAmount: 0, series: [], topClients: []
  };
}

function lastMonths(n, from) {
  const out = [];
  const d = new Date(from + 'T00:00:00Z');
  d.setUTCDate(1);
  for (let i = n - 1; i >= 0; i--) {
    const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1));
    out.push(m.toISOString().slice(0, 7));
  }
  return out;
}

function summary(store) {
  const def = COLLECTIONS[NAME];
  const rows = (Array.isArray(store[NAME]) ? store[NAME] : []).map(function (r) { return withVirtuals(def, r); });
  const t0 = today();
  const months = lastMonths(12, t0);
  const by = {};
  const statusCounts = {};
  const clients = {};

  rows.forEach(function (it) {
    const cur = CURRENCIES.indexOf(it.currency) !== -1 ? it.currency : 'ROBUX';
    if (!by[cur]) {
      by[cur] = blank();
      by[cur].series = months.map(function (m) { return { month: m, net: 0, gross: 0, count: 0 }; });
    }
    const b = by[cur];
    const amount = Number(it.amount) || 0;
    statusCounts[it.status] = (statusCounts[it.status] || 0) + 1;
    b.count++;

    if (it.status === 'lead' || it.status === 'quote') { b.pipeline += amount; b.pipelineCount++; }
    if (it.status === 'doing') { b.active += amount; b.activeCount++; }
    if (it.balance > 0) { b.toCollect += it.balance; b.toCollectCount++; }
    if (it.isLate) { b.lateCount++; b.lateAmount += it.balance; }

    if (it.receivedAmount > 0) {
      b.received += it.receivedAmount;
      b.receivedNet += it.receivedNet;
      if (it.status !== 'paid') b.deposits += it.receivedAmount;
      const key = cur + '|' + String(it.client || '').trim().toLowerCase();
      const c = clients[key] || (clients[key] = { currency: cur, client: String(it.client || '').trim() || '—', count: 0, received: 0, net: 0 });
      c.count++; c.received += it.receivedAmount; c.net += it.receivedNet;
    }

    if (it.status === 'paid') {
      b.paidCount++;
      const date = String(it.paidDate || it.updatedAt || it.createdAt || '').slice(0, 10);
      const slot = b.series.filter(function (s) { return s.month === date.slice(0, 7); })[0];
      if (slot) { slot.net += it.receivedNet; slot.gross += it.receivedAmount; slot.count++; }
      if (date.slice(0, 7) === t0.slice(0, 7)) b.thisMonthNet += it.receivedNet;
      if (date.slice(0, 4) === t0.slice(0, 4)) b.yearNet += it.receivedNet;
    }
  });

  Object.keys(by).forEach(function (cur) {
    const b = by[cur];
    const paidGross = b.series.reduce(function (s, x) { return s + x.gross; }, 0);
    b.avgTicket = b.paidCount ? round2(paidGross / Math.max(1, b.series.reduce(function (s, x) { return s + x.count; }, 0))) : 0;
    ['pipeline', 'active', 'toCollect', 'received', 'receivedNet', 'deposits', 'thisMonthNet', 'yearNet', 'lateAmount'].forEach(function (k) { b[k] = round2(b[k]); });
    b.series.forEach(function (s) { s.net = round2(s.net); s.gross = round2(s.gross); });
    b.topClients = Object.keys(clients).map(function (k) { return clients[k]; })
      .filter(function (c) { return c.currency === cur; })
      .sort(function (a, c) { return c.net - a.net || c.count - a.count; })
      .slice(0, 5)
      .map(function (c) { return { client: c.client, count: c.count, received: round2(c.received), net: round2(c.net) }; });
  });

  const currencies = Object.keys(by).sort(function (a, c) { return by[c].count - by[a].count || CURRENCIES.indexOf(a) - CURRENCIES.indexOf(c); });
  return {
    total: rows.length,
    open: rows.filter(function (r) { return r.status === 'doing' || r.status === 'delivered'; }).length,
    late: rows.filter(function (r) { return r.isLate; }).length,
    statusCounts: statusCounts,
    currencies: currencies,
    byCurrency: by,
    months: months
  };
}

module.exports = { summary };
