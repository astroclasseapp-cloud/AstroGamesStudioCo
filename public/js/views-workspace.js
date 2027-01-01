(function () {
  'use strict';

  var AG = window.AG;
  var I = window.AGIcon;

  var PRIORITY_META = {
    low: { label: 'Basse', cls: 'badge' },
    normal: { label: 'Normale', cls: 'badge badge-blue' },
    high: { label: 'Haute', cls: 'badge badge-amber' },
    urgent: { label: 'Urgente', cls: 'badge badge-crimson' }
  };

  var TASK_COLS = [
    { id: 'todo', label: 'À faire', color: 'var(--text-muted)' },
    { id: 'in_progress', label: 'En cours', color: 'var(--blue)' },
    { id: 'review', label: 'En révision', color: 'var(--amber)' },
    { id: 'done', label: 'Terminé', color: 'var(--sage)' }
  ];

  // ==================== LOGIN SCREEN ====================
  AG.views.renderLogin = function (root) {
    var dark = AG.getTheme() === 'dark';
    root.innerHTML =
      '<div class="login-screen">' +
        '<div class="login-brand-top">' +
          '<span class="brand-mark">' + I('astro', 18) + '</span>' +
          '<span>' + AG.esc(AG.state.settings.studioName || 'AstroGames Studio') + '</span>' +
        '</div>' +
        '<div class="login-topbar">' +
          '<a class="btn btn-secondary btn-sm" href="/" id="login-back-site">← Retour au site</a>' +
          '<button class="btn btn-secondary btn-sm" type="button" id="login-theme-toggle">' +
            I(dark ? 'sun' : 'moon', 15) + '<span>' + (dark ? 'Clair' : 'Sombre') + '</span>' +
          '</button>' +
        '</div>' +
        '<div class="login-card">' +
          '<div class="login-emblem">' + I('astro', 28) + '</div>' +
          '<h1 class="login-title">Bienvenue sur AstroGames</h1>' +
          '<p class="login-subtitle">Connectez-vous pour accéder à l’espace de gestion du studio Roblox, aux revenus, aux tâches et à l’équipe.</p>' +
          '<div id="login-error-box"></div>' +
          '<form id="login-form">' +
            '<div class="field">' +
              '<label class="field-label" for="login-username">Identifiant</label>' +
              '<input class="input" id="login-username" name="username" type="text" autocomplete="username" placeholder="Ex : Astroclasse" required autofocus />' +
            '</div>' +
            '<div class="field">' +
              '<label class="field-label" for="login-password">Mot de passe</label>' +
              '<div class="input-group">' +
                '<input class="input" id="login-password" name="password" type="password" autocomplete="current-password" placeholder="Votre mot de passe" required />' +
                '<button class="input-suffix-btn" type="button" id="toggle-pwd-vis" aria-label="Afficher le mot de passe">' + I('eye', 16) + '</button>' +
              '</div>' +
            '</div>' +
            '<button class="btn btn-primary btn-full" type="submit" id="login-submit" style="margin-top:6px;padding:10px 14px;">' +
              I('lock', 15) + '<span>Se connecter au studio</span>' +
            '</button>' +
          '</form>' +
          '<div class="login-footer">' +
            I('shield', 13) + '<span>Accès protégé • Gestion des comptes réservée à Astroclasse</span>' +
          '</div>' +
        '</div>' +
      '</div>';

    document.getElementById('login-theme-toggle').addEventListener('click', function () {
      AG.toggleTheme();
      AG.views.renderLogin(root);
    });

    var pwdInput = document.getElementById('login-password');
    var pwdBtn = document.getElementById('toggle-pwd-vis');
    pwdBtn.addEventListener('click', function () {
      var show = pwdInput.type === 'password';
      pwdInput.type = show ? 'text' : 'password';
      pwdBtn.innerHTML = I(show ? 'eyeOff' : 'eye', 16);
    });

    document.getElementById('login-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var errBox = document.getElementById('login-error-box');
      var submit = document.getElementById('login-submit');
      errBox.innerHTML = '';
      submit.disabled = true;
      submit.innerHTML = '<span>Connexion…</span>';

      try {
        var username = document.getElementById('login-username').value.trim();
        var password = pwdInput.value;
        var codeEl = document.getElementById('login-code');
        var res = await AG.api('/api/auth?action=login', {
          method: 'POST',
          body: { username: username, password: password, code: codeEl ? codeEl.value.trim() : undefined }
        });
        if (res.needs2fa) {
          // Double authentification activée sur ce compte : on demande le code avant d'ouvrir la session.
          AG.askLoginCode(document.getElementById('login-form'));
          submit.disabled = false;
          submit.innerHTML = I('lock', 15) + '<span>Se connecter au studio</span>';
          return;
        }
        AG.state.authenticated = true;
        AG.state.user = res.user;
        AG.state.settings = res.settings || AG.state.settings;
        AG.state.storageMode = res.storageMode || 'tmp';
        AG.state.usingDefaultSecret = Boolean(res.usingDefaultSecret);
        AG.state.robloxCookieConfigured = Boolean(res.robloxCookieConfigured);
        AG.state.roleLabels = res.roleLabels || {};
        AG.state.allPermissions = res.allPermissions || [];
        await AG.app.loadSnapshot();
        AG.app.navigate('dashboard');
        AG.toast('Bienvenue, ' + (res.user.displayName || res.user.username) + ' !', 'success');
      } catch (err) {
        errBox.innerHTML = '<div class="login-error">' + I('alert', 16) + '<span>' + AG.esc(err.message) + '</span></div>';
        submit.disabled = false;
        submit.innerHTML = I('lock', 15) + '<span>Se connecter au studio</span>';
      }
    });
  };

  // ==================== DASHBOARD (Overview) ====================
  AG.views.renderDashboard = function (el) {
    var st = AG.state;
    var u = st.user || {};
    var totalRevNet = (st.revenues || []).reduce(function (a, r) { return a + Number(r.netRobux || 0); }, 0);
    var pendingCom = (st.commissions || [])
      .filter(function (c) { return c.status === 'pending' || c.status === 'approved'; })
      .reduce(function (a, c) { return a + Number(c.commissionRobux || 0); }, 0);
    var openTasks = (st.tasks || []).filter(function (t) { return t.status !== 'done'; });
    var urgentTasks = openTasks.filter(function (t) { return t.priority === 'high' || t.priority === 'urgent'; });

    var totalCcu = 0;
    var totalVisits = 0;
    (st.games || []).forEach(function (g) {
      var live = st.liveGames[g.universeId];
      if (live) {
        totalCcu += Number(live.playing || 0);
        totalVisits += Number(live.visits || 0);
      }
    });

    var series = AG.buildMonthlySeries(6);
    var pinnedNotes = (st.notes || []).filter(function (n) { return n.pinned; }).slice(0, 3);
    var nextTasks = openTasks.slice(0, 5);
    var hour = new Date().getHours();
    var greet = hour < 12 ? 'Bonjour' : (hour < 18 ? 'Bon après-midi' : 'Bonsoir');

    el.innerHTML =
      '<div class="hero-greeting">' +
        '<h1><span class="hero-spark">' + I('astro', 32) + '</span>' + greet + ', ' + AG.esc(u.displayName || u.username) + '</h1>' +
        '<p>' + AG.esc(st.settings.studioName) + ' — pilotage en temps réel de vos jeux Roblox, revenus et équipes.</p>' +
        '<form class="claude-prompt-box" id="quick-cmd-form">' +
          '<div class="claude-prompt-input-row">' +
            '<input class="claude-prompt-input" id="quick-cmd-input" placeholder="Rechercher un pseudo Roblox, importer un Place ID ou créer une tâche…" />' +
            '<button class="send-circle" type="submit" title="Exécuter">' + I('send', 16) + '</button>' +
          '</div>' +
          '<div class="claude-prompt-footer">' +
            '<div class="prompt-chips">' +
              '<button type="button" class="prompt-chip" data-quick-route="tasks" data-quick-act="new-task">' + I('plus', 12) + ' Nouvelle tâche</button>' +
              '<button type="button" class="prompt-chip" data-quick-route="notes" data-quick-act="new-note">' + I('note', 12) + ' Nouvelle note</button>' +
              '<button type="button" class="prompt-chip" data-quick-route="commissions">' + I('wallet', 12) + ' Commissions</button>' +
              '<button type="button" class="prompt-chip" data-quick-route="api">' + I('code', 12) + ' Explorer l’API Roblox</button>' +
              '<button type="button" class="prompt-chip" data-quick-route="chat">' + I('chat', 12) + ' Chat d’équipe</button>' +
            '</div>' +
            '<span class="badge">' + (st.storageMode === 'blob' ? 'Vercel Blob actif' : (st.storageMode === 'kv' ? 'Cloud Redis actif' : 'Mode local /tmp')) + '</span>' +
          '</div>' +
        '</form>' +
      '</div>' +

      (st.storageMode !== 'blob' && st.storageMode !== 'kv' && AG.isOwner()
        ? '<div class="callout callout-amber mb-3">' +
            I('alert', 16) +
            '<div><strong>Persistance temporaire active (/tmp) :</strong> pour conserver durablement les comptes, messages et revenus sur Vercel après redémarrage, connectez un <strong>Store Vercel Blob</strong> dans l’onglet Storage (voir <code>VERCEL_DEPLOY.md</code>).</div>' +
          '</div>'
        : '') +

      '<div class="grid-4 mb-4">' +
        '<div class="kpi-card">' +
          '<div class="kpi-top"><span class="kpi-label">Joueurs actifs (CCU)</span><span class="kpi-icon accent">' + I('activity', 16) + '</span></div>' +
          '<div class="kpi-value">' + (totalCcu > 0 ? AG.fmtCompact(totalCcu) : '—') + '</div>' +
          '<div class="kpi-sub">' + (totalVisits > 0 ? AG.fmtCompact(totalVisits) + ' visites cumulées' : '<a href="#games" data-nav="games">Actualiser via API Roblox</a>') + '</div>' +
        '</div>' +
        '<div class="kpi-card">' +
          '<div class="kpi-top"><span class="kpi-label">Revenus studio nets</span><span class="kpi-icon sage">' + I('trending', 16) + '</span></div>' +
          '<div class="kpi-value">' + AG.fmtCompact(totalRevNet) + ' R$</div>' +
          '<div class="kpi-sub">≈ ' + AG.fmtFiat(totalRevNet) + ' (DevEx)</div>' +
        '</div>' +
        '<div class="kpi-card">' +
          '<div class="kpi-top"><span class="kpi-label">Commissions en cours</span><span class="kpi-icon amber">' + I('wallet', 16) + '</span></div>' +
          '<div class="kpi-value">' + AG.fmtCompact(pendingCom) + ' R$</div>' +
          '<div class="kpi-sub">' + (st.commissions || []).filter(function (c) { return c.status !== 'paid' && c.status !== 'cancelled'; }).length + ' dossier(s) à régler</div>' +
        '</div>' +
        '<div class="kpi-card">' +
          '<div class="kpi-top"><span class="kpi-label">Tâches ouvertes</span><span class="kpi-icon blue">' + I('tasks', 16) + '</span></div>' +
          '<div class="kpi-value">' + openTasks.length + '</div>' +
          '<div class="kpi-sub">' + urgentTasks.length + ' prioritaire(s) • ' + (st.users || []).length + ' compte(s)</div>' +
        '</div>' +
      '</div>' +

      '<div class="grid-asymmetric mb-4">' +
        '<div class="card">' +
          '<div class="card-header">' +
            '<div><h2 class="card-title">Revenus & Commissions</h2><div class="card-subtitle">Évolution mensuelle sur les 6 derniers mois</div></div>' +
            '<button class="btn btn-secondary btn-sm" data-nav="revenues">Voir détails</button>' +
          '</div>' +
          AG.renderAreaChartSvg(series) +
        '</div>' +
        '<div class="card">' +
          '<div class="card-header">' +
            '<div><h2 class="card-title">Prochaines tâches</h2><div class="card-subtitle">Assignées à l’équipe</div></div>' +
            '<button class="btn btn-secondary btn-sm" data-nav="tasks">Kanban</button>' +
          '</div>' +
          (nextTasks.length
            ? '<div style="display:flex;flex-direction:column;gap:9px;">' +
                nextTasks.map(function (t) {
                  var p = PRIORITY_META[t.priority] || PRIORITY_META.normal;
                  return '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 10px;border:1px solid var(--border);border-radius:10px;background:var(--bg-elevated);">' +
                    '<div style="min-width:0;">' +
                      '<div style="font-size:13px;font-weight:550;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + AG.esc(t.title) + '</div>' +
                      '<div style="font-size:11.5px;color:var(--text-muted);">' + AG.esc(t.assignee || 'Non assignée') + (t.dueDate ? ' • ' + AG.fmtDate(t.dueDate) : '') + '</div>' +
                    '</div>' +
                    '<span class="' + p.cls + '">' + p.label + '</span>' +
                  '</div>';
                }).join('') +
              '</div>'
            : '<div class="empty-state" style="padding:24px;"><span>Aucune tâche pour le moment.</span></div>') +
        '</div>' +
      '</div>' +

      '<div class="grid-2">' +
        '<div class="card">' +
          '<div class="card-header">' +
            '<div><h2 class="card-title">Notes épinglées</h2><div class="card-subtitle">Rappels et consignes par personne</div></div>' +
            '<button class="btn btn-secondary btn-sm" data-nav="notes">Toutes les notes</button>' +
          '</div>' +
          (pinnedNotes.length
            ? '<div style="display:flex;flex-direction:column;gap:10px;">' +
                pinnedNotes.map(function (n) {
                  return '<div style="padding:12px;border:1px solid var(--border);border-left:3px solid var(--accent);border-radius:10px;background:var(--bg-elevated);">' +
                    '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">' +
                      '<strong style="font-size:13.5px;">' + AG.esc(n.title) + '</strong>' +
                      '<span class="badge">Pour : ' + AG.esc(n.targetPerson || 'Équipe') + '</span>' +
                    '</div>' +
                    '<div style="font-size:12.5px;color:var(--text-secondary);white-space:pre-line;">' + AG.esc(n.content.slice(0, 170)) + (n.content.length > 170 ? '…' : '') + '</div>' +
                  '</div>';
                }).join('') +
              '</div>'
            : '<div class="empty-state" style="padding:20px;"><span>Aucune note épinglée</span></div>') +
        '</div>' +
        '<div class="card">' +
          '<div class="card-header">' +
            '<div><h2 class="card-title">Jeux Roblox suivis</h2><div class="card-subtitle">Données live depuis l’API Roblox</div></div>' +
            '<button class="btn btn-secondary btn-sm" id="dash-refresh-games">' + I('refresh', 13) + ' Actualiser</button>' +
          '</div>' +
          ((st.games || []).length
            ? '<div style="display:flex;flex-direction:column;gap:10px;">' +
                st.games.slice(0, 4).map(function (g) {
                  var live = st.liveGames[g.universeId];
                  return '<div style="display:flex;align-items:center;gap:12px;padding:9px 10px;border:1px solid var(--border);border-radius:10px;background:var(--bg-elevated);">' +
                    '<div class="game-icon" style="width:42px;height:42px;border-radius:9px;">' +
                      (live && live.iconUrl ? '<img src="' + AG.esc(live.iconUrl) + '" alt="" />' : I('gamepad', 18)) +
                    '</div>' +
                    '<div style="min-width:0;flex:1;">' +
                      '<div style="font-weight:600;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + AG.esc(live ? live.name : g.title) + '</div>' +
                      '<div style="font-size:11.5px;color:var(--text-muted);">' + (g.placeId ? 'Place ID : ' + AG.esc(g.placeId) : 'En développement') + '</div>' +
                    '</div>' +
                    '<div style="text-align:right;white-space:nowrap;">' +
                      '<div style="font-weight:600;font-size:13px;">' + (live ? AG.fmtCompact(live.playing) + ' CCU' : '—') + '</div>' +
                      '<div style="font-size:11px;color:var(--text-muted);">' + (live ? AG.fmtCompact(live.visits) + ' visites' : g.status) + '</div>' +
                    '</div>' +
                  '</div>';
                }).join('') +
              '</div>'
            : '<div class="empty-state" style="padding:20px;"><span>Ajoutez votre premier jeu dans l’onglet Jeux & Stats</span></div>') +
        '</div>' +
      '</div>';

    // Quick command bar logic
    var form = document.getElementById('quick-cmd-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var val = (document.getElementById('quick-cmd-input').value || '').trim();
        if (!val) return;
        if (/^\d{6,15}$/.test(val)) {
          AG.state.apiActiveEndpoint = 'game';
          AG.app.navigate('api');
          setTimeout(function () {
            var inp = document.getElementById('api-param-primary');
            if (inp) inp.value = val;
          }, 80);
          return;
        }
        if (val.toLowerCase().startsWith('tache:') || val.toLowerCase().startsWith('tâche:')) {
          AG.views.openTaskModal({ title: val.split(':').slice(1).join(':').trim() });
          return;
        }
        if (val.toLowerCase().startsWith('note:')) {
          AG.views.openNoteModal({ title: val.split(':').slice(1).join(':').trim() });
          return;
        }
        AG.state.apiActiveEndpoint = 'user-by-username';
        AG.app.navigate('api');
        setTimeout(function () {
          var inp = document.getElementById('api-param-primary');
          var run = document.getElementById('api-run-btn');
          if (inp) inp.value = val.replace(/^@/, '');
          if (run) run.click();
        }, 120);
      });
    }

    el.querySelectorAll('[data-quick-route]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var r = btn.getAttribute('data-quick-route');
        var act = btn.getAttribute('data-quick-act');
        AG.app.navigate(r);
        if (act === 'new-task') setTimeout(function () { AG.views.openTaskModal(); }, 60);
        if (act === 'new-note') setTimeout(function () { AG.views.openNoteModal(); }, 60);
      });
    });

    el.querySelectorAll('[data-nav]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        AG.app.navigate(btn.getAttribute('data-nav'));
      });
    });

    var refBtn = document.getElementById('dash-refresh-games');
    if (refBtn) {
      refBtn.addEventListener('click', async function () {
        refBtn.disabled = true;
        await AG.app.refreshLiveGames();
        AG.app.renderCurrentView();
      });
    }
  };

  // ==================== CHAT D'ÉQUIPE ====================
  AG.views.renderChat = function (el) {
    var st = AG.state;
    var channels = st.channels || [];
    if (!channels.some(function (c) { return c.id === st.activeChannel; }) && channels[0]) {
      st.activeChannel = channels[0].id;
    }
    var activeCh = channels.find(function (c) { return c.id === st.activeChannel; }) || { id: 'general', name: 'général', description: '' };
    var msgs = (st.messages || []).filter(function (m) { return m.channelId === activeCh.id; });
    var meName = (st.user && (st.user.displayName || st.user.username)) || '';

    el.innerHTML =
      '<div class="chat-layout">' +
        '<aside class="chat-channels">' +
          '<div class="chat-channels-header">' +
            '<strong style="font-size:13px;">Salons du studio</strong>' +
            (AG.isOwner() ? '<button class="btn-icon" id="chat-add-channel" title="Nouveau salon">' + I('plus', 15) + '</button>' : '') +
          '</div>' +
          '<div class="chat-channel-list">' +
            channels.map(function (ch) {
              return '<button class="chat-channel-btn' + (ch.id === activeCh.id ? ' active' : '') + '" data-ch="' + AG.esc(ch.id) + '">' +
                I('hash', 14) + '<span>' + AG.esc(ch.name) + '</span>' +
              '</button>';
            }).join('') +
          '</div>' +
        '</aside>' +
        '<section class="chat-main">' +
          '<div class="chat-main-header">' +
            '<div style="min-width:0;">' +
              '<div style="display:flex;align-items:center;gap:6px;font-weight:600;font-size:15px;">' + I('hash', 15) + AG.esc(activeCh.name) + '</div>' +
              '<div style="font-size:12px;color:var(--text-muted);">' + AG.esc(activeCh.description || 'Salon de discussion interne') + '</div>' +
            '</div>' +
            '<button class="btn btn-secondary btn-sm" id="chat-refresh-btn">' + I('refresh', 13) + ' Actualiser</button>' +
          '</div>' +
          '<div class="chat-messages" id="chat-messages-scroll">' +
            (msgs.length
              ? msgs.map(function (m) {
                  var reactionsHtml = Object.keys(m.reactions || {}).map(function (em) {
                    var who = m.reactions[em] || [];
                    var mine = who.indexOf(meName) !== -1;
                    return '<button class="reaction-pill' + (mine ? ' mine' : '') + '" data-react-msg="' + AG.esc(m.id) + '" data-react-emoji="' + AG.esc(em) + '" title="' + AG.esc(who.join(', ')) + '">' + AG.esc(em) + ' <span>' + who.length + '</span></button>';
                  }).join('');
                  var canDel = AG.isOwner() || (st.user && m.authorId === st.user.id);
                  return '<div class="chat-msg' + (m.pinned ? ' pinned' : '') + '">' +
                    AG.avatarHtml(m.authorName, m.authorAvatar) +
                    '<div class="chat-msg-body">' +
                      '<div class="chat-msg-head">' +
                        '<span class="chat-msg-author">' + AG.esc(m.authorName) + '</span>' +
                        (m.authorRole ? '<span class="badge" style="font-size:10.5px;padding:1px 7px;">' + AG.esc(m.authorRole) + '</span>' : '') +
                        '<span class="chat-msg-time">' + AG.fmtTime(m.createdAt) + '</span>' +
                        (m.pinned ? '<span class="badge badge-accent" style="font-size:10.5px;padding:1px 7px;">' + I('pin', 10) + ' Épinglé</span>' : '') +
                      '</div>' +
                      (m.replyTo ? '<div class="chat-reply-quote">En réponse à <strong>' + AG.esc(m.replyTo.authorName) + '</strong> : ' + AG.esc(m.replyTo.snippet) + '</div>' : '') +
                      '<div class="chat-msg-text">' + AG.formatRichText(m.content) + '</div>' +
                      (reactionsHtml ? '<div class="chat-reactions">' + reactionsHtml + '</div>' : '') +
                    '</div>' +
                    '<div class="chat-msg-actions">' +
                      '<button class="chat-react-btn" data-react-msg="' + AG.esc(m.id) + '" data-react-emoji="👍" title="J’aime">👍</button>' +
                      '<button class="chat-react-btn" data-react-msg="' + AG.esc(m.id) + '" data-react-emoji="🔥" title="Top">🔥</button>' +
                      '<button class="chat-react-btn" data-react-msg="' + AG.esc(m.id) + '" data-react-emoji="🚀" title="Go">🚀</button>' +
                      '<button class="chat-react-btn" data-reply-id="' + AG.esc(m.id) + '" title="Répondre">' + I('reply', 13) + '</button>' +
                      '<button class="chat-react-btn" data-pin-id="' + AG.esc(m.id) + '" title="Épingler">' + I('pin', 13) + '</button>' +
                      (canDel ? '<button class="chat-react-btn" data-del-msg="' + AG.esc(m.id) + '" title="Supprimer" style="color:var(--crimson);">' + I('trash', 13) + '</button>' : '') +
                    '</div>' +
                  '</div>';
                }).join('')
              : '<div class="empty-state"><div class="empty-icon">' + I('chat', 20) + '</div><strong>Aucun message dans #' + AG.esc(activeCh.name) + '</strong><span>Envoyez le premier message à l’équipe !</span></div>') +
          '</div>' +
          '<div class="chat-composer-wrap">' +
            (st.chatReplyTo
              ? '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;padding:6px 10px;background:var(--bg-elevated);border-radius:8px;font-size:12px;">' +
                  '<span>Réponse à <strong>' + AG.esc(st.chatReplyTo.authorName) + '</strong> : ' + AG.esc(st.chatReplyTo.snippet) + '</span>' +
                  '<button class="btn-icon" id="cancel-reply-btn">' + I('close', 13) + '</button>' +
                '</div>'
              : '') +
            '<form class="chat-composer" id="chat-send-form">' +
              '<textarea id="chat-input" rows="1" placeholder="Écrire un message dans #' + AG.esc(activeCh.name) + '… (Entrée pour envoyer, Maj+Entrée pour nouvelle ligne)"></textarea>' +
              '<button class="send-circle" type="submit" title="Envoyer">' + I('send', 16) + '</button>' +
            '</form>' +
          '</div>' +
        '</section>' +
      '</div>';

    var scroller = document.getElementById('chat-messages-scroll');
    if (scroller) scroller.scrollTop = scroller.scrollHeight;

    el.querySelectorAll('[data-ch]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        st.activeChannel = btn.getAttribute('data-ch');
        st.chatReplyTo = null;
        await AG.app.loadChat();
        AG.views.renderChat(el);
      });
    });

    document.getElementById('chat-refresh-btn').addEventListener('click', async function () {
      await AG.app.loadChat();
      AG.views.renderChat(el);
    });

    var addChBtn = document.getElementById('chat-add-channel');
    if (addChBtn) {
      addChBtn.addEventListener('click', function () {
        AG.openModal({
          title: 'Nouveau salon de discussion',
          bodyHtml:
            '<form id="new-ch-form">' +
              '<div class="field"><label class="field-label">Nom du salon</label><input class="input" id="ch-name" placeholder="ex: gfx-builds" required /></div>' +
              '<div class="field"><label class="field-label">Description</label><input class="input" id="ch-desc" placeholder="À quoi sert ce salon ?" /></div>' +
            '</form>',
          footerHtml: '<button class="btn btn-secondary" data-close-modal>Annuler</button><button class="btn btn-primary" id="ch-save-btn">Créer</button>',
          onMount: function (modal, close) {
            modal.querySelector('#ch-save-btn').addEventListener('click', async function () {
              try {
                var r = await AG.api('/api/chat?action=channels', {
                  method: 'POST',
                  body: {
                    name: modal.querySelector('#ch-name').value,
                    description: modal.querySelector('#ch-desc').value
                  }
                });
                st.channels.push(r.channel);
                st.activeChannel = r.channel.id;
                close();
                AG.toast('Salon #' + r.channel.name + ' créé.', 'success');
                AG.views.renderChat(el);
              } catch (err) { AG.toast(err.message, 'error'); }
            });
          }
        });
      });
    }

    var cancelReply = document.getElementById('cancel-reply-btn');
    if (cancelReply) {
      cancelReply.addEventListener('click', function () {
        st.chatReplyTo = null;
        AG.views.renderChat(el);
      });
    }

    var input = document.getElementById('chat-input');
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        document.getElementById('chat-send-form').requestSubmit();
      }
    });

    document.getElementById('chat-send-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var txt = input.value.trim();
      if (!txt) return;
      input.disabled = true;
      try {
        var r = await AG.api('/api/chat?action=messages', {
          method: 'POST',
          body: {
            channelId: activeCh.id,
            content: txt,
            replyTo: st.chatReplyTo
          }
        });
        st.messages.push(r.message);
        st.chatReplyTo = null;
        AG.views.renderChat(el);
      } catch (err) {
        input.disabled = false;
        AG.toast(err.message, 'error');
      }
    });

    el.querySelectorAll('[data-react-msg]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        try {
          var r = await AG.api('/api/chat?action=react', {
            method: 'POST',
            body: { messageId: btn.getAttribute('data-react-msg'), emoji: btn.getAttribute('data-react-emoji') }
          });
          var idx = st.messages.findIndex(function (x) { return x.id === r.message.id; });
          if (idx !== -1) st.messages[idx] = r.message;
          AG.views.renderChat(el);
        } catch (err) { AG.toast(err.message, 'error'); }
      });
    });

    el.querySelectorAll('[data-pin-id]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        try {
          var r = await AG.api('/api/chat?action=pin', {
            method: 'POST',
            body: { messageId: btn.getAttribute('data-pin-id') }
          });
          var idx = st.messages.findIndex(function (x) { return x.id === r.message.id; });
          if (idx !== -1) st.messages[idx] = r.message;
          AG.views.renderChat(el);
        } catch (err) { AG.toast(err.message, 'error'); }
      });
    });

    el.querySelectorAll('[data-reply-id]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var msg = st.messages.find(function (x) { return x.id === btn.getAttribute('data-reply-id'); });
        if (msg) {
          st.chatReplyTo = { id: msg.id, authorName: msg.authorName, snippet: msg.content.slice(0, 90) };
          AG.views.renderChat(el);
          var inp = document.getElementById('chat-input');
          if (inp) inp.focus();
        }
      });
    });

    el.querySelectorAll('[data-del-msg]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var id = btn.getAttribute('data-del-msg');
        try {
          await AG.api('/api/chat?action=messages&id=' + encodeURIComponent(id), { method: 'DELETE' });
          st.messages = st.messages.filter(function (x) { return x.id !== id; });
          AG.views.renderChat(el);
        } catch (err) { AG.toast(err.message, 'error'); }
      });
    });
  };

  // ==================== TÂCHES (Kanban + Liste) ====================
  AG.views.openTaskModal = function (existing) {
    var t = existing && existing.id ? existing : Object.assign({
      title: '', description: '', assignee: (AG.state.user && AG.state.user.displayName) || 'Astroclasse',
      status: 'todo', priority: 'normal', category: 'Script', dueDate: ''
    }, existing || {});
    var isEdit = Boolean(t.id);
    var people = AG.getPeopleSuggestions();

    AG.openModal({
      title: isEdit ? 'Modifier la tâche' : 'Nouvelle tâche',
      bodyHtml:
        '<form id="task-modal-form">' +
          '<div class="field"><label class="field-label">Titre de la tâche *</label><input class="input" id="tk-title" value="' + AG.esc(t.title) + '" placeholder="Ex : Corriger le bug de téléportation" required /></div>' +
          '<div class="field"><label class="field-label">Description</label><textarea class="textarea" id="tk-desc" placeholder="Détails, critères de validation, liens…">' + AG.esc(t.description) + '</textarea></div>' +
          '<div class="form-row">' +
            '<div class="field"><label class="field-label">Assignée à (personne / équipe)</label><input class="input" id="tk-assignee" list="tk-people-list" value="' + AG.esc(t.assignee) + '" placeholder="Nom du membre" />' +
              '<datalist id="tk-people-list">' + people.map(function (p) { return '<option value="' + AG.esc(p) + '">'; }).join('') + '</datalist>' +
            '</div>' +
            '<div class="field"><label class="field-label">Catégorie</label>' +
              '<select class="select" id="tk-cat">' +
                ['Script', 'Build', 'UI/UX', 'GFX', 'Audio', 'QA', 'Marketing', 'Recrutement', 'Admin', 'Infra', 'Management'].map(function (c) {
                  return '<option value="' + c + '"' + (t.category === c ? ' selected' : '') + '>' + c + '</option>';
                }).join('') +
              '</select>' +
            '</div>' +
          '</div>' +
          '<div class="form-row-3">' +
            '<div class="field"><label class="field-label">Statut</label>' +
              '<select class="select" id="tk-status">' +
                TASK_COLS.map(function (c) {
                  return '<option value="' + c.id + '"' + (t.status === c.id ? ' selected' : '') + '>' + c.label + '</option>';
                }).join('') +
              '</select>' +
            '</div>' +
            '<div class="field"><label class="field-label">Priorité</label>' +
              '<select class="select" id="tk-priority">' +
                Object.keys(PRIORITY_META).map(function (k) {
                  return '<option value="' + k + '"' + (t.priority === k ? ' selected' : '') + '>' + PRIORITY_META[k].label + '</option>';
                }).join('') +
              '</select>' +
            '</div>' +
            '<div class="field"><label class="field-label">Échéance</label><input class="input" id="tk-due" type="date" value="' + AG.esc(t.dueDate) + '" /></div>' +
          '</div>' +
        '</form>',
      footerHtml:
        (isEdit ? '<button class="btn btn-danger" id="tk-delete-btn" style="margin-right:auto;">' + I('trash', 14) + ' Supprimer</button>' : '') +
        '<button class="btn btn-secondary" data-close-modal>Annuler</button>' +
        '<button class="btn btn-primary" id="tk-save-btn">' + (isEdit ? 'Enregistrer' : 'Créer la tâche') + '</button>',
      onMount: function (modal, close) {
        modal.querySelector('#tk-save-btn').addEventListener('click', async function () {
          var payload = {
            id: t.id,
            title: modal.querySelector('#tk-title').value.trim(),
            description: modal.querySelector('#tk-desc').value.trim(),
            assignee: modal.querySelector('#tk-assignee').value.trim(),
            category: modal.querySelector('#tk-cat').value,
            status: modal.querySelector('#tk-status').value,
            priority: modal.querySelector('#tk-priority').value,
            dueDate: modal.querySelector('#tk-due').value
          };
          if (!payload.title) return AG.toast('Le titre est obligatoire.', 'error');
          try {
            if (isEdit) {
              var r = await AG.api('/api/studio?resource=tasks', { method: 'PATCH', body: payload });
              var idx = AG.state.tasks.findIndex(function (x) { return x.id === t.id; });
              if (idx !== -1) AG.state.tasks[idx] = r.item;
              AG.toast('Tâche mise à jour.', 'success');
            } else {
              var c = await AG.api('/api/studio?resource=tasks', { method: 'POST', body: payload });
              AG.state.tasks.unshift(c.item);
              AG.toast('Tâche créée pour ' + payload.assignee + '.', 'success');
            }
            close();
            if (AG.state.route === 'tasks' || AG.state.route === 'dashboard') AG.app.renderCurrentView();
          } catch (err) { AG.toast(err.message, 'error'); }
        });
        var del = modal.querySelector('#tk-delete-btn');
        if (del) {
          del.addEventListener('click', async function () {
            try {
              await AG.api('/api/studio?resource=tasks&id=' + encodeURIComponent(t.id), { method: 'DELETE' });
              AG.state.tasks = AG.state.tasks.filter(function (x) { return x.id !== t.id; });
              close();
              AG.toast('Tâche supprimée.', 'success');
              AG.app.renderCurrentView();
            } catch (err) { AG.toast(err.message, 'error'); }
          });
        }
      }
    });
  };

  AG.views.renderTasks = function (el) {
    var st = AG.state;
    var me = (st.user && (st.user.displayName || st.user.username) || '').toLowerCase();
    var allTasks = st.tasks || [];
    var assignees = [];
    allTasks.forEach(function (t) {
      if (t.assignee && assignees.indexOf(t.assignee) === -1) assignees.push(t.assignee);
    });

    var filtered = allTasks.filter(function (t) {
      if (st.taskFilter === 'mine' && String(t.assignee || '').toLowerCase() !== me) return false;
      if (st.taskFilter === 'urgent' && t.priority !== 'high' && t.priority !== 'urgent') return false;
      if (st.taskAssigneeFilter && t.assignee !== st.taskAssigneeFilter) return false;
      if (st.taskSearch) {
        var q = st.taskSearch.toLowerCase();
        if ((t.title + ' ' + t.description + ' ' + t.assignee + ' ' + t.category).toLowerCase().indexOf(q) === -1) return false;
      }
      return true;
    });

    var boardHtml = '';
    if (st.taskView === 'kanban') {
      boardHtml = '<div class="kanban-board">' + TASK_COLS.map(function (col) {
        var colTasks = filtered.filter(function (t) { return t.status === col.id; });
        return '<div class="kanban-col" data-col="' + col.id + '">' +
          '<div class="kanban-col-head">' +
            '<span class="kanban-col-title"><span class="status-dot" style="color:' + col.color + ';"></span>' + col.label + '</span>' +
            '<span class="badge">' + colTasks.length + '</span>' +
          '</div>' +
          colTasks.map(function (t) {
            var p = PRIORITY_META[t.priority] || PRIORITY_META.normal;
            return '<div class="task-card" draggable="true" data-task-id="' + AG.esc(t.id) + '">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px;">' +
                '<span class="' + p.cls + '">' + p.label + '</span>' +
                '<span style="font-size:11px;color:var(--text-muted);">' + AG.esc(t.category || 'Dev') + '</span>' +
              '</div>' +
              '<div class="task-title">' + AG.esc(t.title) + '</div>' +
              (t.description ? '<div class="task-desc">' + AG.esc(t.description) + '</div>' : '') +
              '<div class="task-meta">' +
                '<span style="display:inline-flex;align-items:center;gap:5px;">' + AG.avatarHtml(t.assignee || '?', '', 'avatar-sm') + AG.esc(t.assignee || 'Non assignée') + '</span>' +
                (t.dueDate ? '<span>' + AG.fmtDate(t.dueDate) + '</span>' : '') +
              '</div>' +
            '</div>';
          }).join('') +
        '</div>';
      }).join('') + '</div>';
    } else {
      boardHtml = '<div class="table-wrap"><table><thead><tr>' +
        '<th>Tâche</th><th>Assignée à</th><th>Catégorie</th><th>Priorité</th><th>Statut</th><th>Échéance</th><th></th>' +
      '</tr></thead><tbody>' +
      (filtered.length
        ? filtered.map(function (t) {
            var p = PRIORITY_META[t.priority] || PRIORITY_META.normal;
            var col = TASK_COLS.find(function (c) { return c.id === t.status; }) || TASK_COLS[0];
            return '<tr>' +
              '<td><strong>' + AG.esc(t.title) + '</strong>' + (t.description ? '<div class="td-muted" style="font-size:12px;">' + AG.esc(t.description.slice(0, 70)) + '</div>' : '') + '</td>' +
              '<td>' + AG.esc(t.assignee || '—') + '</td>' +
              '<td><span class="badge">' + AG.esc(t.category || 'Dev') + '</span></td>' +
              '<td><span class="' + p.cls + '">' + p.label + '</span></td>' +
              '<td><span class="badge">' + col.label + '</span></td>' +
              '<td class="td-muted">' + AG.fmtDate(t.dueDate) + '</td>' +
              '<td class="td-right"><button class="btn-icon" data-edit-task="' + AG.esc(t.id) + '">' + I('edit', 14) + '</button></td>' +
            '</tr>';
          }).join('')
        : '<tr><td colspan="7"><div class="empty-state" style="padding:26px;">Aucune tâche trouvée.</div></td></tr>') +
      '</tbody></table></div>';
    }

    el.innerHTML =
      '<div class="page-header">' +
        '<div><h1 class="page-heading">Tâches & Suivi</h1><p class="page-sub">Assignez des missions précises à vos développeurs, builders et recruteurs.</p></div>' +
        '<div class="page-actions">' +
          '<div class="pill-tabs">' +
            '<button class="pill-tab' + (st.taskView === 'kanban' ? ' active' : '') + '" data-tview="kanban">' + I('kanban', 13) + ' Kanban</button>' +
            '<button class="pill-tab' + (st.taskView === 'list' ? ' active' : '') + '" data-tview="list">' + I('list', 13) + ' Liste</button>' +
          '</div>' +
          '<button class="btn btn-primary" id="new-task-btn">' + I('plus', 15) + ' Nouvelle tâche</button>' +
        '</div>' +
      '</div>' +
      '<div class="filter-bar">' +
        '<div class="pill-tabs">' +
          '<button class="pill-tab' + (st.taskFilter === 'all' ? ' active' : '') + '" data-tfilter="all">Toutes (' + allTasks.length + ')</button>' +
          '<button class="pill-tab' + (st.taskFilter === 'mine' ? ' active' : '') + '" data-tfilter="mine">Mes tâches</button>' +
          '<button class="pill-tab' + (st.taskFilter === 'urgent' ? ' active' : '') + '" data-tfilter="urgent">Prioritaires</button>' +
        '</div>' +
        '<select class="select" id="task-assignee-sel" style="width:auto;min-width:170px;">' +
          '<option value="">Toute l’équipe</option>' +
          assignees.map(function (a) { return '<option value="' + AG.esc(a) + '"' + (st.taskAssigneeFilter === a ? ' selected' : '') + '>' + AG.esc(a) + '</option>'; }).join('') +
        '</select>' +
        '<input class="input" id="task-search-inp" style="max-width:240px;" placeholder="Rechercher une tâche…" value="' + AG.esc(st.taskSearch) + '" />' +
      '</div>' +
      boardHtml;

    document.getElementById('new-task-btn').addEventListener('click', function () { AG.views.openTaskModal(); });
    el.querySelectorAll('[data-tview]').forEach(function (b) {
      b.addEventListener('click', function () { st.taskView = b.getAttribute('data-tview'); AG.views.renderTasks(el); });
    });
    el.querySelectorAll('[data-tfilter]').forEach(function (b) {
      b.addEventListener('click', function () { st.taskFilter = b.getAttribute('data-tfilter'); AG.views.renderTasks(el); });
    });
    document.getElementById('task-assignee-sel').addEventListener('change', function (e) {
      st.taskAssigneeFilter = e.target.value; AG.views.renderTasks(el);
    });
    document.getElementById('task-search-inp').addEventListener('input', function (e) {
      st.taskSearch = e.target.value; AG.views.renderTasks(el);
    });

    el.querySelectorAll('.task-card').forEach(function (card) {
      card.addEventListener('click', function () {
        var found = st.tasks.find(function (x) { return x.id === card.getAttribute('data-task-id'); });
        if (found) AG.views.openTaskModal(found);
      });
      card.addEventListener('dragstart', function (e) {
        e.dataTransfer.setData('text/plain', card.getAttribute('data-task-id'));
      });
    });

    el.querySelectorAll('.kanban-col').forEach(function (col) {
      col.addEventListener('dragover', function (e) {
        e.preventDefault();
        col.classList.add('drag-over');
      });
      col.addEventListener('dragleave', function () { col.classList.remove('drag-over'); });
      col.addEventListener('drop', async function (e) {
        e.preventDefault();
        col.classList.remove('drag-over');
        var tid = e.dataTransfer.getData('text/plain');
        var newStatus = col.getAttribute('data-col');
        var t = st.tasks.find(function (x) { return x.id === tid; });
        if (!t || t.status === newStatus) return;
        t.status = newStatus;
        AG.views.renderTasks(el);
        try {
          await AG.api('/api/studio?resource=tasks', { method: 'PATCH', body: { id: tid, status: newStatus } });
          AG.toast('Statut mis à jour.', 'success');
        } catch (err) { AG.toast(err.message, 'error'); }
      });
    });

    el.querySelectorAll('[data-edit-task]').forEach(function (b) {
      b.addEventListener('click', function () {
        var found = st.tasks.find(function (x) { return x.id === b.getAttribute('data-edit-task'); });
        if (found) AG.views.openTaskModal(found);
      });
    });
  };

  // ==================== NOTES (par personne / équipe) ====================
  AG.views.openNoteModal = function (existing) {
    var n = existing && existing.id ? existing : Object.assign({
      title: '', content: '', targetPerson: 'Équipe', color: 'terracotta', tags: [], pinned: false
    }, existing || {});
    var isEdit = Boolean(n.id);
    var people = AG.getPeopleSuggestions();

    AG.openModal({
      title: isEdit ? 'Modifier la note' : 'Nouvelle note',
      bodyHtml:
        '<form id="note-modal-form">' +
          '<div class="field"><label class="field-label">Titre</label><input class="input" id="nt-title" value="' + AG.esc(n.title) + '" placeholder="Ex : Brief pour la refonte UI" /></div>' +
          '<div class="form-row">' +
            '<div class="field"><label class="field-label">Destinataire / Personne concernée</label><input class="input" id="nt-person" list="nt-people" value="' + AG.esc(n.targetPerson) + '" placeholder="Nom du membre ou Équipe" />' +
              '<datalist id="nt-people">' + people.map(function (p) { return '<option value="' + AG.esc(p) + '">'; }).join('') + '</datalist>' +
            '</div>' +
            '<div class="field"><label class="field-label">Couleur d’accent</label>' +
              '<select class="select" id="nt-color">' +
                '<option value="terracotta"' + (n.color === 'terracotta' ? ' selected' : '') + '>Terracotta (Claude)</option>' +
                '<option value="sage"' + (n.color === 'sage' ? ' selected' : '') + '>Sauge</option>' +
                '<option value="amber"' + (n.color === 'amber' ? ' selected' : '') + '>Ambre</option>' +
                '<option value="blue"' + (n.color === 'blue' ? ' selected' : '') + '>Bleu ardoise</option>' +
                '<option value="neutral"' + (n.color === 'neutral' ? ' selected' : '') + '>Neutre</option>' +
              '</select>' +
            '</div>' +
          '</div>' +
          '<div class="field"><label class="field-label">Contenu</label><textarea class="textarea" id="nt-content" style="min-height:130px;" placeholder="Écrivez votre note, consigne ou retour…">' + AG.esc(n.content) + '</textarea></div>' +
          '<div class="form-row">' +
            '<div class="field"><label class="field-label">Tags (séparés par virgule)</label><input class="input" id="nt-tags" value="' + AG.esc((n.tags || []).join(', ')) + '" placeholder="ui, urgent, brief" /></div>' +
            '<div class="field" style="justify-content:flex-end;"><label class="checkbox-row"><input type="checkbox" id="nt-pin"' + (n.pinned ? ' checked' : '') + ' /> Épingler en haut du tableau</label></div>' +
          '</div>' +
        '</form>',
      footerHtml:
        (isEdit ? '<button class="btn btn-danger" id="nt-del" style="margin-right:auto;">' + I('trash', 14) + ' Supprimer</button>' : '') +
        '<button class="btn btn-secondary" data-close-modal>Annuler</button>' +
        '<button class="btn btn-primary" id="nt-save">' + (isEdit ? 'Enregistrer' : 'Créer la note') + '</button>',
      onMount: function (modal, close) {
        modal.querySelector('#nt-save').addEventListener('click', async function () {
          var payload = {
            id: n.id,
            title: modal.querySelector('#nt-title').value.trim(),
            content: modal.querySelector('#nt-content').value.trim(),
            targetPerson: modal.querySelector('#nt-person').value.trim() || 'Équipe',
            color: modal.querySelector('#nt-color').value,
            tags: modal.querySelector('#nt-tags').value,
            pinned: modal.querySelector('#nt-pin').checked
          };
          if (!payload.title && !payload.content) return AG.toast('Ajoutez un titre ou du contenu.', 'error');
          try {
            if (isEdit) {
              var r = await AG.api('/api/studio?resource=notes', { method: 'PATCH', body: payload });
              var idx = AG.state.notes.findIndex(function (x) { return x.id === n.id; });
              if (idx !== -1) AG.state.notes[idx] = r.item;
              AG.toast('Note mise à jour.', 'success');
            } else {
              var c = await AG.api('/api/studio?resource=notes', { method: 'POST', body: payload });
              AG.state.notes.unshift(c.item);
              AG.toast('Note créée pour ' + payload.targetPerson + '.', 'success');
            }
            close();
            if (AG.state.route === 'notes' || AG.state.route === 'dashboard') AG.app.renderCurrentView();
          } catch (err) { AG.toast(err.message, 'error'); }
        });
        var del = modal.querySelector('#nt-del');
        if (del) {
          del.addEventListener('click', async function () {
            try {
              await AG.api('/api/studio?resource=notes&id=' + encodeURIComponent(n.id), { method: 'DELETE' });
              AG.state.notes = AG.state.notes.filter(function (x) { return x.id !== n.id; });
              close();
              AG.toast('Note supprimée.', 'success');
              AG.app.renderCurrentView();
            } catch (err) { AG.toast(err.message, 'error'); }
          });
        }
      }
    });
  };

  AG.views.renderNotes = function (el) {
    var st = AG.state;
    var notes = (st.notes || []).slice().sort(function (a, b) {
      if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
      return String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt));
    });
    var people = [];
    notes.forEach(function (n) {
      if (n.targetPerson && people.indexOf(n.targetPerson) === -1) people.push(n.targetPerson);
    });
    var filtered = notes.filter(function (n) {
      if (st.noteOnlyPinned && !n.pinned) return false;
      if (st.noteFilterPerson && n.targetPerson !== st.noteFilterPerson) return false;
      if (st.noteSearch) {
        var q = st.noteSearch.toLowerCase();
        if ((n.title + ' ' + n.content + ' ' + n.targetPerson + ' ' + (n.tags || []).join(' ')).toLowerCase().indexOf(q) === -1) return false;
      }
      return true;
    });

    el.innerHTML =
      '<div class="page-header">' +
        '<div><h1 class="page-heading">Notes & Consignes</h1><p class="page-sub">Laissez des notes ciblées pour n’importe quel membre, recruteur ou équipe.</p></div>' +
        '<div class="page-actions"><button class="btn btn-primary" id="new-note-btn">' + I('plus', 15) + ' Nouvelle note</button></div>' +
      '</div>' +
      '<div class="filter-bar">' +
        '<select class="select" id="note-person-sel" style="width:auto;min-width:170px;">' +
          '<option value="">Toutes les personnes</option>' +
          people.map(function (p) { return '<option value="' + AG.esc(p) + '"' + (st.noteFilterPerson === p ? ' selected' : '') + '>' + AG.esc(p) + '</option>'; }).join('') +
        '</select>' +
        '<input class="input" id="note-search-inp" style="max-width:250px;" placeholder="Rechercher dans les notes…" value="' + AG.esc(st.noteSearch) + '" />' +
        '<button class="btn btn-sm ' + (st.noteOnlyPinned ? 'btn-primary' : 'btn-secondary') + '" id="note-pin-filter">' + I('pin', 13) + ' Épinglées uniquement</button>' +
      '</div>' +
      (filtered.length
        ? '<div class="notes-grid">' + filtered.map(function (n) {
            return '<article class="note-card color-' + AG.esc(n.color || 'terracotta') + '">' +
              '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;">' +
                '<strong style="font-family:var(--font-serif);font-size:18px;font-weight:500;">' + AG.esc(n.title) + '</strong>' +
                '<button class="btn-icon" data-toggle-pin="' + AG.esc(n.id) + '" title="' + (n.pinned ? 'Désépingler' : 'Épingler') + '" style="' + (n.pinned ? 'color:var(--accent);' : '') + '">' + I('pin', 14) + '</button>' +
              '</div>' +
              '<div><span class="badge badge-accent">Pour : ' + AG.esc(n.targetPerson || 'Équipe') + '</span></div>' +
              '<div class="note-content">' + AG.esc(n.content) + '</div>' +
              ((n.tags || []).length ? '<div style="display:flex;gap:5px;flex-wrap:wrap;">' + n.tags.map(function (tg) { return '<span class="badge" style="font-size:10.5px;">#' + AG.esc(tg) + '</span>'; }).join('') + '</div>' : '') +
              '<div class="note-footer">' +
                '<span>Par ' + AG.esc(n.author || 'Astroclasse') + ' • ' + AG.fmtRelative(n.updatedAt || n.createdAt) + '</span>' +
                '<button class="btn btn-ghost btn-sm" data-edit-note="' + AG.esc(n.id) + '">' + I('edit', 13) + ' Éditer</button>' +
              '</div>' +
            '</article>';
          }).join('') + '</div>'
        : '<div class="card"><div class="empty-state"><div class="empty-icon">' + I('note', 20) + '</div><strong>Aucune note trouvée</strong><button class="btn btn-primary btn-sm" id="empty-new-note">' + I('plus', 13) + ' Créer une note</button></div></div>');

    document.getElementById('new-note-btn').addEventListener('click', function () { AG.views.openNoteModal(); });
    var emptyBtn = document.getElementById('empty-new-note');
    if (emptyBtn) emptyBtn.addEventListener('click', function () { AG.views.openNoteModal(); });
    document.getElementById('note-person-sel').addEventListener('change', function (e) { st.noteFilterPerson = e.target.value; AG.views.renderNotes(el); });
    document.getElementById('note-search-inp').addEventListener('input', function (e) { st.noteSearch = e.target.value; AG.views.renderNotes(el); });
    document.getElementById('note-pin-filter').addEventListener('click', function () { st.noteOnlyPinned = !st.noteOnlyPinned; AG.views.renderNotes(el); });
    el.querySelectorAll('[data-edit-note]').forEach(function (b) {
      b.addEventListener('click', function () {
        var found = st.notes.find(function (x) { return x.id === b.getAttribute('data-edit-note'); });
        if (found) AG.views.openNoteModal(found);
      });
    });
    el.querySelectorAll('[data-toggle-pin]').forEach(function (b) {
      b.addEventListener('click', async function () {
        var found = st.notes.find(function (x) { return x.id === b.getAttribute('data-toggle-pin'); });
        if (!found) return;
        found.pinned = !found.pinned;
        AG.views.renderNotes(el);
        try {
          await AG.api('/api/studio?resource=notes', { method: 'PATCH', body: { id: found.id, pinned: found.pinned } });
        } catch (err) { AG.toast(err.message, 'error'); }
      });
    });
  };
})();
