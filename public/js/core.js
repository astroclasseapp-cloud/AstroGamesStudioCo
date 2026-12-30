(function () {
  'use strict';

  var state = {
    booted: false,
    authenticated: false,
    user: null,
    settings: {
      studioName: 'AstroGames Studio',
      studioTagline: 'Gestion Roblox Studio',
      defaultGroupId: '',
      currency: 'EUR',
      devexUsdPerRobux: 0.0035,
      eurPerUsd: 0.92,
      marketplaceFeeRate: 0.30,
      defaultTheme: 'light'
    },
    storageMode: 'tmp',
    usingDefaultSecret: false,
    robloxCookieConfigured: false,
    roleLabels: {},
    allPermissions: [],
    route: 'dashboard',
    sidebarOpen: false,

    users: [],
    games: [],
    liveGames: {},
    revenues: [],
    commissions: [],
    tasks: [],
    notes: [],
    software: [],
    channels: [],
    messages: [],
    activeChannel: 'general',
    chatReplyTo: null,
    auditLogs: [],
    auditPreview: [],

    taskView: 'kanban',
    taskFilter: 'all',
    taskSearch: '',
    taskAssigneeFilter: '',
    noteFilterPerson: '',
    noteSearch: '',
    noteOnlyPinned: false,
    commissionFilter: 'all',
    commissionSearch: '',
    revenueSearch: '',
    revenueSourceFilter: 'all',
    softwareSearch: '',
    softwareCategoryFilter: 'all',
    softwareStatusFilter: 'all',

    groupData: null,
    groupMembers: [],
    groupMembersCursor: null,
    groupRoleFilter: '',
    groupTab: 'roles',
    groupLoading: false,

    apiActiveEndpoint: 'user-by-username',
    apiLastResponse: null,
    apiLastUrl: '',
    apiLastLatency: 0,
    apiLoading: false,
    robloxHealth: null
  };

  function esc(val) {
    return String(val === null || val === undefined ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatRichText(text) {
    var safe = esc(text || '');
    safe = safe.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    safe = safe.replace(/`([^`]+)`/g, '<code style="background:var(--bg-code);padding:1px 5px;border-radius:5px;font-size:12.5px;">$1</code>');
    safe = safe.replace(/@([a-zA-Z0-9_À-ÿ.-]+)/g, '<span style="color:var(--accent);font-weight:600;">@$1</span>');
    return safe;
  }

  function fmtNum(n) {
    var num = Number(n || 0);
    if (!Number.isFinite(num)) return '0';
    return new Intl.NumberFormat('fr-FR').format(Math.round(num));
  }

  function fmtCompact(n) {
    var num = Number(n || 0);
    if (!Number.isFinite(num)) return '0';
    if (Math.abs(num) >= 1e9) return (num / 1e9).toFixed(1).replace('.', ',') + ' Md';
    if (Math.abs(num) >= 1e6) return (num / 1e6).toFixed(1).replace('.', ',') + ' M';
    if (Math.abs(num) >= 1e3) return (num / 1e3).toFixed(1).replace('.', ',') + ' k';
    return fmtNum(num);
  }

  function fmtRobux(n) {
    return fmtNum(n) + ' R$';
  }

  function robuxToFiat(robux) {
    var s = state.settings || {};
    var rate = Number(s.devexUsdPerRobux || 0.0035);
    var eurPerUsd = Number(s.eurPerUsd || 0.92);
    var usd = Number(robux || 0) * rate;
    return s.currency === 'USD' ? usd : usd * eurPerUsd;
  }

  function fmtFiat(robux) {
    var val = robuxToFiat(robux);
    var curr = (state.settings && state.settings.currency === 'USD') ? 'USD' : 'EUR';
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: curr,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(val);
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    try {
      var d = new Date(iso);
      if (isNaN(d.getTime())) return String(iso);
      return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch (_) {
      return String(iso);
    }
  }

  function fmtRelative(iso) {
    if (!iso) return '';
    try {
      var d = new Date(iso);
      var diff = Math.floor((Date.now() - d.getTime()) / 1000);
      if (diff < 60) return 'à l’instant';
      if (diff < 3600) return 'il y a ' + Math.floor(diff / 60) + ' min';
      if (diff < 86400) return 'il y a ' + Math.floor(diff / 3600) + ' h';
      if (diff < 86400 * 7) return 'il y a ' + Math.floor(diff / 86400) + ' j';
      return fmtDate(iso);
    } catch (_) {
      return '';
    }
  }

  function fmtTime(iso) {
    if (!iso) return '';
    try {
      var d = new Date(iso);
      var sameDay = d.toDateString() === new Date().toDateString();
      if (sameDay) return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' }) + ' ' +
        d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    } catch (_) {
      return '';
    }
  }

  function avatarHtml(name, url, sizeClass) {
    var cls = 'avatar' + (sizeClass ? ' ' + sizeClass : '');
    if (url) {
      return '<span class="' + cls + '"><img src="' + esc(url) + '" alt="' + esc(name) + '" loading="lazy" onerror="this.remove();" /></span>';
    }
    var initial = String(name || 'A').trim().charAt(0).toUpperCase();
    return '<span class="' + cls + '">' + esc(initial) + '</span>';
  }

  function isOwner() {
    return Boolean(state.user && (state.user.isSuperAdmin || state.user.isPrimaryOwner));
  }

  // Console d'administration : fondateur ou rôle « admin » (mêmes règles que api/v2.js).
  function isAdmin() {
    return Boolean(state.user && (isOwner() || state.user.role === 'admin'));
  }

  function hasPerm(perm) {
    if (!state.user) return false;
    if (isOwner()) return true;
    var perms = state.user.permissions || [];
    return perms.indexOf(perm) !== -1;
  }

  function getTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  function setTheme(theme) {
    var next = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('ag_theme', next); } catch (_) {}
    var btns = document.querySelectorAll('.theme-btn');
    btns.forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-theme-val') === next);
    });
  }

  function toggleTheme() {
    setTheme(getTheme() === 'dark' ? 'light' : 'dark');
  }

  async function api(url, options) {
    var opts = Object.assign({ credentials: 'same-origin', headers: {} }, options || {});
    if (opts.body && typeof opts.body !== 'string') {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(opts.body);
    }
    var res = await fetch(url, opts);
    var data = null;
    try {
      data = await res.json();
    } catch (_) {
      throw new Error('Réponse serveur invalide (HTTP ' + res.status + ').');
    }
    if (!res.ok || (data && data.ok === false)) {
      var err = new Error((data && data.error) || ('Erreur HTTP ' + res.status));
      err.status = res.status;
      throw err;
    }
    return data;
  }

  // Appel de l'API v2 (console admin). route = « security/overview », params = { q: 'x' }.
  function v2(route, opts) {
    var o = opts || {};
    var qs = '';
    if (o.params) {
      Object.keys(o.params).forEach(function (k) {
        var v = o.params[k];
        if (v !== '' && v !== null && v !== undefined) qs += '&' + encodeURIComponent(k) + '=' + encodeURIComponent(v);
      });
    }
    return api('/api/v2?route=' + route + qs, { method: o.method || 'GET', body: o.body });
  }

  // Télécharge le résultat d'une route v2 (CSV, JSON, Markdown) avec le nom de fichier fourni par le serveur.
  async function v2Download(route, params) {
    var qs = '';
    Object.keys(params || {}).forEach(function (k) {
      if (params[k] !== '' && params[k] !== null && params[k] !== undefined) qs += '&' + encodeURIComponent(k) + '=' + encodeURIComponent(params[k]);
    });
    var res = await fetch('/api/v2?route=' + route + qs, { credentials: 'same-origin' });
    if (!res.ok) {
      var msg = 'Erreur HTTP ' + res.status;
      try { var j = await res.json(); if (j && j.error) msg = j.error; } catch (_) {}
      throw new Error(msg);
    }
    var blob = await res.blob();
    var cd = res.headers.get('Content-Disposition') || '';
    var m = /filename="([^"]+)"/.exec(cd);
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = m ? m[1] : 'export.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    toast('Fichier téléchargé : ' + a.download, 'success');
  }

  function toast(message, type) {
    var root = document.getElementById('toast-root');
    if (!root) return;
    var el = document.createElement('div');
    el.className = 'toast' + (type === 'success' ? ' toast-success' : type === 'error' ? ' toast-error' : '');
    var icon = type === 'success' ? 'check' : type === 'error' ? 'alert' : 'sparkles';
    el.innerHTML = '<span>' + window.AGIcon(icon, 16) + '</span><span>' + esc(message) + '</span>';
    root.appendChild(el);
    setTimeout(function () {
      el.style.opacity = '0';
      el.style.transition = 'opacity 200ms ease';
      setTimeout(function () { el.remove(); }, 220);
    }, 3400);
  }

  function openModal(opts) {
    var root = document.getElementById('modal-root');
    if (!root) return;
    var sizeCls = opts.large ? ' modal-lg' : '';
    root.innerHTML =
      '<div class="overlay" data-modal-backdrop>' +
        '<div class="modal' + sizeCls + '" role="dialog" aria-modal="true">' +
          '<div class="modal-header">' +
            '<h3 class="modal-title">' + esc(opts.title || '') + '</h3>' +
            '<button class="btn-icon" type="button" data-close-modal aria-label="Fermer">' + window.AGIcon('close', 18) + '</button>' +
          '</div>' +
          '<div class="modal-body">' + (opts.bodyHtml || '') + '</div>' +
          (opts.footerHtml ? '<div class="modal-footer">' + opts.footerHtml + '</div>' : '') +
        '</div>' +
      '</div>';

    var closeFn = function () {
      root.innerHTML = '';
      if (typeof opts.onClose === 'function') opts.onClose();
    };
    var backdrop = root.querySelector('[data-modal-backdrop]');
    if (backdrop) {
      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) closeFn();
      });
    }
    root.querySelectorAll('[data-close-modal]').forEach(function (btn) {
      btn.addEventListener('click', closeFn);
    });
    if (typeof opts.onMount === 'function') {
      opts.onMount(root.querySelector('.modal'), closeFn);
    }
    return closeFn;
  }

  function closeModal() {
    var root = document.getElementById('modal-root');
    if (root) root.innerHTML = '';
  }

  function openDrawer(opts) {
    var root = document.getElementById('drawer-root');
    if (!root) return;
    root.innerHTML =
      '<div class="drawer-overlay" data-drawer-backdrop>' +
        '<div class="drawer" role="dialog" aria-modal="true">' +
          '<div class="modal-header">' +
            '<h3 class="modal-title">' + esc(opts.title || '') + '</h3>' +
            '<button class="btn-icon" type="button" data-close-drawer aria-label="Fermer">' + window.AGIcon('close', 18) + '</button>' +
          '</div>' +
          '<div class="modal-body">' + (opts.bodyHtml || '') + '</div>' +
        '</div>' +
      '</div>';
    var closeFn = function () { root.innerHTML = ''; };
    var bd = root.querySelector('[data-drawer-backdrop]');
    if (bd) {
      bd.addEventListener('click', function (e) { if (e.target === bd) closeFn(); });
    }
    root.querySelectorAll('[data-close-drawer]').forEach(function (b) {
      b.addEventListener('click', closeFn);
    });
    if (typeof opts.onMount === 'function') opts.onMount(root.querySelector('.drawer'), closeFn);
  }

  function exportCsv(filename, headers, rows) {
    var escapeCell = function (c) {
      var s = String(c === null || c === undefined ? '' : c).replace(/"/g, '""');
      return '"' + s + '"';
    };
    var lines = [headers.map(escapeCell).join(';')];
    rows.forEach(function (r) {
      lines.push(r.map(escapeCell).join(';'));
    });
    var blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast('Export CSV téléchargé.', 'success');
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        toast('Copié dans le presse-papiers.', 'success');
      }).catch(function () {
        toast('Impossible de copier.', 'error');
      });
    } else {
      toast('Presse-papiers non disponible.', 'error');
    }
  }

  function getPeopleSuggestions() {
    var names = ['Équipe', 'Équipe Dev', 'Équipe Build', 'Équipe UI', 'Équipe Marketing'];
    (state.users || []).forEach(function (u) {
      var n = u.displayName || u.username;
      if (n && names.indexOf(n) === -1) names.unshift(n);
    });
    (state.commissions || []).forEach(function (c) {
      if (c.developerName && names.indexOf(c.developerName) === -1) names.push(c.developerName);
    });
    return names;
  }

  function buildMonthlySeries(monthsCount) {
    var count = monthsCount || 6;
    var now = new Date();
    var series = [];
    var revMap = {};
    var comMap = {};

    (state.revenues || []).forEach(function (r) {
      var m = String(r.date || '').slice(0, 7);
      if (m) revMap[m] = (revMap[m] || 0) + Number(r.netRobux || 0);
    });
    (state.commissions || []).forEach(function (c) {
      var d = c.paidDate || c.dueDate || c.createdAt || '';
      var m = String(d).slice(0, 7);
      if (m && c.status !== 'cancelled') comMap[m] = (comMap[m] || 0) + Number(c.commissionRobux || 0);
    });

    for (var i = count - 1; i >= 0; i--) {
      var dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
      var key = dt.toISOString().slice(0, 7);
      var label = dt.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '');
      series.push({
        key: key,
        label: label.charAt(0).toUpperCase() + label.slice(1),
        revenue: revMap[key] || 0,
        commission: comMap[key] || 0
      });
    }
    return series;
  }

  function renderAreaChartSvg(series) {
    var w = 640;
    var h = 210;
    var padL = 48;
    var padR = 16;
    var padT = 16;
    var padB = 30;
    var plotW = w - padL - padR;
    var plotH = h - padT - padB;
    var maxVal = 10;
    series.forEach(function (s) {
      if (s.revenue > maxVal) maxVal = s.revenue;
      if (s.commission > maxVal) maxVal = s.commission;
    });
    maxVal = Math.ceil(maxVal * 1.15);

    var xOf = function (idx) {
      if (series.length <= 1) return padL + plotW / 2;
      return padL + (idx / (series.length - 1)) * plotW;
    };
    var yOf = function (v) {
      return padT + plotH - (v / maxVal) * plotH;
    };

    var grid = '';
    for (var g = 0; g <= 3; g++) {
      var gv = (maxVal / 3) * g;
      var gy = yOf(gv);
      grid += '<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (w - padR) + '" y2="' + gy.toFixed(1) + '" stroke="var(--border)" stroke-dasharray="3 4"/>';
      grid += '<text x="' + (padL - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" fill="var(--text-muted)" font-size="10.5">' + esc(fmtCompact(gv)) + '</text>';
    }

    var revPts = series.map(function (s, i) { return xOf(i).toFixed(1) + ',' + yOf(s.revenue).toFixed(1); });
    var comPts = series.map(function (s, i) { return xOf(i).toFixed(1) + ',' + yOf(s.commission).toFixed(1); });
    var baseY = (padT + plotH).toFixed(1);
    var revArea = 'M ' + xOf(0).toFixed(1) + ',' + baseY + ' L ' + revPts.join(' L ') + ' L ' + xOf(series.length - 1).toFixed(1) + ',' + baseY + ' Z';

    var dots = '';
    var labels = '';
    series.forEach(function (s, i) {
      var x = xOf(i).toFixed(1);
      var ry = yOf(s.revenue).toFixed(1);
      var cy = yOf(s.commission).toFixed(1);
      dots += '<circle cx="' + x + '" cy="' + ry + '" r="4" fill="var(--accent)" stroke="var(--bg-surface)" stroke-width="2"><title>' + esc(s.label + ' — Revenus nets : ' + fmtRobux(s.revenue)) + '</title></circle>';
      dots += '<circle cx="' + x + '" cy="' + cy + '" r="3.2" fill="var(--sage)" stroke="var(--bg-surface)" stroke-width="1.5"><title>' + esc(s.label + ' — Commissions : ' + fmtRobux(s.commission)) + '</title></circle>';
      labels += '<text x="' + x + '" y="' + (h - 8) + '" text-anchor="middle" fill="var(--text-muted)" font-size="11">' + esc(s.label) + '</text>';
    });

    return '<div class="chart-wrap">' +
      '<svg class="chart-svg" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="xMidYMid meet">' +
        grid +
        '<path d="' + revArea + '" fill="var(--accent-soft)"/>' +
        '<polyline points="' + revPts.join(' ') + '" fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>' +
        '<polyline points="' + comPts.join(' ') + '" fill="none" stroke="var(--sage)" stroke-width="2" stroke-dasharray="5 3" stroke-linejoin="round" stroke-linecap="round"/>' +
        dots + labels +
      '</svg>' +
      '<div class="chart-legend">' +
        '<span><span class="legend-swatch" style="background:var(--accent);"></span>Revenus nets (R$)</span>' +
        '<span><span class="legend-swatch" style="background:var(--sage);"></span>Commissions (R$)</span>' +
      '</div>' +
    '</div>';
  }

  function renderBarChartHtml(items) {
    if (!items || !items.length) {
      return '<div class="empty-state" style="padding:20px;"><span>Aucune donnée à afficher</span></div>';
    }
    var max = 1;
    items.forEach(function (it) { if (it.value > max) max = it.value; });
    var html = '<div style="display:flex;flex-direction:column;gap:11px;">';
    items.forEach(function (it) {
      var pct = Math.max(3, Math.round((it.value / max) * 100));
      html +=
        '<div>' +
          '<div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:4px;gap:8px;">' +
            '<span style="font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(it.label) + '</span>' +
            '<span class="mono" style="color:var(--text-secondary);white-space:nowrap;">' + esc(it.display || fmtRobux(it.value)) + '</span>' +
          '</div>' +
          '<div style="height:8px;background:var(--bg-elevated);border-radius:999px;overflow:hidden;border:1px solid var(--border);">' +
            '<div style="height:100%;width:' + pct + '%;background:' + esc(it.color || 'var(--accent)') + ';border-radius:999px;"></div>' +
          '</div>' +
        '</div>';
    });
    html += '</div>';
    return html;
  }

  window.AG = {
    state: state,
    esc: esc,
    formatRichText: formatRichText,
    fmtNum: fmtNum,
    fmtCompact: fmtCompact,
    fmtRobux: fmtRobux,
    fmtFiat: fmtFiat,
    robuxToFiat: robuxToFiat,
    fmtDate: fmtDate,
    fmtRelative: fmtRelative,
    fmtTime: fmtTime,
    avatarHtml: avatarHtml,
    isOwner: isOwner,
    isAdmin: isAdmin,
    hasPerm: hasPerm,
    getTheme: getTheme,
    setTheme: setTheme,
    toggleTheme: toggleTheme,
    api: api,
    v2: v2,
    v2Download: v2Download,
    toast: toast,
    openModal: openModal,
    closeModal: closeModal,
    openDrawer: openDrawer,
    exportCsv: exportCsv,
    copyText: copyText,
    getPeopleSuggestions: getPeopleSuggestions,
    buildMonthlySeries: buildMonthlySeries,
    renderAreaChartSvg: renderAreaChartSvg,
    renderBarChartHtml: renderBarChartHtml,
    views: {}
  };
})();
