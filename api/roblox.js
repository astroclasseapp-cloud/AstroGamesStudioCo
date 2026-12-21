'use strict';

const { sendJson, sendError, getQuery } = require('./_lib/http');
const { loadStore, getAuthenticatedUser } = require('./_lib/store');
const {
  isDigits,
  sanitizeIdList,
  sanitizeUsername,
  robloxFetch,
  resolveUniverseId,
  getAvatarHeadshots,
  getGameIcons,
  getGroupIcons
} = require('./_lib/roblox');

async function safeGet(url, opts) {
  try {
    const r = await robloxFetch(url, opts);
    return { ok: true, data: r.data, latencyMs: r.latencyMs, url: r.url };
  } catch (err) {
    return { ok: false, data: null, error: err.message, status: err.status || 500, latencyMs: err.latencyMs || 0, url: url };
  }
}

async function fetchFullUser(userId) {
  const results = await Promise.all([
    safeGet('https://users.roblox.com/v1/users/' + userId, { ttlMs: 120000 }),
    safeGet('https://friends.roblox.com/v1/users/' + userId + '/friends/count', { ttlMs: 120000 }),
    safeGet('https://friends.roblox.com/v1/users/' + userId + '/followers/count', { ttlMs: 120000 }),
    safeGet('https://friends.roblox.com/v1/users/' + userId + '/followings/count', { ttlMs: 120000 }),
    safeGet('https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=' + userId + '&size=180x180&format=Png&isCircular=false', { ttlMs: 180000 }),
    safeGet('https://thumbnails.roblox.com/v1/users/avatar?userIds=' + userId + '&size=420x420&format=Png&isCircular=false', { ttlMs: 180000 }),
    safeGet('https://presence.roblox.com/v1/presence/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userIds: [Number(userId)] }),
      ttlMs: 30000
    }),
    safeGet('https://groups.roblox.com/v2/users/' + userId + '/groups/roles', { ttlMs: 180000 }),
    safeGet('https://users.roblox.com/v1/users/' + userId + '/username-history?limit=10&sortOrder=Desc', { ttlMs: 300000 })
  ]);

  if (!results[0].ok) {
    throw new Error(results[0].error || 'Utilisateur Roblox introuvable.');
  }

  const headshotData = results[4].ok && results[4].data && results[4].data.data && results[4].data.data[0];
  const fullBodyData = results[5].ok && results[5].data && results[5].data.data && results[5].data.data[0];
  const presenceData = results[6].ok && results[6].data && results[6].data.userPresences && results[6].data.userPresences[0];

  return {
    profile: results[0].data,
    counts: {
      friends: results[1].ok && results[1].data ? results[1].data.count : null,
      followers: results[2].ok && results[2].data ? results[2].data.count : null,
      following: results[3].ok && results[3].data ? results[3].data.count : null
    },
    avatarHeadshot: headshotData ? headshotData.imageUrl : '',
    avatarFull: fullBodyData ? fullBodyData.imageUrl : '',
    presence: presenceData || null,
    groups: results[7].ok && results[7].data ? (results[7].data.data || []) : [],
    usernameHistory: results[8].ok && results[8].data ? (results[8].data.data || []) : [],
    endpoints: [
      'users.roblox.com/v1/users/' + userId,
      'friends.roblox.com/v1/users/' + userId + '/friends/count',
      'friends.roblox.com/v1/users/' + userId + '/followers/count',
      'friends.roblox.com/v1/users/' + userId + '/followings/count',
      'thumbnails.roblox.com/v1/users/avatar-headshot',
      'thumbnails.roblox.com/v1/users/avatar',
      'presence.roblox.com/v1/presence/users',
      'groups.roblox.com/v2/users/' + userId + '/groups/roles',
      'users.roblox.com/v1/users/' + userId + '/username-history'
    ]
  };
}

