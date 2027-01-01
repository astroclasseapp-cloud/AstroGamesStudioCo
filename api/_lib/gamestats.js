'use strict';

// Statistiques avancées des jeux Roblox : un instantané par jour (joueurs en ligne, visites, favoris, votes)
// conservé dans le store, pour tracer les tendances. L'API publique de Roblox ne fournit pas la rétention
// (réservée au tableau de bord créateur) : elle n'est donc pas calculée ici.

const { robloxFetch, isDigits } = require('./roblox');
const { today, round2 } = require('./collections');

const hooks = { robloxFetch: robloxFetch }; // remplaçable dans les tests
const MAX_ENTRIES = 8000;

function trackedGames(store) {
  const out = {};
  (Array.isArray(store.games) ? store.games : []).forEach(function (g) {
    if (g && isDigits(g.universeId)) out[String(g.universeId)] = String(g.title || 'Jeu ' + g.universeId);
  });
  (Array.isArray(store.adm_pipeline) ? store.adm_pipeline : []).forEach(function (p) {
    if (p && isDigits(p.universeId) && !out[String(p.universeId)]) out[String(p.universeId)] = String(p.title || 'Jeu ' + p.universeId);
  });
  return out;
}

async function snapshot(store) {
  const tracked = trackedGames(store);
  const ids = Object.keys(tracked).slice(0, 30);
  if (!ids.length) return { taken: 0, errors: [], note: 'Aucun jeu avec un Universe ID à suivre (ajoute-le dans « Jeux » ou « Pipeline de jeux »).' };
  const errors = [];
  let info = []; let votes = [];
  try { info = ((await hooks.robloxFetch('https://games.roblox.com/v1/games?universeIds=' + ids.join(','), { ttlMs: 0, skipCache: true })).data || {}).data || []; } catch (err) { errors.push('Infos jeux : ' + err.message); }
  try { votes = ((await hooks.robloxFetch('https://games.roblox.com/v1/games/votes?universeIds=' + ids.join(','), { ttlMs: 0, skipCache: true })).data || {}).data || []; } catch (err) { errors.push('Votes : ' + err.message); }
  const voteMap = {};
  votes.forEach(function (v) { voteMap[String(v.id)] = v; });
  if (!Array.isArray(store.gameStats)) store.gameStats = [];
  const d = today();
  let taken = 0;
  info.forEach(function (g) {
    const id = String(g.id);
    if (!tracked[id]) return;
    const v = voteMap[id] || {};
    const entry = { date: d, universeId: id, name: tracked[id], playing: Number(g.playing) || 0, visits: Number(g.visits) || 0, favorites: Number(g.favoritedCount) || 0, up: Number(v.upVotes) || 0, down: Number(v.downVotes) || 0 };
    store.gameStats = store.gameStats.filter(function (x) { return !(x.date === d && x.universeId === id); });
    store.gameStats.push(entry);
    taken++;
  });
  if (store.gameStats.length > MAX_ENTRIES) store.gameStats = store.gameStats.slice(-MAX_ENTRIES);
  return { taken: taken, errors: errors };
}

function daysApart(a, b) { return Math.max(1, Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000)); }

function trends(store) {
  const by = {};
  (Array.isArray(store.gameStats) ? store.gameStats : []).forEach(function (e) { (by[e.universeId] = by[e.universeId] || []).push(e); });
  const tracked = trackedGames(store);
  const games = Object.keys(by).map(function (id) {
    const series = by[id].slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).slice(-120);
    const last = series[series.length - 1];
    const prev = series.length > 1 ? series[series.length - 2] : null;
    const weekRef = series.filter(function (x) { return daysApart(x.date, last.date) >= 7 && x.date < last.date; }).pop() || series[0];
    const total = last.up + last.down;
    const peak = series.reduce(function (m, x) { return x.playing > m.playing ? x : m; }, series[0]);
    return {
      universeId: id, name: tracked[id] || last.name, latest: last, series: series, points: series.length,
      visitsPerDay: prev ? round2((last.visits - prev.visits) / daysApart(prev.date, last.date)) : null,
      visitsLast7d: weekRef && weekRef !== last ? last.visits - weekRef.visits : null,
      favoritesDelta: weekRef && weekRef !== last ? last.favorites - weekRef.favorites : null,
      likeRatio: total ? round2(last.up / total * 100) : null,
      peakPlaying: peak.playing, peakDate: peak.date
    };
  }).sort(function (a, b) { return b.latest.visits - a.latest.visits; });
  const last = games.reduce(function (m, g) { return g.latest.date > m ? g.latest.date : m; }, '');
  return { games: games, lastSnapshot: last || null, tracked: Object.keys(tracked).length };
}

module.exports = { snapshot, trends, trackedGames, hooks };
