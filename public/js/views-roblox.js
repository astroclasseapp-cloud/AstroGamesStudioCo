(function () {
  'use strict';

  var AG = window.AG;
  var I = window.AGIcon;

  var API_CATALOG = [
    { group: 'Utilisateurs', id: 'user-by-username', label: 'Profil complet (pseudo)', desc: 'users.roblox.com + friends + thumbnails + presence + groups', paramLabel: 'Pseudo Roblox', placeholder: 'Builderman', def: 'Builderman' },
    { group: 'Utilisateurs', id: 'user-search', label: 'Rechercher des joueurs', desc: 'users.roblox.com/v1/users/search + avatars', paramLabel: 'Mot-clé', placeholder: 'Astro', def: 'Astro' },
    { group: 'Utilisateurs', id: 'user-friends', label: 'Liste d’amis', desc: 'friends.roblox.com/v1/users/{id}/friends', paramLabel: 'User ID', placeholder: '156', def: '156' },
    { group: 'Utilisateurs', id: 'user-groups', label: 'Groupes d’un joueur', desc: 'groups.roblox.com/v2/users/{id}/groups/roles', paramLabel: 'User ID', placeholder: '156', def: '156' },
    { group: 'Utilisateurs', id: 'user-games', label: 'Jeux créés par un joueur', desc: 'games.roblox.com/v2/users/{id}/games', paramLabel: 'User ID', placeholder: '156', def: '156' },
    { group: 'Utilisateurs', id: 'user-badges', label: 'Badges d’un joueur', desc: 'badges.roblox.com/v1/users/{id}/badges', paramLabel: 'User ID', placeholder: '156', def: '156' },
    { group: 'Utilisateurs', id: 'presence', label: 'Présence en ligne (lot)', desc: 'presence.roblox.com/v1/presence/users', paramLabel: 'User IDs (virgule)', placeholder: '1, 156', def: '1, 156' },
    { group: 'Utilisateurs', id: 'avatar-full', label: 'Avatar complet 420px', desc: 'thumbnails.roblox.com/v1/users/avatar', paramLabel: 'User IDs (virgule)', placeholder: '1, 156', def: '1, 156' },

    { group: 'Jeux & Univers', id: 'game', label: 'Fiche jeu complète', desc: 'games + votes + icônes + miniatures + gamepasses + badges + serveurs', paramLabel: 'Place ID', placeholder: '4924922222', def: '4924922222' },
    { group: 'Jeux & Univers', id: 'place-to-universe', label: 'Place ID → Universe ID', desc: 'apis.roblox.com/universes/v1/places/{id}/universe', paramLabel: 'Place ID', placeholder: '6516141723', def: '6516141723' },
    { group: 'Jeux & Univers', id: 'gamepasses', label: 'Gamepasses d’un univers', desc: 'games.roblox.com/v1/games/{universeId}/game-passes', paramLabel: 'Universe ID', placeholder: '1686885941', def: '1686885941' },
    { group: 'Jeux & Univers', id: 'badges-universe', label: 'Badges d’un univers', desc: 'badges.roblox.com/v1/universes/{universeId}/badges', paramLabel: 'Universe ID', placeholder: '1686885941', def: '1686885941' },
    { group: 'Jeux & Univers', id: 'servers', label: 'Serveurs publics live', desc: 'games.roblox.com/v1/games/{placeId}/servers/Public', paramLabel: 'Place ID', placeholder: '6516141723', def: '6516141723' },

    { group: 'Groupes & Économie', id: 'group', label: 'Fiche groupe complète', desc: 'groups.roblox.com + rôles + jeux + icône (+ fonds si cookie)', paramLabel: 'Group ID', placeholder: '1', def: '1' },
    { group: 'Groupes & Économie', id: 'group-members', label: 'Membres du groupe', desc: 'groups.roblox.com/v1/groups/{id}/users + avatars', paramLabel: 'Group ID', placeholder: '1', def: '1' },
    { group: 'Groupes & Économie', id: 'catalog-item', label: 'Détails asset / catalogue', desc: 'economy.roblox.com/v2/assets/{id}/details', paramLabel: 'Asset ID', placeholder: '102611803', def: '102611803' },
    { group: 'Groupes & Économie', id: 'group-funds', label: 'Fonds Robux groupe (privé)', desc: 'economy.roblox.com/v1/groups/{id}/currency (ROBLOX_COOKIE)', paramLabel: 'Group ID', placeholder: '1', def: '1' },

    { group: 'Système', id: 'roblox-status', label: 'Santé & latence API Roblox', desc: 'Ping parallèle sur 8 hôtes officiels Roblox', paramLabel: 'Aucun paramètre requis', placeholder: '', def: '' }
  ];

  // ==================== JEUX & STATS ROBLOX ====================
  AG.views.openGameModal = function (existing) {
    var g = existing && existing.id ? existing : {
      title: '', subtitle: '', placeId: '', universeId: '', status: 'live', genre: 'All', targetCcu: 250, notes: ''
    };
    var isEdit = Boolean(g.id);

    AG.openModal({
      title: isEdit ? 'Modifier le jeu' : 'Ajouter un jeu Roblox',
      bodyHtml:
        '<form id="game-form">' +
          '<div class="field"><label class="field-label">Nom du jeu *</label><input class="input" id="gm-title" value="' + AG.esc(g.title) + '" placeholder="Ex : Astro Obby v2" required /></div>' +
          '<div class="field"><label class="field-label">Sous-titre / Description courte</label><input class="input" id="gm-sub" value="' + AG.esc(g.subtitle) + '" placeholder="Type de gameplay ou objectif" /></div>' +
          '<div class="form-row">' +
            '<div class="field"><label class="field-label">Place ID Roblox</label><input class="input mono" id="gm-pid" value="' + AG.esc(g.placeId) + '" placeholder="Ex : 4924922222" /><span class="field-hint">L’Universe ID est détecté automatiquement.</span></div>' +
            '<div class="field"><label class="field-label">Universe ID (optionnel)</label><input class="input mono" id="gm-uid" value="' + AG.esc(g.universeId) + '" placeholder="Auto-résolu" /></div>' +
          '</div>' +
          '<div class="form-row-3">' +
            '<div class="field"><label class="field-label">Statut</label><select class="select" id="gm-status">' +
              '<option value="live"' + (g.status === 'live' ? ' selected' : '') + '>En ligne</option>' +
              '<option value="development"' + (g.status === 'development' ? ' selected' : '') + '>En dev</option>' +
              '<option value="testing"' + (g.status === 'testing' ? ' selected' : '') + '>Test / QA</option>' +
              '<option value="paused"' + (g.status === 'paused' ? ' selected' : '') + '>En pause</option>' +
            '</select></div>' +
            '<div class="field"><label class="field-label">Genre</label><input class="input" id="gm-genre" value="' + AG.esc(g.genre) + '" placeholder="Simulator, Obby, RP…" /></div>' +
            '<div class="field"><label class="field-label">Objectif CCU</label><input class="input" id="gm-target" type="number" min="0" value="' + AG.esc(g.targetCcu) + '" /></div>' +
          '</div>' +
          '<div class="field"><label class="field-label">Notes internes</label><textarea class="textarea" id="gm-notes">' + AG.esc(g.notes) + '</textarea></div>' +
        '</form>',
      footerHtml:
        (isEdit ? '<button class="btn btn-danger" id="gm-del" style="margin-right:auto;">' + I('trash', 14) + ' Supprimer</button>' : '') +
        '<button class="btn btn-secondary" data-close-modal>Annuler</button>' +
        '<button class="btn btn-primary" id="gm-save">' + (isEdit ? 'Enregistrer' : 'Ajouter le jeu') + '</button>',
      onMount: function (modal, close) {
        modal.querySelector('#gm-save').addEventListener('click', async function () {
          var payload = {
            id: g.id,
            title: modal.querySelector('#gm-title').value.trim(),
            subtitle: modal.querySelector('#gm-sub').value.trim(),
            placeId: modal.querySelector('#gm-pid').value.trim(),
            universeId: modal.querySelector('#gm-uid').value.trim(),
            status: modal.querySelector('#gm-status').value,
            genre: modal.querySelector('#gm-genre').value.trim(),
            targetCcu: Number(modal.querySelector('#gm-target').value || 0),
            notes: modal.querySelector('#gm-notes').value.trim()
          };
          if (!payload.title) return AG.toast('Le nom du jeu est requis.', 'error');
          try {
            if (isEdit) {
              var r = await AG.api('/api/studio?resource=games', { method: 'PATCH', body: payload });
              var idx = AG.state.games.findIndex(function (x) { return x.id === g.id; });
              if (idx !== -1) AG.state.games[idx] = r.item;
              AG.toast('Jeu mis à jour.', 'success');
            } else {
              var cr = await AG.api('/api/studio?resource=games', { method: 'POST', body: payload });
              AG.state.games.unshift(cr.item);
              AG.toast('Jeu ajouté !', 'success');
            }
            close();
            await AG.app.refreshLiveGames();
            AG.app.renderCurrentView();
          } catch (err) { AG.toast(err.message, 'error'); }
        });
        var del = modal.querySelector('#gm-del');
        if (del) {
          del.addEventListener('click', async function () {
            try {
              await AG.api('/api/studio?resource=games&id=' + encodeURIComponent(g.id), { method: 'DELETE' });
              AG.state.games = AG.state.games.filter(function (x) { return x.id !== g.id; });
              close();
              AG.toast('Jeu supprimé.', 'success');
              AG.app.renderCurrentView();
            } catch (err) { AG.toast(err.message, 'error'); }
          });
        }
      }
    });
  };

  AG.views.openGameDetailDrawer = async function (gameObj) {
    AG.openDrawer({
      title: gameObj.title,
      bodyHtml: '<div class="empty-state"><div class="boot-spinner"></div><span>Interrogation de 6 API Roblox en parallèle…</span></div>',
      onMount: async function (drawer) {
        var body = drawer.querySelector('.modal-body');
        try {
          var qs = gameObj.universeId
            ? 'universeId=' + encodeURIComponent(gameObj.universeId) + '&placeId=' + encodeURIComponent(gameObj.placeId || '')
            : 'placeId=' + encodeURIComponent(gameObj.placeId || '');
          var res = await AG.api('/api/roblox?action=game&' + qs);
          var d = res.data;
          var g = d.game || {};
          var up = (d.votes && d.votes.upVotes) || 0;
          var down = (d.votes && d.votes.downVotes) || 0;
          var ratio = (up + down) > 0 ? Math.round((up / (up + down)) * 100) : 0;
          var thumbs = (d.thumbnails || []).filter(function (t) { return t.imageUrl; });

          body.innerHTML =
            '<div style="display:flex;gap:14px;align-items:center;margin-bottom:16px;">' +
              '<div class="game-icon" style="width:72px;height:72px;border-radius:14px;">' + (d.iconUrl ? '<img src="' + AG.esc(d.iconUrl) + '" alt="" />' : I('gamepad', 24)) + '</div>' +
              '<div style="min-width:0;flex:1;">' +
                '<h3 class="serif" style="font-size:22px;">' + AG.esc(g.name || gameObj.title) + '</h3>' +
                '<div style="font-size:12.5px;color:var(--text-muted);">Place ID : <span class="mono">' + AG.esc(d.rootPlaceId) + '</span> • Universe : <span class="mono">' + AG.esc(d.universeId) + '</span></div>' +
                '<div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap;">' +
                  '<a class="btn btn-secondary btn-sm" target="_blank" rel="noopener" href="https://www.roblox.com/games/' + AG.esc(d.rootPlaceId) + '">Ouvrir sur Roblox ' + I('external', 12) + '</a>' +
                  '<span class="badge badge-sage">' + ratio + '% likes</span>' +
                '</div>' +
              '</div>' +
            '</div>' +
            (thumbs.length ? '<div class="thumb-strip mb-3">' + thumbs.map(function (t) { return '<img src="' + AG.esc(t.imageUrl) + '" alt="" />'; }).join('') + '</div>' : '') +
            '<div class="grid-3 mb-3">' +
              '<div class="kpi-card" style="padding:12px;"><div class="kpi-label">Actifs (CCU)</div><div class="kpi-value" style="font-size:22px;">' + AG.fmtNum(g.playing) + '</div></div>' +
              '<div class="kpi-card" style="padding:12px;"><div class="kpi-label">Visites</div><div class="kpi-value" style="font-size:22px;">' + AG.fmtCompact(g.visits) + '</div></div>' +
              '<div class="kpi-card" style="padding:12px;"><div class="kpi-label">Favoris</div><div class="kpi-value" style="font-size:22px;">' + AG.fmtCompact(g.favoritedCount) + '</div></div>' +
            '</div>' +
            (g.description ? '<div class="card mb-3" style="padding:14px;"><strong style="font-size:12px;color:var(--text-muted);">DESCRIPTION</strong><p style="font-size:13px;color:var(--text-secondary);white-space:pre-line;margin-top:6px;">' + AG.esc(g.description.slice(0, 600)) + '</p></div>' : '') +
            '<div class="card mb-3" style="padding:14px;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;"><strong>Gamepasses (' + (d.gamePasses || []).length + ')</strong><span class="badge">games.roblox.com</span></div>' +
              ((d.gamePasses || []).length
                ? '<div style="display:flex;flex-direction:column;gap:6px;">' + d.gamePasses.slice(0, 10).map(function (gp) {
                    return '<div style="display:flex;justify-content:space-between;font-size:13px;padding:6px 8px;background:var(--bg-elevated);border-radius:8px;"><span>' + AG.esc(gp.name) + '</span><span class="mono" style="font-weight:600;">' + (gp.price ? AG.fmtRobux(gp.price) : 'Off-sale') + '</span></div>';
                  }).join('') + '</div>'
                : '<span class="td-muted" style="font-size:12.5px;">Aucun gamepass public retourné.</span>') +
            '</div>' +
            '<div class="card mb-3" style="padding:14px;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;"><strong>Serveurs publics actifs (' + (d.servers || []).length + ')</strong><span class="badge">Live</span></div>' +
              ((d.servers || []).length
                ? '<div style="display:flex;flex-direction:column;gap:6px;">' + d.servers.slice(0, 8).map(function (s) {
                    return '<div style="display:flex;justify-content:space-between;font-size:12.5px;padding:6px 8px;background:var(--bg-elevated);border-radius:8px;">' +
                      '<span class="mono">' + AG.esc(String(s.id || '').slice(0, 8)) + '…</span>' +
                      '<span><strong>' + (s.playing || 0) + '/' + (s.maxPlayers || 0) + '</strong> joueurs • ' + (s.ping || '?') + ' ms • ' + (s.fps ? Math.round(s.fps) + ' FPS' : '') + '</span>' +
                    '</div>';
                  }).join('') + '</div>'
                : '<span class="td-muted" style="font-size:12.5px;">Aucun serveur public actif.</span>') +
            '</div>' +
            '<div class="card" style="padding:14px;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;"><strong>Badges (' + (d.badges || []).length + ')</strong><span class="badge">badges.roblox.com</span></div>' +
              ((d.badges || []).length
                ? '<div style="display:flex;flex-wrap:wrap;gap:6px;">' + d.badges.slice(0, 12).map(function (b) {
                    return '<span class="badge" title="' + AG.esc(b.description || '') + '">' + AG.esc(b.name) + '</span>';
                  }).join('') + '</div>'
                : '<span class="td-muted" style="font-size:12.5px;">Aucun badge trouvé.</span>') +
            '</div>';
        } catch (err) {
          body.innerHTML = '<div class="callout callout-amber">' + I('alert', 16) + '<span>' + AG.esc(err.message) + '</span></div>';
        }
      }
    });
  };

  AG.views.renderGames = function (el) {
    var st = AG.state;
    var games = st.games || [];

    el.innerHTML =
      '<div class="page-header">' +
        '<div><h1 class="page-heading">Jeux & Statistiques Roblox</h1><p class="page-sub">Connectez vos expériences par Place ID pour suivre CCU, visites, votes, gamepasses et serveurs en direct.</p></div>' +
        '<div class="page-actions">' +
          '<button class="btn btn-secondary" id="games-refresh-all">' + I('refresh', 14) + ' Actualiser via Roblox</button>' +
          '<button class="btn btn-primary" id="new-game-btn">' + I('plus', 15) + ' Ajouter un jeu</button>' +
        '</div>' +
      '</div>' +
      (games.length
        ? '<div class="grid-3">' + games.map(function (g) {
            var live = st.liveGames[g.universeId];
            var up = (live && live.votes && live.votes.upVotes) || 0;
            var down = (live && live.votes && live.votes.downVotes) || 0;
            var ratio = (up + down) > 0 ? Math.round((up / (up + down)) * 100) : 0;
            return '<article class="game-card">' +
              '<div class="game-card-body">' +
                '<div class="game-head">' +
                  '<div class="game-icon">' + (live && live.iconUrl ? '<img src="' + AG.esc(live.iconUrl) + '" alt="" />' : I('gamepad', 22)) + '</div>' +
                  '<div style="min-width:0;flex:1;">' +
                    '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
                      '<strong style="font-size:15.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + AG.esc(live ? live.name : g.title) + '</strong>' +
                    '</div>' +
                    '<div style="font-size:12px;color:var(--text-muted);">' + AG.esc(g.genre || 'Expérience') + (g.placeId ? ' • ID ' + AG.esc(g.placeId) : ' • Non publié') + '</div>' +
                  '</div>' +
                  '<span class="badge ' + (g.status === 'live' ? 'badge-sage' : g.status === 'testing' ? 'badge-amber' : 'badge-blue') + '">' +
                    (g.status === 'live' ? 'Live' : g.status === 'testing' ? 'QA' : g.status === 'paused' ? 'Pause' : 'Dev') +
                  '</span>' +
                '</div>' +
                (g.subtitle ? '<p style="font-size:12.5px;color:var(--text-secondary);">' + AG.esc(g.subtitle) + '</p>' : '') +
                '<div class="game-stats-row">' +
                  '<div><div class="game-stat-label">Actifs (CCU)</div><div class="game-stat-val">' + (live ? AG.fmtCompact(live.playing) : '—') + '</div></div>' +
                  '<div><div class="game-stat-label">Visites</div><div class="game-stat-val">' + (live ? AG.fmtCompact(live.visits) : '—') + '</div></div>' +
                  '<div><div class="game-stat-label">Favoris</div><div class="game-stat-val">' + (live ? AG.fmtCompact(live.favoritedCount) : '—') + '</div></div>' +
                '</div>' +
                (live && (up + down) > 0
                  ? '<div><div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--text-muted);margin-bottom:4px;"><span>Approbation</span><span>' + ratio + '% (' + AG.fmtCompact(up) + ' likes)</span></div><div class="ratio-bar"><div class="ratio-bar-fill" style="width:' + ratio + '%;"></div></div></div>'
                  : '') +
                '<div style="display:flex;gap:8px;margin-top:auto;padding-top:4px;">' +
                  (g.placeId || g.universeId ? '<button class="btn btn-secondary btn-sm" style="flex:1;" data-game-detail="' + AG.esc(g.id) + '">' + I('activity', 13) + ' Détails API</button>' : '<span class="td-muted" style="font-size:12px;flex:1;">Ajoutez un Place ID</span>') +
                  '<button class="btn btn-ghost btn-sm" data-game-edit="' + AG.esc(g.id) + '">' + I('edit', 13) + '</button>' +
                '</div>' +
              '</div>' +
            '</article>';
          }).join('') + '</div>'
        : '<div class="card"><div class="empty-state"><div class="empty-icon">' + I('gamepad', 22) + '</div><strong>Aucun jeu suivi</strong><button class="btn btn-primary btn-sm" id="empty-add-game">Ajouter un jeu</button></div></div>');

    document.getElementById('new-game-btn').addEventListener('click', function () { AG.views.openGameModal(); });
    var eBtn = document.getElementById('empty-add-game');
    if (eBtn) eBtn.addEventListener('click', function () { AG.views.openGameModal(); });
    document.getElementById('games-refresh-all').addEventListener('click', async function (e) {
      e.currentTarget.disabled = true;
      await AG.app.refreshLiveGames();
      AG.toast('Statistiques Roblox actualisées.', 'success');
      AG.views.renderGames(el);
    });
    el.querySelectorAll('[data-game-edit]').forEach(function (b) {
      b.addEventListener('click', function () {
        var found = st.games.find(function (x) { return x.id === b.getAttribute('data-game-edit'); });
        if (found) AG.views.openGameModal(found);
      });
    });
    el.querySelectorAll('[data-game-detail]').forEach(function (b) {
      b.addEventListener('click', function () {
        var found = st.games.find(function (x) { return x.id === b.getAttribute('data-game-detail'); });
        if (found) AG.views.openGameDetailDrawer(found);
      });
    });
  };

  // ==================== GROUPE ROBLOX ====================
  AG.views.renderGroup = function (el) {
    var st = AG.state;
    var defaultGid = (st.settings && st.settings.defaultGroupId) || '';
    var gd = st.groupData;

    el.innerHTML =
      '<div class="page-header">' +
        '<div><h1 class="page-heading">Groupe Roblox</h1><p class="page-sub">Synchronisez les rôles, les membres (avec avatars) et les jeux de votre groupe officiel.</p></div>' +
      '</div>' +
      '<div class="card mb-4">' +
        '<form id="group-lookup-form" style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;">' +
          '<div class="field" style="margin-bottom:0;flex:1;min-width:220px;">' +
            '<label class="field-label">Group ID Roblox</label>' +
            '<input class="input mono" id="group-id-input" value="' + AG.esc((gd && gd.group && gd.group.id) || defaultGid) + '" placeholder="Ex : 1 (Roblox) ou votre Group ID studio" required />' +
          '</div>' +
          '<button class="btn btn-primary" type="submit" id="group-load-btn">' + I('search', 14) + ' Charger le groupe</button>' +
          (AG.isOwner() ? '<button class="btn btn-secondary" type="button" id="group-save-default">Définir par défaut</button>' : '') +
        '</form>' +
      '</div>' +
      '<div id="group-result-area"></div>';

    var renderResult = function () {
      var area = document.getElementById('group-result-area');
      if (!area) return;
      if (st.groupLoading) {
        area.innerHTML = '<div class="card"><div class="empty-state"><div class="boot-spinner"></div><span>Chargement depuis groups.roblox.com…</span></div></div>';
        return;
      }
      if (!st.groupData) {
        area.innerHTML = '<div class="card"><div class="empty-state"><div class="empty-icon">' + I('globe', 22) + '</div><strong>Entrez un Group ID Roblox ci-dessus</strong><span>Vous verrez l’icône, le nombre de membres, la hiérarchie des rôles, la liste des membres et tous les jeux publics du groupe.</span></div></div>';
        return;
      }
      var g = st.groupData.group;
      var roles = st.groupData.roles || [];
      var games = st.groupData.games || [];

      area.innerHTML =
        '<div class="card mb-4">' +
          '<div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap;">' +
            '<div class="avatar avatar-xl">' + (st.groupData.iconUrl ? '<img src="' + AG.esc(st.groupData.iconUrl) + '" alt="" />' : I('users', 26)) + '</div>' +
            '<div style="min-width:0;flex:1;">' +
              '<h2 class="serif" style="font-size:26px;">' + AG.esc(g.name) + '</h2>' +
              '<div style="font-size:13px;color:var(--text-secondary);">ID <span class="mono">' + AG.esc(g.id) + '</span> • Propriétaire : <strong>' + AG.esc((g.owner && g.owner.username) || '—') + '</strong> • ' + AG.fmtNum(g.memberCount) + ' membres</div>' +
              (g.description ? '<p style="font-size:12.5px;color:var(--text-muted);margin-top:6px;max-width:740px;">' + AG.esc(g.description.slice(0, 260)) + '</p>' : '') +
            '</div>' +
            (st.groupData.funds && st.groupData.funds.robux !== undefined
              ? '<div class="kpi-card" style="padding:10px 16px;"><div class="kpi-label">Fonds live</div><div class="kpi-value" style="font-size:22px;color:var(--sage);">' + AG.fmtRobux(st.groupData.funds.robux) + '</div></div>'
              : '') +
          '</div>' +
          (g.shout && g.shout.body
            ? '<div class="callout callout-accent mt-3">' + I('chat', 15) + '<div><strong>Annonce (Shout) :</strong> ' + AG.esc(g.shout.body) + '</div></div>'
            : '') +
        '</div>' +
        '<div class="filter-bar">' +
          '<div class="pill-tabs">' +
            '<button class="pill-tab' + (st.groupTab === 'roles' ? ' active' : '') + '" data-gtab="roles">Rôles & Grades (' + roles.length + ')</button>' +
            '<button class="pill-tab' + (st.groupTab === 'members' ? ' active' : '') + '" data-gtab="members">Membres</button>' +
            '<button class="pill-tab' + (st.groupTab === 'games' ? ' active' : '') + '" data-gtab="games">Jeux du groupe (' + games.length + ')</button>' +
          '</div>' +
        '</div>' +
        '<div id="group-tab-content"></div>';

      var tc = document.getElementById('group-tab-content');
      if (st.groupTab === 'roles') {
        tc.innerHTML = '<div class="table-wrap"><table><thead><tr><th>Rang</th><th>Rôle</th><th class="td-right">Membres</th><th class="td-right">Action</th></tr></thead><tbody>' +
          roles.map(function (r) {
            return '<tr><td class="mono">' + r.rank + '</td><td><strong>' + AG.esc(r.name) + '</strong></td><td class="td-right">' + AG.fmtNum(r.memberCount) + '</td><td class="td-right"><button class="btn btn-secondary btn-sm" data-view-role="' + AG.esc(r.id) + '">Voir membres</button></td></tr>';
          }).join('') + '</tbody></table></div>';
      } else if (st.groupTab === 'members') {
        tc.innerHTML =
          '<div class="filter-bar">' +
            '<select class="select" id="grp-role-filter" style="width:auto;min-width:210px;">' +
              '<option value="">Tous les rôles (récents)</option>' +
              roles.filter(function (r) { return r.rank > 0; }).map(function (r) {
                return '<option value="' + AG.esc(r.id) + '"' + (String(st.groupRoleFilter) === String(r.id) ? ' selected' : '') + '>' + AG.esc(r.name) + ' (' + AG.fmtNum(r.memberCount) + ')</option>';
              }).join('') +
            '</select>' +
            (st.groupMembersCursor ? '<button class="btn btn-secondary btn-sm" id="grp-next-page">Page suivante →</button>' : '') +
          '</div>' +
          '<div class="member-mini-grid">' +
            (st.groupMembers.length
              ? st.groupMembers.map(function (m) {
                  return '<div class="member-mini-card">' +
                    AG.avatarHtml(m.username, m.avatarUrl) +
                    '<div style="min-width:0;flex:1;">' +
                      '<div style="font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + AG.esc(m.displayName) + '</div>' +
                      '<div style="font-size:11.5px;color:var(--text-muted);">@' + AG.esc(m.username) + (m.role ? ' • ' + AG.esc(m.role.name) : '') + '</div>' +
                    '</div>' +
                    '<div style="display:flex;gap:2px;">' +
                      '<button class="btn-icon" data-quick-task-user="' + AG.esc(m.username) + '" title="Créer une tâche pour @' + AG.esc(m.username) + '">' + I('tasks', 14) + '</button>' +
                      '<button class="btn-icon" data-quick-note-user="' + AG.esc(m.username) + '" title="Laisser une note à @' + AG.esc(m.username) + '">' + I('note', 14) + '</button>' +
                    '</div>' +
                  '</div>';
                }).join('')
              : '<div class="empty-state"><span>Aucun membre chargé. Cliquez sur « Membres » ou choisissez un rôle.</span></div>') +
          '</div>';
      } else {
        tc.innerHTML = games.length
          ? '<div class="grid-3">' + games.map(function (gm) {
              return '<div class="game-card"><div class="game-card-body">' +
                '<div class="game-head">' +
                  '<div class="game-icon">' + (gm.iconUrl ? '<img src="' + AG.esc(gm.iconUrl) + '" alt="" />' : I('gamepad', 20)) + '</div>' +
                  '<div style="min-width:0;flex:1;"><strong style="font-size:14.5px;">' + AG.esc(gm.name) + '</strong><div style="font-size:11.5px;color:var(--text-muted);">CCU : ' + AG.fmtCompact(gm.playing) + ' • ' + AG.fmtCompact(gm.visits) + ' visites</div></div>' +
                '</div>' +
                '<button class="btn btn-secondary btn-sm" data-import-game="' + AG.esc(gm.id) + '" data-import-place="' + AG.esc(gm.rootPlace && gm.rootPlace.id || '') + '" data-import-name="' + AG.esc(gm.name) + '">' + I('plus', 13) + ' Importer dans Jeux & Stats</button>' +
              '</div></div>';
            }).join('') + '</div>'
          : '<div class="card"><div class="empty-state"><span>Aucun jeu public sur ce groupe.</span></div></div>';
      }

      area.querySelectorAll('[data-gtab]').forEach(function (b) {
        b.addEventListener('click', async function () {
          st.groupTab = b.getAttribute('data-gtab');
          if (st.groupTab === 'members' && !st.groupMembers.length) {
            await loadMembers(g.id, st.groupRoleFilter, '');
          }
          renderResult();
        });
      });
      area.querySelectorAll('[data-view-role]').forEach(function (b) {
        b.addEventListener('click', async function () {
          st.groupRoleFilter = b.getAttribute('data-view-role');
          st.groupTab = 'members';
          await loadMembers(g.id, st.groupRoleFilter, '');
          renderResult();
        });
      });
      var rf = area.querySelector('#grp-role-filter');
      if (rf) {
        rf.addEventListener('change', async function () {
          st.groupRoleFilter = rf.value;
          await loadMembers(g.id, st.groupRoleFilter, '');
          renderResult();
        });
      }
      var np = area.querySelector('#grp-next-page');
      if (np) {
        np.addEventListener('click', async function () {
          await loadMembers(g.id, st.groupRoleFilter, st.groupMembersCursor);
          renderResult();
        });
      }
      area.querySelectorAll('[data-quick-task-user]').forEach(function (b) {
        b.addEventListener('click', function () { AG.views.openTaskModal({ assignee: b.getAttribute('data-quick-task-user') }); });
      });
      area.querySelectorAll('[data-quick-note-user]').forEach(function (b) {
        b.addEventListener('click', function () { AG.views.openNoteModal({ targetPerson: b.getAttribute('data-quick-note-user') }); });
      });
      area.querySelectorAll('[data-import-game]').forEach(function (b) {
        b.addEventListener('click', async function () {
          try {
            var res = await AG.api('/api/studio?resource=games', {
              method: 'POST',
              body: {
                title: b.getAttribute('data-import-name'),
                universeId: b.getAttribute('data-import-game'),
                placeId: b.getAttribute('data-import-place'),
                status: 'live'
              }
            });
            st.games.unshift(res.item);
            AG.toast('Jeu importé dans Jeux & Stats !', 'success');
          } catch (err) { AG.toast(err.message, 'error'); }
        });
      });
    };

    var loadMembers = async function (gid, roleId, cursor) {
      try {
        var url = '/api/roblox?action=group-members&groupId=' + encodeURIComponent(gid) + '&limit=25' +
          (roleId ? '&roleId=' + encodeURIComponent(roleId) : '') +
          (cursor ? '&cursor=' + encodeURIComponent(cursor) : '');
        var res = await AG.api(url);
        st.groupMembers = res.data || [];
        st.groupMembersCursor = res.nextPageCursor || null;
      } catch (err) { AG.toast(err.message, 'error'); }
    };

    document.getElementById('group-lookup-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var gid = document.getElementById('group-id-input').value.trim();
      if (!gid) return;
      st.groupLoading = true;
      st.groupMembers = [];
      st.groupRoleFilter = '';
      renderResult();
      try {
        var res = await AG.api('/api/roblox?action=group&groupId=' + encodeURIComponent(gid));
        st.groupData = res.data;
        st.groupLoading = false;
        renderResult();
      } catch (err) {
        st.groupLoading = false;
        renderResult();
        AG.toast(err.message, 'error');
      }
    });

    var saveDef = document.getElementById('group-save-default');
    if (saveDef) {
      saveDef.addEventListener('click', async function () {
        var gid = document.getElementById('group-id-input').value.trim();
        try {
          var r = await AG.api('/api/studio?resource=settings', { method: 'PATCH', body: { defaultGroupId: gid } });
          st.settings = r.settings;
          AG.toast('Group ID par défaut enregistré.', 'success');
        } catch (err) { AG.toast(err.message, 'error'); }
      });
    }

    renderResult();
  };

  // ==================== EXPLORATEUR API ROBLOX ====================
  function renderApiPreview(endpointId, response) {
    if (!response) return '';
    var d = response.data;
    if (endpointId === 'user-by-username' && d && d.profile) {
      var pres = d.presence || {};
      var pText = pres.userPresenceType === 2 ? 'En jeu' : pres.userPresenceType === 1 ? 'En ligne' : pres.userPresenceType === 3 ? 'Dans Roblox Studio' : 'Hors ligne';
      var pCls = pres.userPresenceType === 2 ? 'badge-sage' : pres.userPresenceType === 1 || pres.userPresenceType === 3 ? 'badge-blue' : 'badge';
      return '<div class="card mb-3" style="background:var(--bg-elevated);">' +
        '<div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap;">' +
          '<div class="avatar avatar-xl">' + (d.avatarHeadshot ? '<img src="' + AG.esc(d.avatarHeadshot) + '" alt="" />' : I('users', 24)) + '</div>' +
          '<div style="flex:1;min-width:200px;">' +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;"><h3 class="serif" style="font-size:24px;">' + AG.esc(d.profile.displayName) + '</h3><span class="badge ' + pCls + '">' + pText + '</span></div>' +
            '<div class="td-muted" style="font-size:13px;">@' + AG.esc(d.profile.name) + ' • ID <span class="mono">' + AG.esc(d.profile.id) + '</span> • Créé le ' + AG.fmtDate(d.profile.created) + '</div>' +
            (d.profile.description ? '<p style="font-size:12.5px;color:var(--text-secondary);margin-top:6px;">' + AG.esc(d.profile.description.slice(0, 220)) + '</p>' : '') +
            '<div style="display:flex;gap:14px;margin-top:10px;font-size:13px;flex-wrap:wrap;">' +
              '<span><strong>' + AG.fmtCompact(d.counts && d.counts.friends) + '</strong> amis</span>' +
              '<span><strong>' + AG.fmtCompact(d.counts && d.counts.followers) + '</strong> abonnés</span>' +
              '<span><strong>' + AG.fmtCompact(d.counts && d.counts.following) + '</strong> abonnements</span>' +
              '<span><strong>' + (d.groups ? d.groups.length : 0) + '</strong> groupes</span>' +
            '</div>' +
          '</div>' +
          (d.avatarFull ? '<img src="' + AG.esc(d.avatarFull) + '" alt="" style="height:120px;border-radius:12px;" />' : '') +
        '</div>' +
      '</div>';
    }
    if (endpointId === 'roblox-status' && response.services) {
      return '<div class="grid-2 mb-3">' + response.services.map(function (s) {
        return '<div class="member-mini-card" style="justify-content:space-between;">' +
          '<div><strong>' + AG.esc(s.name) + '</strong><div class="mono td-muted" style="font-size:11px;">' + AG.esc(s.host) + '</div></div>' +
          '<span class="badge ' + (s.ok ? 'badge-sage' : 'badge-crimson') + '">' + (s.ok ? 'OK • ' + s.latencyMs + ' ms' : 'Err ' + s.status) + '</span>' +
        '</div>';
      }).join('') + '</div>';
    }
    if (endpointId === 'user-search' && Array.isArray(d)) {
      return '<div class="member-mini-grid mb-3">' + d.slice(0, 6).map(function (u) {
        return '<div class="member-mini-card">' + AG.avatarHtml(u.name, u.avatarUrl) +
          '<div><strong>' + AG.esc(u.displayName) + '</strong><div class="td-muted" style="font-size:11.5px;">@' + AG.esc(u.name) + ' • ' + AG.esc(u.id) + '</div></div>' +
        '</div>';
      }).join('') + '</div>';
    }
    return '';
  }

  AG.views.renderApiExplorer = function (el) {
    var st = AG.state;
    var active = API_CATALOG.find(function (a) { return a.id === st.apiActiveEndpoint; }) || API_CATALOG[0];
    var groups = [];
    API_CATALOG.forEach(function (a) { if (groups.indexOf(a.group) === -1) groups.push(a.group); });

    el.innerHTML =
      '<div class="page-header">' +
        '<div><h1 class="page-heading">Explorateur API Roblox</h1><p class="page-sub">18 endpoints Roblox officiels intégrés côté serveur (zéro erreur CORS, cache intelligent).</p></div>' +
      '</div>' +
      '<div class="api-layout">' +
        '<aside class="api-menu">' +
          groups.map(function (gn) {
            return '<div class="api-menu-group">' + AG.esc(gn) + '</div>' +
              API_CATALOG.filter(function (a) { return a.group === gn; }).map(function (a) {
                return '<button class="nav-item' + (a.id === active.id ? ' active' : '') + '" data-api-ep="' + a.id + '" style="font-size:12.5px;padding:7px 10px;">' +
                  '<span class="nav-icon">' + I('code', 14) + '</span><span>' + AG.esc(a.label) + '</span>' +
                '</button>';
              }).join('');
          }).join('') +
        '</aside>' +
        '<section class="card">' +
          '<div class="card-header">' +
            '<div><h2 class="card-title">' + AG.esc(active.label) + '</h2><div class="card-subtitle mono" style="font-size:11.5px;">' + AG.esc(active.desc) + '</div></div>' +
            (st.apiLastLatency ? '<span class="badge badge-sage">' + st.apiLastLatency + ' ms</span>' : '') +
          '</div>' +
          '<form id="api-run-form" style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;margin-bottom:16px;">' +
            (active.id !== 'roblox-status'
              ? '<div class="field" style="margin-bottom:0;flex:1;min-width:220px;"><label class="field-label">' + AG.esc(active.paramLabel) + '</label><input class="input mono" id="api-param-primary" value="' + AG.esc(active.def) + '" placeholder="' + AG.esc(active.placeholder) + '" /></div>'
              : '<div style="flex:1;font-size:13px;color:var(--text-secondary);">Lance une vérification parallèle de latence sur 8 API Roblox officielles.</div>') +
            '<button class="btn btn-primary" type="submit" id="api-run-btn">' + I('activity', 14) + ' Exécuter la requête</button>' +
          '</form>' +
          '<div id="api-result-wrap">' +
            (st.apiLoading
              ? '<div class="empty-state"><div class="boot-spinner"></div><span>Requête vers Roblox en cours…</span></div>'
              : st.apiLastResponse
                ? renderApiPreview(active.id, st.apiLastResponse) +
                  '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">' +
                    '<strong style="font-size:12.5px;color:var(--text-secondary);">Réponse JSON brute</strong>' +
                    '<button class="btn btn-secondary btn-sm" id="api-copy-json">' + I('copy', 13) + ' Copier JSON</button>' +
                  '</div>' +
                  '<pre class="json-viewer">' + AG.esc(JSON.stringify(st.apiLastResponse, null, 2)) + '</pre>'
                : '<div class="empty-state" style="padding:36px;"><div class="empty-icon">' + I('code', 20) + '</div><span>Cliquez sur « Exécuter la requête » pour interroger l’API Roblox en direct.</span></div>') +
          '</div>' +
        '</section>' +
      '</div>';

    el.querySelectorAll('[data-api-ep]').forEach(function (b) {
      b.addEventListener('click', function () {
        st.apiActiveEndpoint = b.getAttribute('data-api-ep');
        st.apiLastResponse = null;
        st.apiLastLatency = 0;
        AG.views.renderApiExplorer(el);
      });
    });

    var copyBtn = document.getElementById('api-copy-json');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        AG.copyText(JSON.stringify(st.apiLastResponse, null, 2));
      });
    }

    document.getElementById('api-run-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var inp = document.getElementById('api-param-primary');
      var val = inp ? inp.value.trim() : '';
      var url = '/api/roblox?action=' + encodeURIComponent(active.id);
      if (active.id === 'user-by-username') url += '&username=' + encodeURIComponent(val);
      else if (active.id === 'user-search') url += '&keyword=' + encodeURIComponent(val);
      else if (active.id === 'presence' || active.id === 'avatar-full') url += '&ids=' + encodeURIComponent(val);
      else if (active.id === 'game' || active.id === 'place-to-universe' || active.id === 'servers') url += '&placeId=' + encodeURIComponent(val);
      else if (active.id === 'gamepasses' || active.id === 'badges-universe') url += '&universeId=' + encodeURIComponent(val);
      else if (active.id === 'group' || active.id === 'group-members' || active.id === 'group-funds') url += '&groupId=' + encodeURIComponent(val);
      else if (active.id === 'catalog-item') url += '&assetId=' + encodeURIComponent(val);
      else if (active.id !== 'roblox-status') url += '&id=' + encodeURIComponent(val);

      st.apiLoading = true;
      var started = Date.now();
      AG.views.renderApiExplorer(el);
      try {
        var res = await AG.api(url);
        st.apiLastResponse = res;
        st.apiLastLatency = Date.now() - started;
        st.apiLoading = false;
        AG.views.renderApiExplorer(el);
      } catch (err) {
        st.apiLastResponse = { ok: false, error: err.message };
        st.apiLastLatency = Date.now() - started;
        st.apiLoading = false;
        AG.toast(err.message, 'error');
        AG.views.renderApiExplorer(el);
      }
    });
  };
})();
