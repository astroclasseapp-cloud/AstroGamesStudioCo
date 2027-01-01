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
      label: 'Studio',
      items: [
        { id: 'st-pipeline', label: 'Pipeline des jeux', icon: 'kanban' },
        { id: 'st-bugs', label: 'Bugs & tests', icon: 'alert' },
        { id: 'st-changelog', label: 'Changelog', icon: 'list' },
        { id: 'st-calendar', label: 'Calendrier', icon: 'calendar' },
        { id: 'st-time', label: 'Temps passé', icon: 'activity' },
        { id: 'st-stats', label: 'Stats des jeux', icon: 'trending', perm: 'games' },
        { id: 'st-wiki', label: 'Wiki interne', icon: 'note' },
        { id: 'st-assets', label: 'Assets & scripts', icon: 'box' }
      ]
    },
    {
      label: 'Administration',
      items: [
        { id: 'software', label: 'Logiciels', icon: 'box', ownerOnly: true },
        { id: 'team', label: 'Équipe & Rôles', icon: 'shield', perm: null },
        { id: 'settings', label: 'Paramètres', icon: 'settings', perm: null }
      ]
    },
    {
      label: 'Console admin',
      adminOnly: true,
      collapsible: true,
      items: [
        { id: 'adm-dashboard', label: 'Tableau de bord', icon: 'activity' },
        { id: 'adm-agenda', label: 'Agenda & échéances', icon: 'calendar' },
        { id: 'adm-search', label: 'Recherche globale', icon: 'search' },
        { id: 'adm-commissions', label: 'Mes commissions', icon: 'wallet', ownerOnly: true },
        { id: 'adm-invoices', label: 'Devis & factures', icon: 'note', ownerOnly: true },
        { id: 'adm-clients', label: 'Clients', icon: 'users', ownerOnly: true },
        { id: 'adm-payouts', label: 'Calcul des paies', icon: 'trending', ownerOnly: true },
        { id: 'adm-portfolio', label: 'Vitrine publique', icon: 'eye' },
        { id: 'adm-applications', label: 'Candidatures', icon: 'userPlus' },
        { id: 'adm-profile', label: 'Profil & alertes', icon: 'settings', ownerOnly: true }
      ]
    },
    {
      label: 'Notes & registres',
      adminOnly: true,
      collapsible: true,
      items: [
        { id: 'adm-notes', label: 'Notes administratives', icon: 'note' },
        { id: 'adm-journal', label: 'Journal de bord', icon: 'calendar' },
        { id: 'adm-decisions', label: 'Décisions', icon: 'check' },
        { id: 'adm-tasks', label: 'Tâches admin', icon: 'tasks' },
        { id: 'adm-meetings', label: 'Réunions', icon: 'users' },
        { id: 'adm-policies', label: 'Politiques & procédures', icon: 'shield' },
        { id: 'adm-checklists', label: 'Checklists', icon: 'list' }
      ]
    },
    {
      label: 'Juridique & finances',
      adminOnly: true,
      collapsible: true,
      items: [
        { id: 'adm-contracts', label: 'Contrats & documents', icon: 'note' },
        { id: 'adm-budget', label: 'Budget & dépenses', icon: 'wallet' },
        { id: 'adm-contacts', label: 'Contacts clés', icon: 'userPlus' }
      ]
    },
    {
      label: 'Équipe & accès',
      adminOnly: true,
      collapsible: true,
      items: [
        { id: 'adm-members', label: 'Suivi des membres', icon: 'users' },
        { id: 'adm-access', label: 'Registre des accès', icon: 'lock' }
      ]
    },
    {
      label: 'Cybersécurité',
      adminOnly: true,
      collapsible: true,
      items: [
        { id: 'sec-center', label: 'Centre de sécurité', icon: 'shield' },
        { id: 'sec-logins', label: 'Connexions', icon: 'eye' },
        { id: 'sec-accounts', label: 'Comptes & sessions', icon: 'users' },
        { id: 'sec-firewall', label: 'Pare-feu IP', icon: 'lock' },
        { id: 'adm-incidents', label: 'Incidents', icon: 'alert' },
        { id: 'adm-risks', label: 'Registre des risques', icon: 'activity' },
        { id: 'sec-audit', label: 'Journal d’audit', icon: 'hash' },
        { id: 'sec-config', label: 'Configuration', icon: 'settings' },
        { id: 'sec-tools', label: 'Boîte à outils', icon: 'code' }
      ]
    },
    {
      label: 'Système',
      adminOnly: true,
      collapsible: true,
      items: [
        { id: 'adm-backup', label: 'Sauvegarde & exports', icon: 'download' },
        { id: 'adm-backups', label: 'Sauvegardes auto', icon: 'shield', ownerOnly: true },
        { id: 'adm-api', label: 'API v2', icon: 'code' }
      ]
    }
  ];

  // Sections repliables de la barre latérale (état mémorisé dans ce navigateur).
  function loadCollapsed() {
    try { return JSON.parse(localStorage.getItem('ag_nav_collapsed') || '{}') || {}; } catch (_) { return {}; }
  }
  function saveCollapsed(map) {
    try { localStorage.setItem('ag_nav_collapsed', JSON.stringify(map)); } catch (_) {}
  }
  var navCollapsed = loadCollapsed();
  // Par défaut, seules « Console admin » et les sections non repliables sont ouvertes.
  function isSectionCollapsed(sec) {
    if (!sec.collapsible) return false;
    var v = navCollapsed[sec.label];
    return v === undefined ? sec.label !== 'Console admin' : Boolean(v);
  }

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
    settings: 'Paramètres',
    'adm-dashboard': 'Console d’administration',
    'adm-commissions': 'Mes commissions (clients)',
    'adm-invoices': 'Devis & factures',
    'adm-clients': 'Clients',
    'adm-payouts': 'Calcul des paies',
    'adm-portfolio': 'Vitrine publique',
    'adm-applications': 'Candidatures',
    'adm-profile': 'Profil & alertes',
    'adm-backups': 'Sauvegardes automatiques',
    'st-pipeline': 'Pipeline des jeux',
    'st-bugs': 'Bugs & tests',
    'st-changelog': 'Changelog',
    'st-calendar': 'Calendrier de l’équipe',
    'st-time': 'Temps passé',
    'st-stats': 'Statistiques des jeux',
    'st-wiki': 'Wiki interne',
    'st-assets': 'Assets & scripts',
    'adm-agenda': 'Agenda & échéances',
    'adm-search': 'Recherche globale',
    'adm-notes': 'Notes administratives',
    'adm-journal': 'Journal de bord',
    'adm-decisions': 'Registre des décisions',
    'adm-tasks': 'Tâches administratives',
    'adm-meetings': 'Réunions de direction',
    'adm-policies': 'Politiques & procédures',
    'adm-checklists': 'Checklists',
    'adm-contracts': 'Contrats & documents légaux',
    'adm-budget': 'Budget & dépenses',
    'adm-contacts': 'Contacts clés',
    'adm-members': 'Suivi des membres',
    'adm-access': 'Registre des accès',
    'adm-incidents': 'Incidents',
    'adm-risks': 'Registre des risques',
    'adm-backup': 'Sauvegarde & exports',
    'adm-api': 'Explorateur API v2',
    'sec-center': 'Centre de sécurité',
    'sec-logins': 'Surveillance des connexions',
    'sec-accounts': 'Comptes & sessions',
    'sec-firewall': 'Pare-feu IP',
    'sec-config': 'Configuration & santé',
    'sec-audit': 'Journal d’audit',
    'sec-tools': 'Boîte à outils cybersécurité'
  };

  // Registres génériques : l'identifiant de page « adm-notes » correspond à la collection « adm_notes ».
  var ADM_COLLECTIONS = ['adm-notes', 'adm-journal', 'adm-decisions', 'adm-tasks', 'adm-meetings', 'adm-policies', 'adm-checklists',
    'adm-contracts', 'adm-budget', 'adm-contacts', 'adm-members', 'adm-access', 'adm-incidents', 'adm-risks'];

  function isAdminRoute(route) { return /^(adm|sec)-/.test(route); }

  // Pages réservées au fondateur (l'API refuse aussi les autres comptes).
  var OWNER_ROUTES = ['adm-commissions', 'adm-invoices', 'adm-clients', 'adm-payouts', 'adm-profile', 'adm-backups'];
  // Pages « Studio » ouvertes à toute l'équipe (l'observateur est en lecture seule).
  var ST_COLLECTIONS = { 'st-pipeline': 'adm_pipeline', 'st-bugs': 'adm_bugs', 'st-changelog': 'adm_changelog', 'st-wiki': 'adm_wiki', 'st-assets': 'adm_assets' };
  var ST_RENDERERS = { 'st-calendar': 'renderStCalendar', 'st-time': 'renderStTime', 'st-stats': 'renderStStats' };

  function renderStudioView(el, r) {
    if (ST_COLLECTIONS[r]) { AG.views.renderAdmCollection(el, ST_COLLECTIONS[r]); return; }
    var fn = ST_RENDERERS[r];
    if (fn && AG.views[fn]) AG.views[fn](el); else AG.views.renderDashboard(el);
  }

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
              if (sec.adminOnly && !AG.isAdmin()) return '';
              var hasActive = sec.items.some(function (it) { return it.id === st.route; });
              var collapsed = isSectionCollapsed(sec) && !hasActive;
              return '<div class="nav-section' + (collapsed ? ' collapsed' : '') + '">' +
                (sec.collapsible
                  ? '<button class="nav-section-label nav-section-toggle" data-toggle-section="' + AG.esc(sec.label) + '" aria-expanded="' + (collapsed ? 'false' : 'true') + '"><span>' + sec.label + '</span><span class="nav-chevron">' + I('chevron', 12) + '</span></button>'
                  : '<div class="nav-section-label">' + sec.label + '</div>') +
                '<div class="nav-section-items">' +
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
                '</div>' +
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
    root.querySelectorAll('[data-toggle-section]').forEach(function (b) {
      b.addEventListener('click', function () {
        var label = b.getAttribute('data-toggle-section');
        var section = b.closest('.nav-section');
        var willCollapse = !section.classList.contains('collapsed');
        navCollapsed[label] = willCollapse;
        saveCollapsed(navCollapsed);
        section.classList.toggle('collapsed', willCollapse);
        b.setAttribute('aria-expanded', willCollapse ? 'false' : 'true');
      });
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
    else if (/^st-/.test(r)) renderStudioView(el, r);
    else if (isAdminRoute(r)) renderAdminView(el, r);
    else AG.views.renderDashboard(el);
  }

  var ADMIN_RENDERERS = {
    'adm-dashboard': 'renderAdmDashboard', 'adm-agenda': 'renderAdmAgenda', 'adm-search': 'renderAdmSearch',
    'adm-backup': 'renderAdmBackup', 'adm-api': 'renderAdmApi', 'adm-commissions': 'renderAdmCommissions',
    'adm-invoices': 'renderAdmInvoices', 'adm-clients': 'renderAdmClients', 'adm-payouts': 'renderAdmPayouts', 'adm-portfolio': 'renderAdmPortfolio',
    'adm-applications': 'renderAdmApplications', 'adm-profile': 'renderAdmProfile', 'adm-backups': 'renderAdmBackups',
    'sec-center': 'renderSecCenter', 'sec-logins': 'renderSecLogins', 'sec-accounts': 'renderSecAccounts',
    'sec-firewall': 'renderSecFirewall', 'sec-config': 'renderSecConfig', 'sec-audit': 'renderSecAudit', 'sec-tools': 'renderSecTools'
  };

  function renderAdminView(el, r) {
    if (!AG.isAdmin()) {
      el.innerHTML = '<div class="card"><div class="empty-state"><div class="empty-icon">' + I('lock', 20) + '</div><strong>Accès réservé aux administrateurs</strong><span>Cette section n’est pas disponible pour votre rôle.</span></div></div>';
      return;
    }
    if (OWNER_ROUTES.indexOf(r) !== -1 && !AG.isOwner()) {
      el.innerHTML = '<div class="card"><div class="empty-state"><div class="empty-icon">' + I('lock', 20) + '</div><strong>Réservé au fondateur</strong><span>Cette page (finances personnelles, réglages) n’est visible que par le compte fondateur.</span></div></div>';
      return;
    }
    if (ADM_COLLECTIONS.indexOf(r) !== -1) { AG.views.renderAdmCollection(el, r.replace(/-/g, '_')); return; }
    var fn = ADMIN_RENDERERS[r];
    if (fn && AG.views[fn]) AG.views[fn](el);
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
