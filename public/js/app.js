(function () {
  'use strict';

  var AG = window.AG;
  var I = window.AGIcon;

  var NAV_SECTIONS = [
    {
      label: 'Principal',
      items: [
        { id: 'dashboard', label: 'Vue d’ensemble', icon: 'home', perm: 'dashboard' },
        { id: 'chat', label: 'Chat d’équipe', icon: 'chat', perm: 'chat' },
        { id: 'tasks', label: 'Tâches', icon: 'tasks', perm: 'tasks' },
        { id: 'notes', label: 'Notes', icon: 'note', perm: 'notes' }
      ]
    },
    {
      label: 'Finances',
      items: [
        { id: 'commissions', label: 'Commissions', icon: 'wallet', perm: 'commissions' },
        { id: 'revenues', label: 'Revenus studio', icon: 'trending', perm: 'revenues' }
      ]
    },
    {
      label: 'Roblox',
      items: [
        { id: 'games', label: 'Jeux & Stats', icon: 'gamepad', perm: 'games' },
        { id: 'group', label: 'Groupe Roblox', icon: 'users', perm: 'group' },
        { id: 'api', label: 'Explorateur API', icon: 'code', perm: 'api_explorer' }
      ]
    },
    {
      label: 'Administration',
      items: [
        { id: 'software', label: 'Logiciels', icon: 'box', ownerOnly: true },
        { id: 'team', label: 'Équipe & Rôles', icon: 'shield', perm: null },
        { id: 'settings', label: 'Paramètres', icon: 'settings', perm: null }
      ]
    }
  ];

  var PAGE_TITLES = {
    dashboard: 'Vue d’ensemble',
    chat: 'Chat d’équipe',
    tasks: 'Tâches & Suivi',
    notes: 'Notes & Consignes',
    commissions: 'Commissions',
    revenues: 'Revenus du studio',
    games: 'Jeux & Stats Roblox',
    group: 'Groupe Roblox',
    api: 'Explorateur API Roblox',
    software: 'Mes Logiciels (Fondateur)',
    team: 'Équipe & Rôles',
    settings: 'Paramètres'
  };

  var chatTimer = null;

  async function loadSnapshot() {
    var data = await AG.api('/api/studio?resource=snapshot');
    AG.state.settings = data.settings || AG.state.settings;
    AG.state.storageMode = data.storageMode || AG.state.storageMode;
    AG.state.users = data.users || [];
    AG.state.games = data.games || [];
    AG.state.revenues = data.revenues || [];
    AG.state.commissions = data.commissions || [];
    AG.state.tasks = data.tasks || [];
    AG.state.notes = data.notes || [];
    AG.state.software = data.software || [];
    AG.state.channels = data.channels || [];
    AG.state.auditPreview = data.auditPreview || [];
    refreshLiveGames().then(function () {
      if (AG.state.route === 'dashboard' || AG.state.route === 'games') {
        renderCurrentView();
      }
    }).catch(function () {});
  }

  async function loadChat() {
    var r = await AG.api('/api/chat?action=messages&channelId=' + encodeURIComponent(AG.state.activeChannel || 'general'));
    AG.state.channels = r.channels || AG.state.channels;
    AG.state.messages = r.messages || [];
  }

  async function refreshLiveGames() {
    var uIds = (AG.state.games || [])
      .map(function (g) { return g.universeId; })
      .filter(function (id) { return /^\d+$/.test(String(id || '')); });
    if (!uIds.length) return;
    try {
      var res = await AG.api('/api/roblox?action=games-batch&universeIds=' + encodeURIComponent(uIds.join(',')));
      AG.state.liveGames = Object.assign({}, AG.state.liveGames, res.data || {});
    } catch (_) {}
  }

  function startChatPolling() {
    stopChatPolling();
    chatTimer = setInterval(async function () {
      if (AG.state.authenticated && AG.state.route === 'chat' && document.visibilityState === 'visible') {
        try {
          var prevLen = AG.state.messages.length;
          await loadChat();
          if (AG.state.messages.length !== prevLen) {
            renderCurrentView();
          }
        } catch (_) {}
      }
    }, 10000);
  }

  function stopChatPolling() {
    if (chatTimer) {
      clearInterval(chatTimer);
      chatTimer = null;
    }
  }

  function renderShell() {
    var root = document.getElementById('app');
    var st = AG.state;
    var u = st.user || {};
    var dark = AG.getTheme() === 'dark';
    var openTasksCount = (st.tasks || []).filter(function (t) { return t.status !== 'done'; }).length;

    root.innerHTML =
      '<div class="app-shell">' +
        '<div class="sidebar-backdrop' + (st.sidebarOpen ? ' open' : '') + '" id="sidebar-backdrop"></div>' +
        '<aside class="sidebar' + (st.sidebarOpen ? ' open' : '') + '" id="sidebar">' +
          '<div class="sidebar-header">' +
            '<div class="brand-logo" id="brand-home-btn">' +
              '<span class="brand-mark">' + I('astro', 18) + '</span>' +
              '<span class="brand-name">' + AG.esc(st.settings.studioName || 'AstroGames') + '</span>' +
            '</div>' +
          '</div>' +
          '<nav class="sidebar-nav">' +
            NAV_SECTIONS.map(function (sec) {
              return '<div class="nav-section">' +
                '<div class="nav-section-label">' + sec.label + '</div>' +
                sec.items.map(function (item) {
                  if (item.ownerOnly && !AG.isOwner()) return '';
                  if (item.perm && !AG.hasPerm(item.perm)) return '';
                  var isActive = st.route === item.id;
                  var badge = item.id === 'tasks' && openTasksCount > 0
                    ? '<span class="nav-badge">' + openTasksCount + '</span>'
                    : (item.id === 'team' && !AG.isOwner() ? '<span class="nav-lock">' + I('lock', 12) + '</span>' : (item.ownerOnly ? '<span class="nav-lock" title="Fondateur uniquement">' + I('lock', 12) + '</span>' : ''));
                  return '<button class="nav-item' + (isActive ? ' active' : '') + '" data-route="' + item.id + '">' +
                    '<span class="nav-icon">' + I(item.icon, 16) + '</span>' +
                    '<span>' + item.label + '</span>' + badge +
                  '</button>';
                }).join('') +
              '</div>';
            }).join('') +
          '</nav>' +
          '<div class="sidebar-footer">' +
            '<div class="theme-bar">' +
              '<button type="button" class="theme-btn' + (!dark ? ' active' : '') + '" data-theme-val="light">' + I('sun', 13) + ' Clair</button>' +
              '<button type="button" class="theme-btn' + (dark ? ' active' : '') + '" data-theme-val="dark">' + I('moon', 13) + ' Sombre</button>' +
            '</div>' +
            '<div class="user-card">' +
              AG.avatarHtml(u.displayName || u.username, u.avatarUrl) +
              '<div class="user-meta">' +
                '<div class="user-name">' + AG.esc(u.displayName || u.username) + '</div>' +
                '<div class="user-role">' + AG.esc(u.roleLabel || u.role) + '</div>' +
              '</div>' +
              '<button class="btn-icon" id="logout-btn" title="Se déconnecter">' + I('logout', 16) + '</button>' +
            '</div>' +
          '</div>' +
        '</aside>' +
        '<div class="main-area">' +
          '<header class="topbar">' +
            '<div class="topbar-left">' +
              '<button class="btn-icon mobile-menu-btn" id="mobile-menu-btn" aria-label="Menu">' + I('menu', 19) + '</button>' +
              '<h2 class="topbar-title" id="topbar-title">' + AG.esc(PAGE_TITLES[st.route] || 'AstroGames Studio') + '</h2>' +
            '</div>' +
            '<div class="topbar-right">' +
              '<button class="btn btn-secondary btn-sm" id="topbar-quick-task">' + I('plus', 13) + '<span>Tâche</span></button>' +
              '<button class="btn-icon" id="topbar-theme-btn" title="Basculer thème clair/sombre">' + I(dark ? 'sun' : 'moon', 17) + '</button>' +
            '</div>' +
          '</header>' +
          '<main class="page-container' + (st.route === 'chat' ? ' chat-page' : '') + '" id="view-root"></main>' +
        '</div>' +
      '</div>';

    document.getElementById('brand-home-btn').addEventListener('click', function () { navigate('dashboard'); });
    document.getElementById('mobile-menu-btn').addEventListener('click', function () {
      st.sidebarOpen = true;
      document.getElementById('sidebar').classList.add('open');
      document.getElementById('sidebar-backdrop').classList.add('open');
    });
    document.getElementById('sidebar-backdrop').addEventListener('click', function () {
      st.sidebarOpen = false;
      document.getElementById('sidebar').classList.remove('open');
      document.getElementById('sidebar-backdrop').classList.remove('open');
    });
    document.getElementById('topbar-quick-task').addEventListener('click', function () {
      if (AG.views.openTaskModal) AG.views.openTaskModal();
    });
    document.getElementById('topbar-theme-btn').addEventListener('click', function () {
      AG.toggleTheme();
      document.getElementById('topbar-theme-btn').innerHTML = I(AG.getTheme() === 'dark' ? 'sun' : 'moon', 17);
    });
    root.querySelectorAll('.theme-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        AG.setTheme(b.getAttribute('data-theme-val'));
        document.getElementById('topbar-theme-btn').innerHTML = I(AG.getTheme() === 'dark' ? 'sun' : 'moon', 17);
      });
    });
    root.querySelectorAll('[data-route]').forEach(function (b) {
      b.addEventListener('click', function () { navigate(b.getAttribute('data-route')); });
    });
    document.getElementById('logout-btn').addEventListener('click', async function () {
      stopChatPolling();
      try { await AG.api('/api/auth?action=logout', { method: 'POST' }); } catch (_) {}
      st.authenticated = false;
      st.user = null;
      AG.views.renderLogin(root);
      AG.toast('Vous êtes déconnecté.', 'info');
    });
  }

  function renderCurrentView() {
    var el = document.getElementById('view-root');
    if (!el) return;
    var r = AG.state.route;
    el.className = 'page-container' + (r === 'chat' ? ' chat-page' : '');
    var titleEl = document.getElementById('topbar-title');
    if (titleEl) titleEl.textContent = PAGE_TITLES[r] || 'AstroGames Studio';

    document.querySelectorAll('.nav-item[data-route]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-route') === r);
    });

    if (r === 'dashboard') AG.views.renderDashboard(el);
    else if (r === 'chat') AG.views.renderChat(el);
    else if (r === 'tasks') AG.views.renderTasks(el);
    else if (r === 'notes') AG.views.renderNotes(el);
    else if (r === 'commissions') AG.views.renderCommissions(el);
    else if (r === 'revenues') AG.views.renderRevenues(el);
    else if (r === 'games') AG.views.renderGames(el);
    else if (r === 'group') AG.views.renderGroup(el);
    else if (r === 'api') AG.views.renderApiExplorer(el);
    else if (r === 'software') AG.views.renderSoftware(el);
    else if (r === 'team') AG.views.renderTeam(el);
    else if (r === 'settings') AG.views.renderSettings(el);
    else AG.views.renderDashboard(el);
  }

  async function navigate(route) {
    AG.state.route = route;
    AG.state.sidebarOpen = false;
    try { window.location.hash = '#' + route; } catch (_) {}
    if (!document.getElementById('view-root')) renderShell();
    var sb = document.getElementById('sidebar');
    var bd = document.getElementById('sidebar-backdrop');
    if (sb) sb.classList.remove('open');
    if (bd) bd.classList.remove('open');

    if (route === 'chat') {
      try { await loadChat(); } catch (err) { AG.toast(err.message, 'error'); }
      startChatPolling();
    } else {
      stopChatPolling();
    }
    renderCurrentView();
  }

  async function boot() {
    var root = document.getElementById('app');
    try {
      var me = await AG.api('/api/auth?action=me');
      if (me.authenticated && me.user) {
        AG.state.authenticated = true;
        AG.state.user = me.user;
        AG.state.settings = me.settings || AG.state.settings;
        AG.state.storageMode = me.storageMode || 'tmp';
        AG.state.usingDefaultSecret = Boolean(me.usingDefaultSecret);
        AG.state.robloxCookieConfigured = Boolean(me.robloxCookieConfigured);
        AG.state.roleLabels = me.roleLabels || {};
        AG.state.allPermissions = me.allPermissions || [];
        await loadSnapshot();
        var hash = (window.location.hash || '').replace(/^#/, '');
        var initial = PAGE_TITLES[hash] ? hash : 'dashboard';
        renderShell();
        await navigate(initial);
      } else {
        if (me.studioName) AG.state.settings.studioName = me.studioName;
        AG.views.renderLogin(root);
      }
    } catch (err) {
      AG.views.renderLogin(root);
    }
  }

  AG.app = {
    loadSnapshot: loadSnapshot,
    loadChat: loadChat,
    refreshLiveGames: refreshLiveGames,
    renderShell: renderShell,
    renderCurrentView: renderCurrentView,
    navigate: navigate
  };

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      AG.closeModal();
      var dr = document.getElementById('drawer-root');
      if (dr) dr.innerHTML = '';
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