module.exports = async function handler(req, res) {
  const query = getQuery(req);
  const action = String(query.action || '').toLowerCase();

  try {
    const store = await loadStore();
    const user = await getAuthenticatedUser(req, store);
    if (!user) return sendError(res, 401, 'Authentification requise.');

    // 1. Lookup complet d'un utilisateur par pseudo
    if (action === 'user-by-username') {
      const username = sanitizeUsername(query.username);
      if (!username) return sendError(res, 400, 'Pseudo Roblox invalide.');
      const lookup = await robloxFetch('https://users.roblox.com/v1/usernames/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usernames: [username], excludeBannedUsers: false }),
        ttlMs: 120000
      });
      const entry = lookup.data && lookup.data.data && lookup.data.data[0];
      if (!entry || !entry.id) return sendError(res, 404, 'Aucun joueur Roblox trouvé pour « ' + username + ' ».');
      const full = await fetchFullUser(String(entry.id));
      return sendJson(res, 200, { ok: true, latencyMs: lookup.latencyMs, data: full });
    }

    // 2. Profil complet par User ID
    if (action === 'user') {
      const userId = String(query.id || '').trim();
      if (!isDigits(userId)) return sendError(res, 400, 'User ID Roblox invalide.');
      const full = await fetchFullUser(userId);
      return sendJson(res, 200, { ok: true, data: full });
    }

    // 3. Recherche d'utilisateurs Roblox
    if (action === 'user-search') {
      const keyword = String(query.keyword || '').trim().slice(0, 40);
      if (keyword.length < 2) return sendError(res, 400, 'Entrez au moins 2 caractères.');
      const url = 'https://users.roblox.com/v1/users/search?keyword=' + encodeURIComponent(keyword) + '&limit=10';
      const r = await robloxFetch(url, { ttlMs: 60000 });
      const list = (r.data && r.data.data) || [];
      const ids = list.map(function (u) { return String(u.id); });
      const avatars = await getAvatarHeadshots(ids, '150x150');
      const enriched = list.map(function (u) {
        return Object.assign({}, u, { avatarUrl: avatars[String(u.id)] || '' });
      });
      return sendJson(res, 200, { ok: true, latencyMs: r.latencyMs, endpoint: url, data: enriched });
    }

    // 4. Présence en ligne (lot)
    if (action === 'presence') {
      const ids = sanitizeIdList(query.ids, 50);
      if (!ids.length) return sendError(res, 400, 'Fournissez un ou plusieurs User IDs.');
      const url = 'https://presence.roblox.com/v1/presence/users';
      const r = await robloxFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userIds: ids.map(Number) }),
        ttlMs: 25000
      });
      return sendJson(res, 200, { ok: true, latencyMs: r.latencyMs, endpoint: url, data: r.data });
    }

    // 5. Avatars (headshot ou complet)
    if (action === 'avatar-headshot' || action === 'avatar-full') {
      const ids = sanitizeIdList(query.ids, 50);
      if (!ids.length) return sendError(res, 400, 'Fournissez un ou plusieurs User IDs.');
      const size = action === 'avatar-full' ? '420x420' : '150x150';
      const ep = action === 'avatar-full' ? 'avatar' : 'avatar-headshot';
      const url = 'https://thumbnails.roblox.com/v1/users/' + ep + '?userIds=' + ids.join(',') + '&size=' + size + '&format=Png&isCircular=false';
      const r = await robloxFetch(url, { ttlMs: 180000 });
      return sendJson(res, 200, { ok: true, latencyMs: r.latencyMs, endpoint: url, data: r.data });
    }

    // 6. Amis d'un utilisateur
    if (action === 'user-friends') {
      const userId = String(query.id || '').trim();
      if (!isDigits(userId)) return sendError(res, 400, 'User ID invalide.');
      const url = 'https://friends.roblox.com/v1/users/' + userId + '/friends';
      const r = await robloxFetch(url, { ttlMs: 120000 });
      const friends = ((r.data && r.data.data) || []).slice(0, 30);
      const avatars = await getAvatarHeadshots(friends.map(function (f) { return f.id; }), '150x150');
      const enriched = friends.map(function (f) {
        return Object.assign({}, f, { avatarUrl: avatars[String(f.id)] || '' });
      });
      return sendJson(res, 200, {
        ok: true,
        latencyMs: r.latencyMs,
        endpoint: url,
        totalReturned: ((r.data && r.data.data) || []).length,
        data: enriched
      });
    }

    // 7. Jeux créés par un utilisateur
    if (action === 'user-games') {
      const userId = String(query.id || '').trim();
      if (!isDigits(userId)) return sendError(res, 400, 'User ID invalide.');
      const url = 'https://games.roblox.com/v2/users/' + userId + '/games?accessFilter=2&limit=25&sortOrder=Desc';
      const r = await robloxFetch(url, { ttlMs: 120000 });
      const games = (r.data && r.data.data) || [];
      const uIds = games.map(function (g) { return g.id; });
      const icons = await getGameIcons(uIds, '150x150');
      const enriched = games.map(function (g) {
        return Object.assign({}, g, { iconUrl: icons[String(g.id)] || '' });
      });
      return sendJson(res, 200, { ok: true, latencyMs: r.latencyMs, endpoint: url, data: enriched });
    }

    // 8. Groupes d'un utilisateur
    if (action === 'user-groups') {
      const userId = String(query.id || '').trim();
      if (!isDigits(userId)) return sendError(res, 400, 'User ID invalide.');
      const url = 'https://groups.roblox.com/v2/users/' + userId + '/groups/roles';
      const r = await robloxFetch(url, { ttlMs: 120000 });
      const list = (r.data && r.data.data) || [];
      const icons = await getGroupIcons(list.map(function (x) { return x.group && x.group.id; }).filter(Boolean), '150x150');
      const enriched = list.map(function (x) {
        return Object.assign({}, x, { groupIcon: icons[String(x.group && x.group.id)] || '' });
      });
      return sendJson(res, 200, { ok: true, latencyMs: r.latencyMs, endpoint: url, data: enriched });
    }

    // 9. Badges d'un utilisateur
    if (action === 'user-badges') {
      const userId = String(query.id || '').trim();
      if (!isDigits(userId)) return sendError(res, 400, 'User ID invalide.');
      const url = 'https://badges.roblox.com/v1/users/' + userId + '/badges?limit=25&sortOrder=Desc';
      const r = await robloxFetch(url, { ttlMs: 120000 });
      return sendJson(res, 200, { ok: true, latencyMs: r.latencyMs, endpoint: url, data: (r.data && r.data.data) || [] });
    }

    // 10. Place ID -> Universe ID
    if (action === 'place-to-universe') {
      const placeId = String(query.placeId || '').trim();
      const resolved = await resolveUniverseId(placeId);
      return sendJson(res, 200, { ok: true, data: resolved });
    }

    // 11. Détail complet d'un jeu (votes, icônes, miniatures, gamepasses, badges, serveurs publics)
    if (action === 'game') {
      let placeId = String(query.placeId || '').trim();
      let universeId = String(query.universeId || '').trim();

      if (!universeId && placeId) {
        if (!isDigits(placeId)) return sendError(res, 400, 'Place ID invalide.');
        const resolved = await resolveUniverseId(placeId);
        universeId = resolved.universeId;
      }
      if (!isDigits(universeId)) return sendError(res, 400, 'Place ID ou Universe ID requis.');

      const calls = [
        safeGet('https://games.roblox.com/v1/games?universeIds=' + universeId, { ttlMs: 45000 }),
        safeGet('https://games.roblox.com/v1/games/votes?universeIds=' + universeId, { ttlMs: 60000 }),
        safeGet('https://thumbnails.roblox.com/v1/games/icons?universeIds=' + universeId + '&size=256x256&format=Png&isCircular=false', { ttlMs: 180000 }),
        safeGet('https://thumbnails.roblox.com/v1/games/multiget/thumbnails?universeIds=' + universeId + '&countPerUniverse=3&defaults=true&size=768x432&format=Png&isCircular=false', { ttlMs: 180000 }),
        safeGet('https://games.roblox.com/v1/games/' + universeId + '/game-passes?limit=25&sortOrder=Asc', { ttlMs: 120000 }),
        safeGet('https://badges.roblox.com/v1/universes/' + universeId + '/badges?limit=25&sortOrder=Desc', { ttlMs: 120000 })
      ];
      const results = await Promise.all(calls);
      const gameInfo = results[0].ok && results[0].data && results[0].data.data && results[0].data.data[0];
      if (!gameInfo) return sendError(res, 404, 'Jeu Roblox introuvable pour Universe ID ' + universeId + '.');

      const rootPlaceId = String(placeId || gameInfo.rootPlaceId || '');
      let servers = [];
      if (isDigits(rootPlaceId)) {
        const srv = await safeGet('https://games.roblox.com/v1/games/' + rootPlaceId + '/servers/Public?sortOrder=Desc&limit=10', { ttlMs: 30000 });
        if (srv.ok && srv.data && Array.isArray(srv.data.data)) servers = srv.data.data;
      }

      const votes = results[1].ok && results[1].data && results[1].data.data && results[1].data.data[0];
      const iconObj = results[2].ok && results[2].data && results[2].data.data && results[2].data.data[0];
      const thumbGroup = results[3].ok && results[3].data && results[3].data.data && results[3].data.data[0];

      return sendJson(res, 200, {
        ok: true,
        data: {
          universeId: universeId,
          rootPlaceId: rootPlaceId,
          game: gameInfo,
          votes: votes || { upVotes: 0, downVotes: 0 },
          iconUrl: iconObj ? iconObj.imageUrl : '',
          thumbnails: thumbGroup && Array.isArray(thumbGroup.thumbnails) ? thumbGroup.thumbnails : [],
          gamePasses: results[4].ok && results[4].data ? (results[4].data.data || []) : [],
          badges: results[5].ok && results[5].data ? (results[5].data.data || []) : [],
          servers: servers
        }
      });
    }

    // 12. Rafraîchissement en lot de plusieurs jeux
    if (action === 'games-batch') {
      const ids = sanitizeIdList(query.universeIds, 30);
      if (!ids.length) return sendJson(res, 200, { ok: true, data: {} });
      const joined = ids.join(',');
      const results = await Promise.all([
        safeGet('https://games.roblox.com/v1/games?universeIds=' + joined, { ttlMs: 45000 }),
        safeGet('https://games.roblox.com/v1/games/votes?universeIds=' + joined, { ttlMs: 60000 }),
        getGameIcons(ids, '256x256')
      ]);
      const map = {};
      const games = results[0].ok && results[0].data && results[0].data.data ? results[0].data.data : [];
      const votesList = results[1].ok && results[1].data && results[1].data.data ? results[1].data.data : [];
      const icons = results[2] || {};
      const voteMap = {};
      votesList.forEach(function (v) { voteMap[String(v.id)] = v; });
      games.forEach(function (g) {
        const key = String(g.id);
        map[key] = {
          universeId: key,
          rootPlaceId: String(g.rootPlaceId || ''),
          name: g.name,
          playing: g.playing || 0,
          visits: g.visits || 0,
          favoritedCount: g.favoritedCount || 0,
          maxPlayers: g.maxPlayers || 0,
          genre: g.genre || '',
          updated: g.updated || '',
          votes: voteMap[key] || { upVotes: 0, downVotes: 0 },
          iconUrl: icons[key] || '',
          creator: g.creator || null
        };
      });
      return sendJson(res, 200, { ok: true, data: map });
    }

    // 13. Gamepasses d'un univers
    if (action === 'gamepasses') {
      const uid = String(query.universeId || '').trim();
      if (!isDigits(uid)) return sendError(res, 400, 'Universe ID invalide.');
      const url = 'https://games.roblox.com/v1/games/' + uid + '/game-passes?limit=50&sortOrder=Asc';
      const r = await robloxFetch(url, { ttlMs: 120000 });
      return sendJson(res, 200, { ok: true, latencyMs: r.latencyMs, endpoint: url, data: (r.data && r.data.data) || [] });
    }

    // 14. Badges d'un univers
    if (action === 'badges-universe') {
      const uid = String(query.universeId || '').trim();
      if (!isDigits(uid)) return sendError(res, 400, 'Universe ID invalide.');
      const url = 'https://badges.roblox.com/v1/universes/' + uid + '/badges?limit=50&sortOrder=Desc';
      const r = await robloxFetch(url, { ttlMs: 120000 });
      return sendJson(res, 200, { ok: true, latencyMs: r.latencyMs, endpoint: url, data: (r.data && r.data.data) || [] });
    }

    // 15. Serveurs publics d'un Place ID
    if (action === 'servers') {
      const pid = String(query.placeId || '').trim();
      if (!isDigits(pid)) return sendError(res, 400, 'Place ID invalide.');
      const url = 'https://games.roblox.com/v1/games/' + pid + '/servers/Public?sortOrder=Desc&limit=25';
      const r = await robloxFetch(url, { ttlMs: 25000 });
      return sendJson(res, 200, { ok: true, latencyMs: r.latencyMs, endpoint: url, data: (r.data && r.data.data) || [] });
    }

    // 16. Groupe Roblox complet (infos, icône, rôles, jeux, fonds optionnels)
    if (action === 'group') {
      const gid = String(query.groupId || '').trim();
      if (!isDigits(gid)) return sendError(res, 400, 'Group ID invalide.');

      const calls = [
        safeGet('https://groups.roblox.com/v1/groups/' + gid, { ttlMs: 120000 }),
        safeGet('https://groups.roblox.com/v1/groups/' + gid + '/roles', { ttlMs: 120000 }),
        safeGet('https://groups.roblox.com/v2/groups/' + gid + '/games?accessFilter=2&limit=25&sortOrder=Desc', { ttlMs: 120000 }),
        getGroupIcons([gid], '150x150')
      ];
      if (process.env.ROBLOX_COOKIE) {
        calls.push(safeGet('https://economy.roblox.com/v1/groups/' + gid + '/currency', { ttlMs: 60000, useCookie: true }));
      }

      const results = await Promise.all(calls);
      if (!results[0].ok) return sendError(res, results[0].status || 404, results[0].error || 'Groupe introuvable.');

      const games = results[2].ok && results[2].data ? (results[2].data.data || []) : [];
      const uIds = games.map(function (g) { return g.id; });
      const [gIcons, gStats] = await Promise.all([
        getGameIcons(uIds, '256x256'),
        uIds.length ? safeGet('https://games.roblox.com/v1/games?universeIds=' + uIds.slice(0, 25).join(','), { ttlMs: 60000 }) : Promise.resolve({ ok: false })
      ]);
      const statsMap = {};
      if (gStats.ok && gStats.data && Array.isArray(gStats.data.data)) {
        gStats.data.data.forEach(function (s) { statsMap[String(s.id)] = s; });
      }
      const enrichedGames = games.map(function (g) {
        const s = statsMap[String(g.id)] || {};
        return Object.assign({}, g, {
          iconUrl: gIcons[String(g.id)] || '',
          playing: s.playing || 0,
          visits: s.visits || 0,
          favoritedCount: s.favoritedCount || 0
        });
      });

      const funds = results[4] && results[4].ok && results[4].data ? results[4].data : null;

      return sendJson(res, 200, {
        ok: true,
        data: {
          group: results[0].data,
          iconUrl: (results[3] && results[3][gid]) || '',
          roles: results[1].ok && results[1].data ? (results[1].data.roles || []) : [],
          games: enrichedGames,
          funds: funds,
          cookieConfigured: Boolean(process.env.ROBLOX_COOKIE)
        }
      });
    }

    // 17. Membres d'un groupe Roblox (filtrable par rôle)
    if (action === 'group-members') {
      const gid = String(query.groupId || '').trim();
      const roleId = String(query.roleId || '').trim();
      const cursor = String(query.cursor || '').trim();
      const limit = [10, 25, 50, 100].indexOf(Number(query.limit)) !== -1 ? Number(query.limit) : 25;
      if (!isDigits(gid)) return sendError(res, 400, 'Group ID invalide.');

      let url;
      if (roleId && isDigits(roleId)) {
        url = 'https://groups.roblox.com/v1/groups/' + gid + '/roles/' + roleId + '/users?limit=' + limit + '&sortOrder=Asc';
      } else {
        url = 'https://groups.roblox.com/v1/groups/' + gid + '/users?limit=' + limit + '&sortOrder=Desc';
      }
      if (cursor) url += '&cursor=' + encodeURIComponent(cursor);

      const r = await robloxFetch(url, { ttlMs: 60000 });
      const rawList = (r.data && r.data.data) || [];
      const userIds = rawList.map(function (item) {
        return item.user ? String(item.user.userId) : String(item.userId || '');
      }).filter(isDigits);

      const avatars = await getAvatarHeadshots(userIds, '150x150');
      const members = rawList.map(function (item) {
        const u = item.user || item;
        const uid = String(u.userId || '');
        return {
          userId: uid,
          username: u.username || '',
          displayName: u.displayName || u.username || '',
          hasVerifiedBadge: Boolean(u.hasVerifiedBadge),
          role: item.role || null,
          avatarUrl: avatars[uid] || ''
        };
      });

      return sendJson(res, 200, {
        ok: true,
        latencyMs: r.latencyMs,
        nextPageCursor: r.data ? r.data.nextPageCursor : null,
        previousPageCursor: r.data ? r.data.previousPageCursor : null,
        data: members
      });
    }

    // 18. Détails d'un asset / item économie & catalogue
    if (action === 'catalog-item') {
      const assetId = String(query.assetId || '').trim();
      if (!isDigits(assetId)) return sendError(res, 400, 'Asset ID invalide.');
      const url = 'https://economy.roblox.com/v2/assets/' + assetId + '/details';
      const [details, thumb] = await Promise.all([
        robloxFetch(url, { ttlMs: 180000 }),
        safeGet('https://thumbnails.roblox.com/v1/assets?assetIds=' + assetId + '&size=256x256&format=Png&isCircular=false', { ttlMs: 300000 })
      ]);
      const thumbObj = thumb.ok && thumb.data && thumb.data.data && thumb.data.data[0];
      return sendJson(res, 200, {
        ok: true,
        latencyMs: details.latencyMs,
        endpoint: url,
        data: Object.assign({}, details.data, { thumbnailUrl: thumbObj ? thumbObj.imageUrl : '' })
      });
    }

    // 19. Fonds du groupe (requiert ROBLOX_COOKIE dans Vercel)
    if (action === 'group-funds') {
      const gid = String(query.groupId || '').trim();
      if (!isDigits(gid)) return sendError(res, 400, 'Group ID invalide.');
      if (!process.env.ROBLOX_COOKIE) {
        return sendJson(res, 200, {
          ok: true,
          configured: false,
          message: 'Ajoutez la variable d’environnement ROBLOX_COOKIE sur Vercel pour lire le solde Robux privé du groupe.'
        });
      }
      const r = await robloxFetch('https://economy.roblox.com/v1/groups/' + gid + '/currency', {
        ttlMs: 45000,
        useCookie: true
      });
      return sendJson(res, 200, { ok: true, configured: true, latencyMs: r.latencyMs, data: r.data });
    }

    // 20. Test de santé & latence des hôtes Roblox API
    if (action === 'roblox-status') {
      const checks = [
        { name: 'Users API', host: 'users.roblox.com', url: 'https://users.roblox.com/v1/users/1' },
        { name: 'Games API', host: 'games.roblox.com', url: 'https://games.roblox.com/v1/games?universeIds=1686885941' },
        { name: 'Groups API', host: 'groups.roblox.com', url: 'https://groups.roblox.com/v1/groups/1' },
        { name: 'Thumbnails API', host: 'thumbnails.roblox.com', url: 'https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=1&size=48x48&format=Png' },
        { name: 'Universes API', host: 'apis.roblox.com', url: 'https://apis.roblox.com/universes/v1/places/4924922222/universe' },
        { name: 'Badges API', host: 'badges.roblox.com', url: 'https://badges.roblox.com/v1/universes/1686885941/badges?limit=10' },
        { name: 'Economy API', host: 'economy.roblox.com', url: 'https://economy.roblox.com/v2/assets/102611803/details' },
        { name: 'Friends API', host: 'friends.roblox.com', url: 'https://friends.roblox.com/v1/users/1/friends/count' }
      ];
      const results = await Promise.all(checks.map(async function (c) {
        const r = await safeGet(c.url, { ttlMs: 30000 });
        return {
          name: c.name,
          host: c.host,
          ok: r.ok,
          latencyMs: r.latencyMs || 0,
          status: r.ok ? 200 : (r.status || 0),
          error: r.ok ? null : r.error
        };
      }));
      return sendJson(res, 200, { ok: true, checkedAt: new Date().toISOString(), services: results });
    }

    return sendError(res, 400, 'Action API Roblox inconnue : ' + action);
  } catch (err) {
    console.error('Roblox API proxy error:', err);
    return sendError(res, err.status || 500, err.message || 'Erreur lors de la requête vers Roblox.');
  }
};
