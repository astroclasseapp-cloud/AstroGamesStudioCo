(function () {
  'use strict';

  // Console d'administration (réservée au fondateur et aux administrateurs) :
  // tableau de bord, registres génériques (notes, décisions, contrats, incidents…), agenda,
  // recherche globale, sauvegarde et explorateur de l'API v2.

  var AG = window.AG;
  var I = window.AGIcon;
  var esc = AG.esc;
  var V = AG.views;

  var META = null;
  var UI = {};

  // ==================== OUTILS PARTAGÉS (aussi utilisés par views-sec.js) ====================

  function loadMeta() {
    if (META) return Promise.resolve(META);
    return AG.v2('meta').then(function (r) { META = r; return r; });
  }

  function routeOf(collection) {
    var d = META && META.collections && META.collections[collection];
    return (d && d.route) || String(collection).replace(/_/g, '-');
  }
  function collOf(route) { return String(route).replace(/-/g, '_'); }
  function go(route) { if (AG.app && AG.app.navigate) AG.app.navigate(route); }

  function badge(tone, text, title) {
    return '<span class="badge' + (tone ? ' badge-' + esc(tone) : '') + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + esc(text) + '</span>';
  }

  function spinner(label) {
    return '<div class="empty-state"><div class="boot-spinner"></div><span>' + esc(label || 'Chargement…') + '</span></div>';
  }

  function errorState(err) {
    var forbidden = err && (err.status === 403 || err.status === 401);
    return '<div class="card"><div class="empty-state">' +
      '<div class="empty-icon">' + I(forbidden ? 'lock' : 'alert', 20) + '</div>' +
      '<strong>' + (forbidden ? 'Accès refusé' : 'Impossible de charger cette page') + '</strong>' +
      '<span>' + esc((err && err.message) || 'Erreur inconnue') + '</span>' +
      '</div></div>';
  }

  function header(title, sub, actionsHtml) {
    return '<div class="page-header">' +
      '<div><h1 class="page-heading">' + esc(title) + '</h1>' + (sub ? '<p class="page-sub">' + esc(sub) + '</p>' : '') + '</div>' +
      '<div class="page-actions">' + (actionsHtml || '') + '</div>' +
    '</div>';
  }

  function kpi(label, value, sub, icon, tone, route) {
    return '<div class="kpi-card' + (route ? ' kpi-link' : '') + '"' + (route ? ' data-go="' + esc(route) + '" role="link" tabindex="0"' : '') + '>' +
      '<div class="kpi-top"><span class="kpi-label">' + esc(label) + '</span><span class="kpi-icon ' + esc(tone || '') + '">' + I(icon || 'activity', 16) + '</span></div>' +
      '<div class="kpi-value">' + esc(value) + '</div>' +
      '<div class="kpi-sub">' + (sub || '&nbsp;') + '</div>' +
    '</div>';
  }

  function wireGo(root) {
    root.querySelectorAll('[data-go]').forEach(function (n) {
      var fire = function () { go(n.getAttribute('data-go')); };
      n.addEventListener('click', fire);
      n.addEventListener('keydown', function (e) { if (e.key === 'Enter') fire(); });
    });
  }

  // Vrai tant que l'utilisateur est toujours sur la page qui a lancé le chargement.
  function alive(el, route) {
    return Boolean(el && document.body.contains(el) && AG.state.route === route);
  }

  function gauge(score, grade) {
    var r = 52;
    var c = 2 * Math.PI * r;
    var off = c * (1 - Math.max(0, Math.min(100, score)) / 100);
    var color = score >= 80 ? 'var(--sage)' : score >= 60 ? 'var(--amber)' : 'var(--crimson)';
    return '<div class="gauge">' +
      '<svg viewBox="0 0 120 120" width="150" height="150" role="img" aria-label="Score de sécurité ' + score + ' sur 100">' +
        '<circle cx="60" cy="60" r="' + r + '" fill="none" stroke="var(--border)" stroke-width="10"/>' +
        '<circle cx="60" cy="60" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="10" stroke-linecap="round" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '" transform="rotate(-90 60 60)"/>' +
      '</svg>' +
      '<div class="gauge-center"><div class="gauge-score">' + score + '</div><div class="gauge-grade" style="color:' + color + ';">Note ' + esc(grade) + '</div></div>' +
    '</div>';
  }

  function confirmModal(title, message, confirmLabel, danger, onConfirm) {
    AG.openModal({
      title: title,
      bodyHtml: '<p style="font-size:14px;line-height:1.55;color:var(--text-secondary);">' + message + '</p>',
      footerHtml: '<button class="btn btn-secondary" data-close-modal>Annuler</button>' +
        '<button class="btn ' + (danger ? 'btn-danger' : 'btn-primary') + '" id="cf-ok">' + esc(confirmLabel || 'Confirmer') + '</button>',
      onMount: function (modal, close) {
        modal.querySelector('#cf-ok').addEventListener('click', async function (e) {
          e.target.disabled = true;
          try { await onConfirm(); close(); } catch (err) { e.target.disabled = false; AG.toast(err.message, 'error'); }
        });
      }
    });
  }

  function actionTone(action) {
    var a = String(action || '');
    if (/FAIL|BLOCKED|DISABLED|REVOKED|DELETE|DENIED/.test(a)) return 'crimson';
    if (/^LOGIN$|ENABLED|UNBLOCKED/.test(a)) return 'sage';
    if (/CREATE|NOTE|EXPORT/.test(a)) return 'blue';
    if (/UPDATE|CHANGE|RESET/.test(a)) return 'amber';
    return '';
  }

  function ymd(d) { return d.toISOString().slice(0, 10); }
  function todayStr() { return ymd(new Date()); }
  function addDays(n) { return ymd(new Date(Date.now() + n * 86400000)); }

  function daysLabel(n) {
    if (n === null || n === undefined) return '';
    if (n < 0) return 'en retard de ' + Math.abs(n) + ' j';
    if (n === 0) return 'aujourd’hui';
    if (n === 1) return 'demain';
    return 'dans ' + n + ' j';
  }

  function stateTone(state) { return state === 'overdue' ? 'crimson' : state === 'today' || state === 'soon' ? 'amber' : 'blue'; }

  function safeUrl(u) {
    var s = String(u || '').trim();
    return /^https?:\/\//i.test(s) ? s : '';
  }

  AG.adm = {
    loadMeta: loadMeta, routeOf: routeOf, collOf: collOf, go: go, badge: badge, spinner: spinner, errorState: errorState,
    header: header, kpi: kpi, wireGo: wireGo, alive: alive, gauge: gauge, confirmModal: confirmModal, actionTone: actionTone,
    ymd: ymd, todayStr: todayStr, addDays: addDays, daysLabel: daysLabel, stateTone: stateTone,
    fmtMoney: fmtMoney, openForm: openForm, openFormByName: openFormByName, md: md, safeUrl: safeUrl, safeImg: safeImg, cell: cell, fieldOf: fieldOf, optionOf: optionOf,
    monthLabel: function (m, long) { return monthLabel(m, long); }, COM: function () { return COM; }
  };

  // ==================== TABLEAU DE BORD ADMIN ====================

  function riskMatrix(list) {
    var cells = {};
    (list || []).forEach(function (r) {
      var k = r.likelihood + '-' + r.impact;
      (cells[k] = cells[k] || []).push(r.title);
    });
    var html = '<div class="risk-matrix"><div class="rm-ylabel">Impact →</div><div class="rm-grid">';
    for (var imp = 5; imp >= 1; imp--) {
      for (var lk = 1; lk <= 5; lk++) {
        var sc = lk * imp;
        var tone = sc >= 15 ? 'high' : sc >= 8 ? 'mid' : 'low';
        var arr = cells[lk + '-' + imp] || [];
        html += '<div class="rm-cell rm-' + tone + '" title="' + esc(arr.length ? arr.join(' • ') : 'Score ' + sc) + '">' + (arr.length ? '<strong>' + arr.length + '</strong>' : '') + '</div>';
      }
    }
    return html + '</div><div class="rm-xlabel">Probabilité →</div></div>';
  }

  var ADMIN_SHORTCUTS = [
    ['adm-notes', 'Notes', 'note'], ['adm-journal', 'Journal', 'calendar'], ['adm-decisions', 'Décisions', 'check'],
    ['adm-tasks', 'Tâches admin', 'tasks'], ['adm-meetings', 'Réunions', 'users'], ['adm-policies', 'Politiques', 'shield'],
    ['adm-checklists', 'Checklists', 'tasks'], ['adm-contracts', 'Contrats', 'note'], ['adm-budget', 'Budget', 'wallet'],
    ['adm-contacts', 'Contacts', 'userPlus'], ['adm-members', 'Membres', 'users'], ['adm-access', 'Accès', 'lock'],
    ['adm-incidents', 'Incidents', 'alert'], ['adm-risks', 'Risques', 'shield'], ['sec-center', 'Cybersécurité', 'shield'],
    ['sec-tools', 'Outils', 'code']
  ];

  V.renderAdmDashboard = async function (el) {
    el.innerHTML = header('Console d’administration', 'Pilotage interne : registres, sécurité et échéances. Visible uniquement par les administrateurs.',
      '<button class="btn btn-secondary btn-sm" id="adm-refresh">' + I('refresh', 13) + ' Actualiser</button>' +
      '<button class="btn btn-secondary btn-sm" data-go="adm-search">' + I('search', 13) + ' Rechercher</button>' +
      '<button class="btn btn-primary btn-sm" id="adm-quick-note">' + I('plus', 13) + ' Nouvelle note</button>') + spinner();
    wireGo(el);
    var again = function () { V.renderAdmDashboard(el); };
    el.querySelector('#adm-refresh').addEventListener('click', again);
    el.querySelector('#adm-quick-note').addEventListener('click', function () { openFormByName('adm_notes', null, again); });

    var data;
    try {
      var res = await Promise.all([AG.v2('admin/overview'), AG.v2('admin/notifications'), loadMeta()]);
      data = { o: res[0].overview, n: res[1] };
    } catch (err) {
      if (alive(el, 'adm-dashboard')) el.querySelector('.empty-state').outerHTML = errorState(err);
      return;
    }
    if (!alive(el, 'adm-dashboard')) return;
    var o = data.o;
    var n = data.n;
    var sum = o.security.summary || {};

    var alerts = n.items.length
      ? n.items.slice(0, 5).map(function (a) {
          return '<div class="alert-row" ' + (a.route ? 'data-go="' + esc(a.route) + '" role="link" tabindex="0"' : '') + '>' +
            badge(a.level === 'critical' ? 'crimson' : 'amber', a.level === 'critical' ? 'Critique' : 'À surveiller') +
            '<div class="alert-body"><strong>' + esc(a.title) + '</strong><span>' + esc(a.detail) + '</span></div>' +
            (a.route ? '<span class="alert-go">' + I('external', 13) + '</span>' : '') +
          '</div>';
        }).join('') + (n.items.length > 5 ? '<button class="btn btn-ghost btn-sm" data-go="sec-center" style="margin-top:8px;">+ ' + (n.items.length - 5) + ' autre(s) dans le centre de sécurité</button>' : '')
      : '<div class="empty-state" style="padding:22px;"><div class="empty-icon">' + I('check', 20) + '</div><strong>Aucune alerte</strong><span>Tout est sous contrôle.</span></div>';

    var deadlines = (o.deadlines || []).slice(0, 8).map(function (d) {
      return '<div class="dl-row" data-go="' + esc(routeOf(d.collection)) + '" role="link" tabindex="0">' +
        '<div class="dl-date">' + esc(AG.fmtDate(d.date)) + '</div>' +
        '<div class="alert-body"><strong>' + esc(d.title) + '</strong><span>' + esc(d.kind) + '</span></div>' +
        badge(stateTone(d.state), daysLabel(d.daysLeft)) +
      '</div>';
    }).join('') || '<div class="empty-state" style="padding:22px;"><span>Aucune échéance dans les 45 prochains jours.</span></div>';

    var recent = (o.recentAudit || []).slice(0, 8).map(function (l) {
      return '<div class="dl-row">' +
        '<div class="dl-date">' + esc(AG.fmtRelative(l.createdAt)) + '</div>' +
        '<div class="alert-body"><strong>' + esc(l.details) + '</strong><span>' + esc(l.actor) + (l.ip ? ' · ' + esc(l.ip) : '') + '</span></div>' +
        badge(actionTone(l.action), l.action) +
      '</div>';
    }).join('');

    var pinned = (o.pinnedNotes || []).map(function (p) {
      return '<button class="chip-btn" data-go="adm-notes">' + I('pin', 12) + ' ' + esc(p.title) + '</button>';
    }).join('') || '<span class="card-subtitle">Aucune note épinglée.</span>';

    el.innerHTML =
      header('Console d’administration', 'Pilotage interne : registres, sécurité et échéances. Visible uniquement par les administrateurs.',
        '<button class="btn btn-secondary btn-sm" id="adm-refresh">' + I('refresh', 13) + ' Actualiser</button>' +
        '<button class="btn btn-secondary btn-sm" data-go="adm-search">' + I('search', 13) + ' Rechercher</button>' +
        '<button class="btn btn-primary btn-sm" id="adm-quick-note">' + I('plus', 13) + ' Nouvelle note</button>') +

      '<div class="grid-asymmetric mb-4" style="align-items:start;">' +
        '<div class="card">' +
          '<div class="card-header"><div><div class="card-title">Posture de sécurité</div><div class="card-subtitle">Calculée à partir de ' + (sum.ok + sum.warn + sum.fail) + ' contrôles</div></div>' +
            '<button class="btn btn-secondary btn-sm" data-go="sec-center">' + I('shield', 13) + ' Centre de sécurité</button></div>' +
          '<div class="score-row">' + gauge(o.security.score, o.security.grade) +
            '<div class="score-side">' +
              '<div class="score-line">' + badge('sage', sum.ok + ' conformes') + '</div>' +
              '<div class="score-line">' + badge('amber', sum.warn + ' à améliorer') + '</div>' +
              '<div class="score-line">' + badge('crimson', sum.fail + ' critiques') + '</div>' +
              '<p class="card-subtitle" style="margin-top:8px;">Connexions (24 h) : <strong>' + o.logins.last24h.ok + '</strong> réussies, <strong>' + o.logins.last24h.fail + '</strong> échecs, <strong>' + o.logins.last24h.blocked + '</strong> bloquées.</p>' +
            '</div></div>' +
        '</div>' +
        '<div class="card"><div class="card-header"><div class="card-title">Alertes</div>' + (n.count ? badge(n.critical ? 'crimson' : 'amber', n.count + '') : '') + '</div>' + alerts + '</div>' +
      '</div>' +

      '<div class="grid-4 mb-3">' +
        kpi('Incidents ouverts', o.incidents.open, o.incidents.total + ' au total', 'alert', o.incidents.open ? 'accent' : 'sage', 'adm-incidents') +
        kpi('Risques élevés', o.risks.high, o.risks.open + ' risque(s) ouvert(s)', 'shield', o.risks.high ? 'amber' : 'sage', 'adm-risks') +
        kpi('Tâches admin ouvertes', o.tasks.open, o.tasks.overdue ? '<span style="color:var(--crimson);">' + o.tasks.overdue + ' en retard</span>' : 'Aucun retard', 'tasks', 'blue', 'adm-tasks') +
        kpi('Contrats à échéance (30 j)', o.contracts.expiring30, o.contracts.active + ' actif(s) · ' + o.contracts.expired + ' expiré(s)', 'note', o.contracts.expiring30 ? 'amber' : 'sage', 'adm-contracts') +
      '</div>' +
      '<div class="grid-4 mb-4">' +
        kpi('Comptes actifs', o.accounts.active + ' / ' + o.accounts.total, o.accounts.privileged + ' privilégié(s) · ' + o.accounts.dormant + ' dormant(s)', 'users', 'blue', 'sec-accounts') +
        kpi('Force brute détectée', o.logins.bruteForce, o.logins.bruteForce ? 'Voir la surveillance' : 'Rien à signaler', 'lock', o.logins.bruteForce ? 'accent' : 'sage', 'sec-logins') +
        kpi('Avancement des checklists', Math.round(o.checklists.avgProgress || 0) + ' %', o.checklists.total + ' checklist(s)', 'check', 'sage', 'adm-checklists') +
        kpi('Échéances en retard', o.overdueDeadlines, 'Revues, contrats, tâches', 'calendar', o.overdueDeadlines ? 'accent' : 'sage', 'adm-agenda') +
      '</div>' +

      '<div class="grid-2 mb-4">' +
        '<div class="card"><div class="card-header"><div class="card-title">Prochaines échéances</div><button class="btn btn-ghost btn-sm" data-go="adm-agenda">Agenda complet</button></div>' + deadlines + '</div>' +
        '<div class="card"><div class="card-header"><div><div class="card-title">Matrice des risques</div><div class="card-subtitle">Risques ouverts : probabilité × impact</div></div><button class="btn btn-ghost btn-sm" data-go="adm-risks">Registre</button></div>' + riskMatrix(o.risks.matrix) + '</div>' +
      '</div>' +

      '<div class="grid-2 mb-4">' +
        '<div class="card"><div class="card-header"><div class="card-title">Activité récente</div><button class="btn btn-ghost btn-sm" data-go="sec-audit">Journal complet</button></div>' + (recent || '<span class="card-subtitle">Aucune activité.</span>') + '</div>' +
        '<div class="card">' +
          '<div class="card-header"><div class="card-title">Notes épinglées</div></div><div class="chip-row">' + pinned + '</div>' +
          '<div class="card-header" style="margin-top:22px;"><div class="card-title">Accès rapide</div></div>' +
          '<div class="chip-row">' + ADMIN_SHORTCUTS.map(function (s) { return '<button class="chip-btn" data-go="' + s[0] + '">' + I(s[2], 12) + ' ' + esc(s[1]) + '</button>'; }).join('') + '</div>' +
        '</div>' +
      '</div>';

    wireGo(el);
    var again2 = function () { V.renderAdmDashboard(el); };
    el.querySelector('#adm-refresh').addEventListener('click', again2);
    el.querySelector('#adm-quick-note').addEventListener('click', function () { openFormByName('adm_notes', null, again2); });
  };

  // ==================== REGISTRES GÉNÉRIQUES ====================

  function ui(name) {
    if (!UI[name]) UI[name] = { q: '', status: '', layout: '', items: null, sel: {} };
    return UI[name];
  }

  function fieldOf(def, key) {
    for (var i = 0; i < def.fields.length; i++) if (def.fields[i].key === key) return def.fields[i];
    return { key: key, label: key, type: 'text' };
  }

  function optionOf(f, value) {
    var opts = f.options || [];
    for (var i = 0; i < opts.length; i++) if (opts[i][0] === value) return opts[i];
    return null;
  }

  function columnsOf(def) {
    if (def.columns && def.columns.length) return def.columns;
    var cols = [def.titleField];
    def.fields.forEach(function (f) { if (f.type === 'select' && cols.length < 4) cols.push(f.key); });
    def.fields.forEach(function (f) { if (f.type === 'date' && cols.length < 6) cols.push(f.key); });
    return cols;
  }

  // Montant dans la monnaie de la ligne (Robux, euro ou dollar) ; les monnaies ne sont jamais mélangées.
  function fmtMoney(v, cur) {
    var n = Number(v || 0);
    if (cur === 'EUR' || cur === 'USD') {
      return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol', minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(n);
    }
    return AG.fmtRobux(n);
  }

  function cell(f, it, long) {
    var v = it[f.key];
    if (f.bar && f.type === 'number') return '<div class="mini-bar" title="' + (v || 0) + ' %"><div style="width:' + Math.max(0, Math.min(100, v || 0)) + '%;"></div></div>';
    switch (f.type) {
      case 'amount': return v ? esc(fmtMoney(v, it.currency)) : '<span class="td-muted">—</span>';
      case 'select': {
        var o = optionOf(f, v);
        return o ? badge(o[2], o[1]) : (v ? esc(v) : '<span class="td-muted">—</span>');
      }
      case 'bool': return v ? '<span style="color:var(--sage);">' + I('check', 15) + '</span>' : '<span class="td-muted">—</span>';
      case 'date': return v ? esc(AG.fmtDate(v)) : '<span class="td-muted">—</span>';
      case 'money': return v ? esc(AG.fmtRobux(v)) : '<span class="td-muted">—</span>';
      case 'tags': return (v || []).length ? (v || []).map(function (t) { return '<span class="badge" style="font-size:10.5px;">#' + esc(t) + '</span>'; }).join(' ') : '<span class="td-muted">—</span>';
      case 'url': return safeUrl(v) ? '<a href="' + esc(safeUrl(v)) + '" target="_blank" rel="noopener noreferrer" class="link-inline">' + I('external', 12) + ' Ouvrir</a>' : '<span class="td-muted">—</span>';
      case 'score': return badge(v >= 15 ? 'crimson' : v >= 8 ? 'amber' : 'sage', String(v));
      case 'progress': return '<div class="mini-bar" title="' + (v || 0) + ' %"><div style="width:' + (v || 0) + '%;"></div></div>';
      case 'daysLeft':
        if (v === null || v === undefined) return '<span class="td-muted">—</span>';
        return badge(v < 0 ? 'crimson' : v <= 30 ? 'amber' : 'sage', v < 0 ? 'Expiré' : 'J-' + v);
      case 'reviewStatus': return badge(v === 'overdue' ? 'crimson' : v === 'soon' ? 'amber' : 'sage', v === 'overdue' ? 'En retard' : v === 'soon' ? 'Bientôt' : 'À jour');
      case 'checklist': {
        var done = (v || []).filter(function (x) { return x.done; }).length;
        return done + ' / ' + (v || []).length;
      }
      case 'textarea': {
        var t = String(v || '');
        return t ? esc(long ? t : (t.length > 90 ? t.slice(0, 90) + '…' : t)) : '<span class="td-muted">—</span>';
      }
      default: return v === '' || v === null || v === undefined ? '<span class="td-muted">—</span>' : esc(v);
    }
  }

  function haystack(def, it) {
    return def.fields.filter(function (f) { return ['text', 'textarea', 'tags', 'person', 'url'].indexOf(f.type) !== -1; }).map(function (f) {
      var v = it[f.key];
      return Array.isArray(v) ? v.join(' ') : (v || '');
    }).join(' ').toLowerCase();
  }

  function isOverdue(def, it) {
    if (it.isLate === true) return true;
    return def.name === 'adm_tasks' && it.status !== 'done' && it.dueDate && it.dueDate < todayStr();
  }

  async function loadItems(name) {
    var r = await AG.v2(name, { params: { limit: 500 } });
    ui(name).items = r.items || [];
    return ui(name).items;
  }

  V.renderAdmCollection = async function (el, name, opts) {
    opts = opts || {};
    var route = AG.state.route;
    var meta;
    try { meta = await loadMeta(); } catch (err) { el.innerHTML = errorState(err); return; }
    var def = meta.collections[name];
    if (!def) { el.innerHTML = errorState(new Error('Registre inconnu : ' + name)); return; }
    var u = ui(name);
    u.sel = {};

    var layout = function () { return u.layout || def.layout; };
    // Compte « observateur » : lecture seule sur les registres de l'équipe.
    var ro = def.access === 'team' && AG.state.user && AG.state.user.role === 'viewer';
    function openItem(it) {
      if (ro) { AG.toast('Compte en lecture seule : modification impossible.', 'info'); return; }
      if (opts.openItem) opts.openItem(it, refresh, def); else openForm(def, it, refresh);
    }
    var statusField = def.statusField ? fieldOf(def, def.statusField) : null;

    el.innerHTML =
      header(def.label, subtitleOf(name),
        (name === 'adm_checklists' ? '<button class="btn btn-secondary btn-sm" id="coll-tpl">' + I('sparkles', 13) + ' Depuis un modèle</button>' : '') +
        (opts.headerExtra || '') +
        '<button class="btn btn-secondary btn-sm" id="coll-csv" title="Exporter en CSV">' + I('download', 13) + ' CSV</button>' +
        '<button class="btn btn-secondary btn-sm" id="coll-json" title="Exporter en JSON">' + I('download', 13) + ' JSON</button>' +
        (ro ? '' : '<button class="btn btn-primary btn-sm" id="coll-new">' + I('plus', 14) + ' ' + esc(opts.newLabel || 'Nouveau') + '</button>')) +
      '<div id="coll-top"></div>' +
      '<div class="filter-bar">' +
        '<input class="input" id="coll-q" style="max-width:260px;" placeholder="Rechercher…" value="' + esc(u.q) + '" />' +
        (statusField ? '<div class="pill-tabs" id="coll-status"></div>' : '') +
        (def.layout !== 'table' ? '<div class="pill-tabs" id="coll-layout" style="margin-left:auto;"></div>' : '') +
      '</div>' +
      '<div id="coll-bulk"></div>' +
      '<div id="coll-body">' + spinner() + '</div>';

    var body = el.querySelector('#coll-body');
    // Permet à une vue (ex. « Mes commissions ») d'afficher une synthèse au-dessus du registre et de la rafraîchir après chaque modification.
    function changed() { if (opts.onChange) { try { opts.onChange(); } catch (_) {} } }
    if (opts.onHeader) opts.onHeader(el);
    if (opts.onMount) opts.onMount(el.querySelector('#coll-top'));

    function filtered() {
      var q = u.q.toLowerCase();
      return (u.items || []).filter(function (it) {
        if (u.status && statusField && it[statusField.key] !== u.status) return false;
        if (q && haystack(def, it).indexOf(q) === -1) return false;
        return true;
      });
    }

    function drawControls() {
      if (statusField) {
        var counts = {};
        (u.items || []).forEach(function (it) { counts[it[statusField.key]] = (counts[it[statusField.key]] || 0) + 1; });
        el.querySelector('#coll-status').innerHTML =
          '<button class="pill-tab' + (!u.status ? ' active' : '') + '" data-st="">Tous (' + (u.items || []).length + ')</button>' +
          (statusField.options || []).map(function (o) {
            return '<button class="pill-tab' + (u.status === o[0] ? ' active' : '') + '" data-st="' + esc(o[0]) + '">' + esc(o[1]) + ' (' + (counts[o[0]] || 0) + ')</button>';
          }).join('');
        el.querySelectorAll('#coll-status [data-st]').forEach(function (b) {
          b.addEventListener('click', function () { u.status = b.getAttribute('data-st'); drawControls(); draw(); });
        });
      }
      var lay = el.querySelector('#coll-layout');
      if (lay) {
        lay.innerHTML =
          '<button class="pill-tab' + (layout() !== 'table' ? ' active' : '') + '" data-lay="' + def.layout + '">' + I(def.layout === 'kanban' ? 'kanban' : 'note', 13) + ' ' + (def.layout === 'kanban' ? 'Kanban' : 'Cartes') + '</button>' +
          '<button class="pill-tab' + (layout() === 'table' ? ' active' : '') + '" data-lay="table">' + I('list', 13) + ' Tableau</button>';
        lay.querySelectorAll('[data-lay]').forEach(function (b) {
          b.addEventListener('click', function () { u.layout = b.getAttribute('data-lay'); u.sel = {}; drawControls(); draw(); });
        });
      }
    }

    function refresh() {
      return loadItems(name).then(function () { if (alive(el, route)) { drawControls(); draw(); changed(); } })
        .catch(function (err) { AG.toast(err.message, 'error'); });
    }

    function drawBulk() {
      var ids = Object.keys(u.sel);
      var box = el.querySelector('#coll-bulk');
      if (!ids.length) { box.innerHTML = ''; return; }
      box.innerHTML = '<div class="bulk-bar"><strong>' + ids.length + ' sélectionné(s)</strong>' +
        (statusField ? '<select class="select" id="bulk-status" style="width:auto;"><option value="">Changer le statut…</option>' +
          (statusField.options || []).map(function (o) { return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>'; }).join('') + '</select>' +
          '<button class="btn btn-secondary btn-sm" id="bulk-apply">Appliquer</button>' : '') +
        '<button class="btn btn-danger btn-sm" id="bulk-del">' + I('trash', 13) + ' Supprimer</button>' +
        '<button class="btn btn-ghost btn-sm" id="bulk-clear">Désélectionner</button></div>';
      box.querySelector('#bulk-clear').addEventListener('click', function () { u.sel = {}; drawBulk(); draw(); });
      box.querySelector('#bulk-del').addEventListener('click', function () {
        confirmModal('Supprimer ' + ids.length + ' élément(s) ?', 'Cette action est définitive et sera inscrite au journal d’audit.', 'Supprimer', true, async function () {
          await AG.v2(name + '/bulk', { method: 'POST', body: { action: 'delete', ids: ids } });
          u.sel = {};
          AG.toast('Éléments supprimés.', 'success');
          await refresh();
          drawBulk();
        });
      });
      var apply = box.querySelector('#bulk-apply');
      if (apply) apply.addEventListener('click', async function () {
        var val = box.querySelector('#bulk-status').value;
        if (!val) { AG.toast('Choisissez un statut.', 'error'); return; }
        var patch = {}; patch[statusField.key] = val;
        try {
          await AG.v2(name + '/bulk', { method: 'POST', body: { action: 'update', ids: ids, patch: patch } });
          u.sel = {};
          AG.toast('Statut mis à jour.', 'success');
          await refresh();
          drawBulk();
        } catch (err) { AG.toast(err.message, 'error'); }
      });
    }

    function draw() {
      var rows = filtered();
      if (!rows.length) {
        body.innerHTML = '<div class="card"><div class="empty-state"><div class="empty-icon">' + I(def.icon, 20) + '</div>' +
          '<strong>' + ((u.items || []).length ? 'Aucun résultat pour ce filtre' : 'Ce registre est vide') + '</strong>' +
          '<span>' + esc(emptyHint(name)) + '</span>' +
          (ro ? '' : '<button class="btn btn-primary btn-sm" id="empty-new">' + I('plus', 13) + ' Créer : ' + esc(def.singular) + '</button>') + '</div></div>';
        var en = body.querySelector('#empty-new');
        if (en) en.addEventListener('click', function () { openItem(null); });
        drawBulk();
        return;
      }
      var lay = layout();
      if (lay === 'kanban' && statusField) body.innerHTML = kanbanHtml(def, statusField, rows);
      else if (lay === 'cards') body.innerHTML = cardsHtml(def, rows);
      else body.innerHTML = tableHtml(def, rows, u);
      wireBody(rows, lay);
      drawBulk();
    }

    function findItem(id) {
      return (u.items || []).filter(function (x) { return x.id === id; })[0];
    }

    function askDelete(it) {
      confirmModal('Supprimer « ' + (it[def.titleField] || 'cet élément') + ' » ?', 'Cette action est définitive et sera inscrite au journal d’audit.', 'Supprimer', true, async function () {
        await AG.v2(name + '/' + it.id, { method: 'DELETE' });
        u.items = (u.items || []).filter(function (x) { return x.id !== it.id; });
        delete u.sel[it.id];
        drawControls(); draw();
        AG.toast('Supprimé.', 'success');
        changed();
      });
    }

    function wireBody(rows, lay) {
      body.querySelectorAll('[data-edit]').forEach(function (b) {
        b.addEventListener('click', function (e) {
          e.stopPropagation();
          var it = findItem(b.getAttribute('data-edit'));
          if (it) openItem(it);
        });
      });
      body.querySelectorAll('[data-del]').forEach(function (b) {
        b.addEventListener('click', function (e) {
          e.stopPropagation();
          var it = findItem(b.getAttribute('data-del'));
          if (it) askDelete(it);
        });
      });
      body.querySelectorAll('tr[data-row]').forEach(function (tr) {
        tr.addEventListener('click', function (e) {
          if (e.target.closest('input,button,a')) return;
          var it = findItem(tr.getAttribute('data-row'));
          if (it) openItem(it);
        });
      });
      body.querySelectorAll('[data-sel]').forEach(function (cb) {
        cb.addEventListener('change', function () {
          if (cb.checked) u.sel[cb.getAttribute('data-sel')] = true; else delete u.sel[cb.getAttribute('data-sel')];
          drawBulk();
        });
      });
      var all = body.querySelector('#sel-all');
      if (all) all.addEventListener('change', function () {
        u.sel = {};
        if (all.checked) rows.forEach(function (r) { u.sel[r.id] = true; });
        draw();
      });
      body.querySelectorAll('[data-pin]').forEach(function (b) {
        b.addEventListener('click', async function () {
          var it = findItem(b.getAttribute('data-pin'));
          if (!it) return;
          it.pinned = !it.pinned;
          draw();
          try { await AG.v2(name + '/' + it.id, { method: 'PATCH', body: { pinned: it.pinned } }); } catch (err) { it.pinned = !it.pinned; draw(); AG.toast(err.message, 'error'); }
        });
      });
      body.querySelectorAll('[data-chk]').forEach(function (cb) {
        cb.addEventListener('change', async function () {
          var it = findItem(cb.getAttribute('data-chk'));
          if (!it) return;
          var idx = Number(cb.getAttribute('data-idx'));
          var items = it.items.map(function (x) { return { text: x.text, done: x.done }; });
          items[idx].done = cb.checked;
          try {
            var r = await AG.v2(name + '/' + it.id, { method: 'PATCH', body: { items: items } });
            Object.assign(it, r.item);
            draw();
          } catch (err) { cb.checked = !cb.checked; AG.toast(err.message, 'error'); }
        });
      });
      if (lay === 'kanban' && !ro) wireKanban();
    }

    function wireKanban() {
      var dragId = null;
      body.querySelectorAll('.k-card').forEach(function (c) {
        c.addEventListener('dragstart', function (e) { dragId = c.getAttribute('data-id'); try { e.dataTransfer.setData('text/plain', dragId); } catch (_) {} c.style.opacity = '0.5'; });
        c.addEventListener('dragend', function () { c.style.opacity = ''; });
        c.addEventListener('click', function (e) {
          if (e.target.closest('button')) return;
          var it = findItem(c.getAttribute('data-id'));
          if (it) openItem(it);
        });
      });
      body.querySelectorAll('.kanban-col').forEach(function (col) {
        col.addEventListener('dragover', function (e) { e.preventDefault(); col.classList.add('drag-over'); });
        col.addEventListener('dragleave', function () { col.classList.remove('drag-over'); });
        col.addEventListener('drop', async function (e) {
          e.preventDefault();
          col.classList.remove('drag-over');
          var it = findItem(dragId);
          var target = col.getAttribute('data-status');
          if (!it || it[statusField.key] === target) return;
          var prev = it[statusField.key];
          it[statusField.key] = target;
          drawControls(); draw();
          try {
            var patch = {}; patch[statusField.key] = target;
            await AG.v2(name + '/' + it.id, { method: 'PATCH', body: patch });
            changed();
          } catch (err) {
            it[statusField.key] = prev;
            drawControls(); draw();
            AG.toast(err.message, 'error');
          }
        });
      });
    }

    // ----- événements de la barre d'outils
    var newBtn = el.querySelector('#coll-new');
    if (newBtn) newBtn.addEventListener('click', function () { openItem(null); });
    body.addEventListener('click', function (e) {
      var rd = e.target.closest('[data-read]');
      if (!rd) return;
      var it = findItem(rd.getAttribute('data-read'));
      if (it) openReader(def, it, function () { openItem(it); }, ro);
    });
    el.querySelector('#coll-csv').addEventListener('click', function () { AG.v2Download(name + '/export', { format: 'csv' }).catch(function (e) { AG.toast(e.message, 'error'); }); });
    el.querySelector('#coll-json').addEventListener('click', function () { AG.v2Download(name + '/export', { format: 'json' }).catch(function (e) { AG.toast(e.message, 'error'); }); });
    var q = el.querySelector('#coll-q');
    q.addEventListener('input', function () { u.q = q.value; draw(); });
    var tpl = el.querySelector('#coll-tpl');
    if (tpl) tpl.addEventListener('click', function () { openTemplateModal(meta.templates, refresh); });

    try {
      await loadItems(name);
    } catch (err) {
      if (alive(el, route)) body.innerHTML = errorState(err);
      return;
    }
    if (!alive(el, route)) return;
    drawControls();
    draw();
    if (opts.onReady) opts.onReady({ refresh: refresh, find: findItem, def: def });
  };

  // ==================== MES COMMISSIONS (fondateur) ====================
  // Missions de développeur payées par des clients : revenus personnels du fondateur, distincts des
  // commissions de recrutement que le studio verse (onglet « Commissions »). Montants jamais mélangés entre monnaies.

  var COM = { cur: '', goals: {} };

  function monthLabel(m, long) {
    var d = new Date(m + '-01T12:00:00');
    return d.toLocaleDateString('fr-FR', long ? { month: 'long', year: 'numeric' } : { month: 'short' }).replace('.', '');
  }

  function incomeChart(series, cur) {
    var w = 640, h = 170, padL = 44, padB = 24, padT = 8, padR = 6;
    var max = Math.max.apply(null, series.map(function (x) { return x.net; }).concat([1]));
    var plotH = h - padB - padT;
    var bw = (w - padL - padR) / series.length;
    var svg = '<svg viewBox="0 0 ' + w + ' ' + h + '" class="chart-svg" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Encaissements nets par mois">';
    [0, 0.5, 1].forEach(function (f) {
      var y = padT + plotH - plotH * f;
      svg += '<line x1="' + padL + '" x2="' + (w - padR) + '" y1="' + y + '" y2="' + y + '" stroke="var(--border)" stroke-dasharray="3 4"/>' +
        '<text x="' + (padL - 5) + '" y="' + (y + 3.5) + '" text-anchor="end" fill="var(--text-muted)" font-size="10">' + esc(AG.fmtCompact(max * f)) + '</text>';
    });
    series.forEach(function (r, i) {
      var x = padL + i * bw + 3;
      var wid = Math.max(3, bw - 6);
      var bh = r.net / max * plotH;
      var y0 = padT + plotH;
      var tip = monthLabel(r.month, true) + ' — ' + fmtMoney(r.net, cur) + ' net (' + fmtMoney(r.gross, cur) + ' brut, ' + r.count + ' mission(s) soldée(s))';
      svg += bh
        ? '<rect x="' + x.toFixed(1) + '" y="' + (y0 - bh).toFixed(1) + '" width="' + wid.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="3" fill="var(--accent)"><title>' + esc(tip) + '</title></rect>'
        : '<rect x="' + x.toFixed(1) + '" y="' + (y0 - 1.5) + '" width="' + wid.toFixed(1) + '" height="1.5" fill="var(--border-strong)"><title>' + esc(tip) + '</title></rect>';
      svg += '<text x="' + (x + wid / 2).toFixed(1) + '" y="' + (h - 7) + '" text-anchor="middle" fill="var(--text-muted)" font-size="10">' + esc(monthLabel(r.month, false)) + '</text>';
    });
    return svg + '</svg>';
  }

  var CUR_LABEL = { ROBUX: 'Robux (R$)', EUR: 'Euro (€)', USD: 'Dollar ($)' };

  function drawCommissionSummary(slot, sum) {
    if (!sum.total) {
      slot.innerHTML = '<div class="callout callout-accent mb-3" style="display:flex;">' + I('wallet', 16) +
        '<div><strong>Aucune commission pour l’instant.</strong> Ajoute ta première mission avec « Nouveau » : ce que tes clients te doivent, ce qu’ils t’ont déjà versé et tes encaissements par mois s’afficheront ici.</div></div>';
      return;
    }
    if (!COM.cur || sum.currencies.indexOf(COM.cur) === -1) COM.cur = sum.currencies[0];
    var cur = COM.cur;
    var b = sum.byCurrency[cur];
    var money = function (v) { return fmtMoney(v, cur); };

    var tabs = sum.currencies.length > 1
      ? '<div class="pill-tabs mb-3" id="com-cur">' + sum.currencies.map(function (c) {
          return '<button class="pill-tab' + (c === cur ? ' active' : '') + '" data-cur="' + esc(c) + '">' + esc(CUR_LABEL[c] || c) + ' (' + sum.byCurrency[c].count + ')</button>';
        }).join('') + '</div>'
      : '';

    var clients = b.topClients.length
      ? b.topClients.map(function (c, i) {
          return '<div class="dl-row"><div class="dl-date">' + (i + 1) + '</div>' +
            '<div class="alert-body"><strong>' + esc(c.client) + '</strong><span>' + c.count + ' mission(s) · ' + esc(money(c.received)) + ' brut</span></div>' +
            '<strong>' + esc(money(c.net)) + '</strong></div>';
        }).join('')
      : '<div class="empty-state" style="padding:22px;"><span>Aucun paiement reçu pour l’instant.</span></div>';

    var goal = Number((COM.goals || {})[cur] || 0);
    var pct = goal ? Math.round(b.thisMonthNet / goal * 100) : 0;
    var goalHtml = goal
      ? '<div class="card mb-3"><div class="card-header"><div><div class="card-title">Objectif du mois</div><div class="card-subtitle">' + esc(money(b.thisMonthNet)) + ' encaissés (net) sur ' + esc(money(goal)) + ' visés</div></div>' +
          '<strong style="font-size:22px;color:' + (pct >= 100 ? 'var(--sage)' : 'var(--accent)') + ';">' + pct + ' %</strong></div>' +
          '<div class="goal-bar" role="progressbar" aria-valuenow="' + Math.min(pct, 100) + '" aria-valuemin="0" aria-valuemax="100"><div style="width:' + Math.min(pct, 100) + '%;' + (pct >= 100 ? 'background:var(--sage);' : '') + '"></div></div>' +
          '<div class="card-subtitle" style="margin-top:8px;">' + (pct >= 100 ? 'Objectif atteint, bravo !' : 'Encore ' + esc(money(Math.max(0, goal - b.thisMonthNet))) + ' à encaisser ce mois-ci.') + '</div></div>'
      : '<div class="callout mb-3" style="display:flex;">' + I('activity', 16) + '<div>Pas d’objectif mensuel pour cette monnaie. <a href="#adm-profile" class="link-inline" data-go="adm-profile">Définis-en un dans « Profil & alertes »</a> pour suivre ta progression ici.</div></div>';
    var convHtml = cur === 'ROBUX' && (b.toCollect || b.receivedNet || b.thisMonthNet)
      ? '<div class="card mb-3"><div class="card-header"><div><div class="card-title">Valeur estimée en argent réel</div><div class="card-subtitle">Selon le taux DevEx des Paramètres — simple estimation, jamais additionnée aux autres monnaies.</div></div></div>' +
          '<div class="grid-3"><div><div class="kpi-label">À encaisser</div><strong>≈ ' + esc(AG.fmtFiat(b.toCollect)) + '</strong></div>' +
          '<div><div class="kpi-label">Encaissé (net)</div><strong>≈ ' + esc(AG.fmtFiat(b.receivedNet)) + '</strong></div>' +
          '<div><div class="kpi-label">Ce mois-ci (net)</div><strong>≈ ' + esc(AG.fmtFiat(b.thisMonthNet)) + '</strong></div></div></div>'
      : '';

    slot.innerHTML = tabs +
      '<div class="grid-4 mb-3" id="com-kpis">' +
        kpi('Reste à encaisser', money(b.toCollect), b.toCollectCount + ' mission(s)' + (b.lateCount ? ' · <span style="color:var(--crimson);">' + b.lateCount + ' en retard (' + esc(money(b.lateAmount)) + ')</span>' : ''), 'wallet', b.lateCount ? 'accent' : 'amber') +
        kpi('En cours', money(b.active), b.activeCount + ' mission(s)' + (b.pipelineCount ? ' · pipeline ' + esc(money(b.pipeline)) + ' (' + b.pipelineCount + ' prospect/devis)' : ''), 'tasks', 'blue') +
        kpi('Encaissé (net)', money(b.receivedNet), 'Brut ' + esc(money(b.received)) + (b.deposits ? ' · dont ' + esc(money(b.deposits)) + ' d’acomptes' : ''), 'check', 'sage') +
        kpi('Ce mois-ci (net)', money(b.thisMonthNet), 'Année : ' + esc(money(b.yearNet)) + (b.avgTicket ? ' · panier moyen ' + esc(money(b.avgTicket)) : ''), 'activity', 'accent') +
      '</div>' + goalHtml + convHtml +
      '<div class="grid-asymmetric mb-4" style="align-items:start;">' +
        '<div class="card"><div class="card-header"><div><div class="card-title">Encaissé par mois</div><div class="card-subtitle">Net après frais, missions soldées sur 12 mois · ' + esc(CUR_LABEL[cur] || cur) + '</div></div></div>' + incomeChart(b.series, cur) + '</div>' +
        '<div class="card"><div class="card-header"><div class="card-title">Meilleurs clients</div></div>' + clients + '</div>' +
      '</div>';

    wireGo(slot);
    slot.querySelectorAll('#com-cur [data-cur]').forEach(function (btn) {
      btn.addEventListener('click', function () { COM.cur = btn.getAttribute('data-cur'); drawCommissionSummary(slot, sum); });
    });
  }

  function openAccountingExport() {
    var y = new Date().getFullYear();
    var years = [y, y - 1, y - 2, y - 3].map(function (v) { return '<option value="' + v + '">' + v + '</option>'; }).join('');
    var months = '<option value="">Toute l’année</option>' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(function (m) {
      var mm = (m < 10 ? '0' : '') + m;
      return '<option value="' + mm + '">' + monthLabel(y + '-' + mm, true).replace(/ \d+$/, '') + '</option>';
    }).join('');
    AG.openModal({
      title: 'Export comptable des encaissements',
      bodyHtml: '<p class="page-sub" style="margin-bottom:12px;">CSV des missions soldées (date de paiement, client, facture liée, montant brut, frais, net) avec un total par monnaie — prêt à donner à un comptable ou à ouvrir dans un tableur.</p>' +
        '<div class="form-row"><div class="field"><label class="field-label">Année</label><select class="select" id="ax-y">' + years + '</select></div>' +
        '<div class="field"><label class="field-label">Mois</label><select class="select" id="ax-m">' + months + '</select></div></div>' +
        '<div class="field"><label class="field-label">Monnaie</label><select class="select" id="ax-c"><option value="">Toutes (totaux séparés)</option><option value="EUR">Euro</option><option value="USD">Dollar</option><option value="ROBUX">Robux</option></select></div>',
      footerHtml: '<button class="btn btn-secondary" data-close-modal>Annuler</button><button class="btn btn-primary" id="ax-go">' + I('download', 14) + ' Télécharger le CSV</button>',
      onMount: function (modal, close) {
        modal.querySelector('#ax-go').addEventListener('click', function () {
          AG.v2Download('adm_commissions/accounting', { year: modal.querySelector('#ax-y').value, month: modal.querySelector('#ax-m').value, currency: modal.querySelector('#ax-c').value })
            .then(function () { close(); }).catch(function (e) { AG.toast(e.message, 'error'); });
        });
      }
    });
  }

  V.renderAdmCommissions = function (el) {
    var route = AG.state.route;
    var slot = null;
    var last = null;
    function load() {
      return AG.v2('adm_commissions/summary').then(function (r) {
        last = r.summary;
        COM.goals = r.goals || {};
        if (slot && alive(el, route)) drawCommissionSummary(slot, last);
      }).catch(function (err) {
        if (slot && alive(el, route)) slot.innerHTML = errorState(err);
      });
    }
    return V.renderAdmCollection(el, 'adm_commissions', {
      headerExtra: '<button class="btn btn-secondary btn-sm" id="com-acc" title="Exporter les encaissements pour la comptabilité">' + I('download', 13) + ' Export comptable</button>',
      onHeader: function (root) { root.querySelector('#com-acc').addEventListener('click', openAccountingExport); },
      onMount: function (s) { slot = s; slot.innerHTML = spinner(); load(); },
      onChange: load
    });
  };

  function subtitleOf(name) {
    var m = {
      adm_notes: 'Notes confidentielles de direction, classées par catégorie.',
      adm_journal: 'Chronologie des événements marquants du studio.',
      adm_decisions: 'Qui a décidé quoi, quand et pourquoi.',
      adm_tasks: 'Suivi des tâches réservées à l’administration.',
      adm_meetings: 'Comptes rendus, décisions et actions de suivi.',
      adm_policies: 'Règles internes, procédures et leur date de révision.',
      adm_checklists: 'Listes de contrôle réutilisables à partir de modèles.',
      adm_contracts: 'Contrats, accords de confidentialité et échéances.',
      adm_budget: 'Dépenses et engagements en Robux.',
      adm_contacts: 'Partenaires, prestataires et contacts d’urgence.',
      adm_members: 'Suivi, performance et revues des membres de l’équipe.',
      adm_access: 'Qui a accès à quoi, avec double authentification et revues.',
      adm_incidents: 'Déclarer, analyser et clore les incidents de sécurité ou d’exploitation.',
      adm_risks: 'Probabilité × impact, mesures de réduction et suivi.',
      adm_clients: 'Fiches de tes clients : contact, canal, notes. Les totaux viennent de tes commissions et factures.',
      adm_invoices: 'Devis et factures numérotés automatiquement, imprimables en PDF, avec relances.',
      adm_payouts: 'Calculs de répartition des revenus Robux entre les membres, à conserver après versement.',
      adm_applications: 'Suivi des candidatures : de « nouvelle » à « acceptée ».',
      adm_portfolio: 'Jeux, logiciels et réalisations affichés sur la page publique, avec leurs logos.',
      adm_pipeline: 'De l’idée à la sortie : où en est chaque jeu du studio.',
      adm_bugs: 'Bugs et tests à corriger, par gravité et par responsable.',
      adm_changelog: 'Historique des mises à jour de vos jeux et logiciels (peut être publié sur la vitrine).',
      adm_events: 'Sorties, réunions, congés et échéances de l’équipe.',
      adm_timelog: 'Heures passées par personne et par projet.',
      adm_wiki: 'Documentation interne : règles, guides, procédures. Le texte accepte un peu de Markdown.',
      adm_assets: 'Modèles, sons, images et scripts partagés, avec leur identifiant Roblox.',
      adm_commissions: 'Tes missions de développeur : c’est le client qui te paie. Les commissions de recrutement du studio restent dans « Commissions ».'
    };
    return m[name] || '';
  }

  function emptyHint(name) {
    var d = META && META.collections && META.collections[name];
    if (d && d.access === 'team') return 'Les éléments créés ici sont visibles par toute l’équipe.';
    if (name === 'adm_portfolio') return 'Ajoute un jeu ou un logiciel avec son logo, coche « visible » puis active la vitrine dans « Profil & alertes ».';
    if (name === 'adm_invoices') return 'Crée un devis ou une facture, ou génère-en un depuis une commission.';
    if (name === 'adm_commissions') return 'Ajoute ta première mission : client, montant convenu, acompte et échéance. Tout reste visible par toi seul.';
    return name === 'adm_checklists' ? 'Astuce : créez une checklist à partir d’un modèle prêt à l’emploi.' : 'Les éléments créés ici sont visibles uniquement par les administrateurs.';
  }

  function rowActions(it) {
    return '<button class="btn-icon" data-edit="' + esc(it.id) + '" title="Modifier">' + I('edit', 14) + '</button>' +
      '<button class="btn-icon" data-del="' + esc(it.id) + '" title="Supprimer" style="color:var(--crimson);">' + I('trash', 14) + '</button>';
  }

  function tableHtml(def, rows, u) {
    var cols = columnsOf(def);
    var allChecked = rows.length && rows.every(function (r) { return u.sel[r.id]; });
    return '<div class="table-wrap"><table><thead><tr>' +
      '<th style="width:34px;"><input type="checkbox" id="sel-all" ' + (allChecked ? 'checked' : '') + ' aria-label="Tout sélectionner" /></th>' +
      cols.map(function (k) { return '<th>' + esc(fieldOf(def, k).label) + '</th>'; }).join('') +
      '<th></th></tr></thead><tbody>' +
      rows.map(function (it) {
        return '<tr data-row="' + esc(it.id) + '" style="cursor:pointer;">' +
          '<td><input type="checkbox" data-sel="' + esc(it.id) + '" ' + (u.sel[it.id] ? 'checked' : '') + ' aria-label="Sélectionner" /></td>' +
          cols.map(function (k, i) {
            var c = cell(fieldOf(def, k), it, false);
            return '<td>' + (i === 0 ? '<strong>' + c + '</strong>' : c) + '</td>';
          }).join('') +
          '<td class="td-right" style="white-space:nowrap;">' + rowActions(it) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  var TONE_COLOR = { accent: 'terracotta', sage: 'sage', amber: 'amber', blue: 'blue', crimson: 'crimson', '': 'neutral' };

  function cardsHtml(def, rows) {
    return '<div class="notes-grid">' + rows.map(function (it) {
      var firstBadge = def.badgeFields[0] ? optionOf(fieldOf(def, def.badgeFields[0]), it[def.badgeFields[0]]) : null;
      var color = TONE_COLOR[firstBadge ? firstBadge[2] : ''] || 'neutral';
      var badges = def.badgeFields.map(function (k) { return cell(fieldOf(def, k), it); }).join(' ') +
        (it.confidential ? ' ' + badge('crimson', 'Confidentiel') : '');
      var meta = def.metaFields.map(function (k) {
        return it[k] ? '<span>' + esc(fieldOf(def, k).label) + ' : <strong>' + esc(AG.fmtDate(it[k])) + '</strong></span>' : '';
      }).join('');
      var checklist = '';
      if (def.name === 'adm_checklists') {
        checklist = '<div class="mini-bar" title="' + (it.progressPct || 0) + ' %"><div style="width:' + (it.progressPct || 0) + '%;"></div></div>' +
          '<div class="chk-list">' + (it.items || []).map(function (x, idx) {
            return '<label class="checkbox-row' + (x.done ? ' chk-done' : '') + '"><input type="checkbox" data-chk="' + esc(it.id) + '" data-idx="' + idx + '" ' + (x.done ? 'checked' : '') + ' /> <span>' + esc(x.text) + '</span></label>';
          }).join('') + '</div>';
      }
      var thumb = '';
      if (def.thumb) {
        // Sans logo propre : logo par défaut du studio (jeux = ASTRO GAMES STUDIO, logiciels = ASTRO STUDIO).
        var src = safeImg(it[def.thumb]) || (def.name === 'adm_portfolio' ? (it.kind === 'software' ? '/img/logo-logiciels.png' : it.kind === 'game' ? '/img/logo-jeux.png' : '') : '');
        thumb = src ? '<img class="logo-thumb" src="' + esc(src) + '" alt="" loading="lazy" />'
          : '<span class="logo-thumb logo-ph" aria-hidden="true">' + esc(String(it[def.titleField] || '?').charAt(0).toUpperCase()) + '</span>';
      }
      return '<article class="note-card color-' + color + '">' +
        '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;">' +
          (thumb ? '<div style="display:flex;align-items:center;gap:12px;min-width:0;">' + thumb + '<strong style="font-family:var(--font-serif);font-size:18px;font-weight:500;">' + esc(it[def.titleField]) + '</strong></div>'
            : '<strong style="font-family:var(--font-serif);font-size:18px;font-weight:500;">' + esc(it[def.titleField]) + '</strong>') +
          ('pinned' in it || def.name === 'adm_notes' ? '<button class="btn-icon" data-pin="' + esc(it.id) + '" title="' + (it.pinned ? 'Désépingler' : 'Épingler') + '" style="' + (it.pinned ? 'color:var(--accent);' : '') + '">' + I('pin', 14) + '</button>' : '') +
        '</div>' +
        (badges.trim() ? '<div style="display:flex;gap:6px;flex-wrap:wrap;">' + badges + '</div>' : '') +
        (def.bodyField && it[def.bodyField] ? '<div class="note-content clamp">' + esc(it[def.bodyField]) + '</div>' : '') +
        checklist +
        (meta ? '<div class="card-meta">' + meta + '</div>' : '') +
        (it.tags && it.tags.length ? '<div style="display:flex;gap:5px;flex-wrap:wrap;">' + it.tags.map(function (t) { return '<span class="badge" style="font-size:10.5px;">#' + esc(t) + '</span>'; }).join('') + '</div>' : '') +
        '<div class="note-footer"><span>' + esc(it.createdBy || '') + ' · ' + esc(AG.fmtRelative(it.updatedAt || it.createdAt)) + '</span><span>' +
          (def.readView ? '<button class="btn btn-secondary btn-sm" data-read="' + esc(it.id) + '">' + I('eye', 12) + ' Lire</button> ' : '') + rowActions(it) + '</span></div>' +
      '</article>';
    }).join('') + '</div>';
  }

  function kanbanHtml(def, statusField, rows) {
    var cols = statusField.options || [];
    return '<div class="kanban-board" style="grid-template-columns:repeat(' + cols.length + ',minmax(200px,1fr));">' + cols.map(function (o) {
      var list = rows.filter(function (r) { return r[statusField.key] === o[0]; });
      return '<div class="kanban-col" data-status="' + esc(o[0]) + '">' +
        '<div class="kanban-col-head"><div class="kanban-col-title">' + badge(o[2], o[1]) + '</div><span class="card-subtitle">' + list.length + '</span></div>' +
        list.map(function (it) {
          var prio = def.kanbanBadges
            ? def.kanbanBadges.map(function (k) { return cell(fieldOf(def, k), it); }).join(' ')
            : def.fields.filter(function (f) { return f.type === 'select' && f.key !== statusField.key; }).slice(0, 2).map(function (f) { return cell(f, it); }).join(' ');
          var metaHtml = def.kanbanMeta
            ? '<span>' + cell(fieldOf(def, def.kanbanMeta[0]), it) + '</span><strong>' + cell(fieldOf(def, def.kanbanMeta[1]), it) + '</strong>'
            : '<span>' + esc(it.owner || it.detectedBy || '') + '</span><span>' + esc(it.dueDate || it.date ? AG.fmtDate(it.dueDate || it.date) : '') + '</span>';
          return '<div class="task-card k-card" draggable="true" data-id="' + esc(it.id) + '">' +
            '<div class="task-title">' + esc(it[def.titleField]) + '</div>' +
            (it.description || it.notes ? '<div class="task-desc">' + esc(it.description || it.notes) + '</div>' : '') +
            '<div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:8px;">' + prio + (isOverdue(def, it) ? badge('crimson', 'En retard') : '') + '</div>' +
            '<div class="task-meta">' + metaHtml + '</div>' +
            (def.kanbanMeta && it.dueDate ? '<div class="task-meta" style="margin-top:4px;"><span>' + I('calendar', 11) + ' ' + esc(AG.fmtDate(it.dueDate)) + '</span></div>' : '') +
          '</div>';
        }).join('') + '</div>';
    }).join('') + '</div>';
  }

  // Image affichable : lien https ou logo hébergé par ce site (jamais javascript: ni data:).
  function safeImg(u) {
    var t = String(u || '').trim();
    return /^https:\/\//i.test(t) || /^\/api\/v2\?route=public\/logo&/.test(t) || /^\/img\/[\w-]+\.png$/.test(t) ? t : '';
  }

  // Mini-rendu Markdown (titres, gras, italique, code, listes, liens https) : tout est échappé d'abord.
  function md(text) {
    function inline(t) {
      return esc(t)
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
        .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    }
    var out = [], para = [], list = null, code = null;
    function flushPara() { if (para.length) { out.push('<p>' + para.map(inline).join('<br>') + '</p>'); para = []; } }
    function flushList() { if (list) { out.push('<' + list.tag + '>' + list.items.map(function (x) { return '<li>' + inline(x) + '</li>'; }).join('') + '</' + list.tag + '>'); list = null; } }
    String(text || '').replace(/\r/g, '').split('\n').forEach(function (line) {
      if (/^```/.test(line)) {
        if (code) { out.push('<pre><code>' + esc(code.join('\n')) + '</code></pre>'); code = null; } else { flushPara(); flushList(); code = []; }
        return;
      }
      if (code) { code.push(line); return; }
      var h = /^(#{1,3})\s+(.*)$/.exec(line);
      var ul = /^\s*[-*]\s+(.*)$/.exec(line);
      var ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
      if (h) { flushPara(); flushList(); out.push('<h' + (h[1].length + 2) + '>' + inline(h[2]) + '</h' + (h[1].length + 2) + '>'); }
      else if (ul || ol) {
        flushPara();
        var tag = ul ? 'ul' : 'ol';
        if (!list || list.tag !== tag) { flushList(); list = { tag: tag, items: [] }; }
        list.items.push((ul || ol)[1]);
      }
      else if (!line.trim()) { flushPara(); flushList(); }
      else { flushList(); para.push(line); }
    });
    if (code) out.push('<pre><code>' + esc(code.join('\n')) + '</code></pre>');
    flushPara(); flushList();
    return out.join('');
  }

  function openReader(def, it, onEdit, readOnly) {
    AG.openModal({
      title: it[def.titleField] || def.singular,
      large: true,
      bodyHtml: '<div class="md-body">' + (md(it[def.bodyField || 'content']) || '<p class="td-muted">Page vide.</p>') + '</div>',
      footerHtml: '<button class="btn btn-secondary" data-close-modal>Fermer</button>' + (readOnly ? '' : '<button class="btn btn-primary" id="rd-edit">' + I('edit', 13) + ' Modifier</button>'),
      onMount: function (modal, close) {
        var b = modal.querySelector('#rd-edit');
        if (b) b.addEventListener('click', function () { close(); onEdit(); });
      }
    });
  }

  // Réduit une image choisie à 256 px max et la renvoie en data: URL (PNG, sinon JPEG si trop lourd).
  function readImage(file) {
    return new Promise(function (resolve, reject) {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { reject(new Error('Format non pris en charge : utilise PNG, JPG ou WebP.')); return; }
      if (file.size > 8 * 1024 * 1024) { reject(new Error('Image trop lourde (8 Mo maximum).')); return; }
      var fr = new FileReader();
      fr.onerror = function () { reject(new Error('Lecture du fichier impossible.')); };
      fr.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('Image illisible.')); };
        img.onload = function () {
          var tries = [[256, 'image/png'], [256, 'image/jpeg'], [192, 'image/jpeg'], [128, 'image/jpeg']];
          for (var i = 0; i < tries.length; i++) {
            var max = tries[i][0];
            var k = Math.min(1, max / Math.max(img.width, img.height));
            var c = document.createElement('canvas');
            c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
            var ctx = c.getContext('2d');
            if (tries[i][1] === 'image/jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height); }
            ctx.drawImage(img, 0, 0, c.width, c.height);
            var url = c.toDataURL(tries[i][1], 0.88);
            if (url.length <= 150000) { resolve(url); return; }
          }
          reject(new Error('Image trop détaillée : choisis un logo plus simple.'));
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }

  // ----- formulaires

  var SHORT = { select: 1, number: 1, money: 1, amount: 1, date: 1, person: 1, bool: 1 };

  function fieldHtml(f, val) {
    var h = fieldHtmlRaw(f, val);
    return f.hint ? h.replace(/<\/div>$/, '<span class="field-hint">' + esc(f.hint) + '</span></div>') : h;
  }

  function fieldHtmlRaw(f, val) {
    var id = 'ff-' + f.key;
    var req = f.required ? ' <span style="color:var(--crimson);">*</span>' : '';
    var label = '<label class="field-label" for="' + id + '">' + esc(f.label) + req + '</label>';
    var v = val;
    switch (f.type) {
      case 'textarea':
        return '<div class="field">' + label + '<textarea class="textarea" id="' + id + '" data-key="' + f.key + '" rows="5" maxlength="' + (f.max || 4000) + '">' + esc(v || '') + '</textarea></div>';
      case 'select':
        return '<div class="field">' + label + '<select class="select" id="' + id + '" data-key="' + f.key + '">' +
          (f.options || []).map(function (o) { return '<option value="' + esc(o[0]) + '"' + (v === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></div>';
      case 'number':
      case 'money':
      case 'amount': {
        var min = f.min !== undefined ? f.min : (f.type === 'amount' || f.type === 'money' ? 0 : undefined);
        return '<div class="field">' + label + '<input class="input" type="number" id="' + id + '" data-key="' + f.key + '" step="' + (f.type === 'amount' ? '0.01' : '1') + '"' +
          (min !== undefined ? ' min="' + min + '"' : '') + (f.max !== undefined ? ' max="' + f.max + '"' : '') + ' value="' + esc(v === undefined || v === null ? '' : v) + '" /></div>';
      }
      case 'date':
        return '<div class="field">' + label + '<input class="input" type="date" id="' + id + '" data-key="' + f.key + '" value="' + esc(v || '') + '" /></div>';
      case 'bool':
        return '<div class="field"><span class="field-label">&nbsp;</span><label class="checkbox-row" style="padding-top:8px;"><input type="checkbox" id="' + id + '" data-key="' + f.key + '" ' + (v ? 'checked' : '') + ' /> ' + esc(f.label) + '</label></div>';
      case 'tags':
        return '<div class="field">' + label + '<input class="input" id="' + id + '" data-key="' + f.key + '" placeholder="séparées par des virgules" value="' + esc((v || []).join(', ')) + '" /></div>';
      case 'person':
        return '<div class="field">' + label + '<input class="input" id="' + id + '" data-key="' + f.key + '" list="dl-people" maxlength="' + (f.max || 80) + '" value="' + esc(v || '') + '" /></div>';
      case 'url':
        return '<div class="field">' + label + '<input class="input" id="' + id + '" data-key="' + f.key + '" placeholder="https://" maxlength="300" value="' + esc(v || '') + '" /></div>';
      case 'image':
        return '<div class="field">' + label + '<div class="img-field" data-img="' + f.key + '">' +
          '<span class="img-prev">' + (safeImg(v) ? '<img src="' + esc(safeImg(v)) + '" alt="" />' : '<span class="td-muted" style="font-size:11px;">Aucun</span>') + '</span>' +
          '<div style="display:flex;flex-direction:column;gap:6px;align-items:flex-start;">' +
            '<input type="file" class="input" accept="image/png,image/jpeg,image/webp" data-file="' + f.key + '" style="padding:6px;" />' +
            '<button type="button" class="btn btn-ghost btn-sm" data-img-clear="' + f.key + '">Retirer le logo</button>' +
          '</div></div></div>';
      case 'checklist':
        return '<div class="field">' + label + '<div class="chk-editor" id="' + id + '" data-key="' + f.key + '">' +
          (v || []).map(chkRow).join('') + '</div><button type="button" class="btn btn-secondary btn-sm" id="chk-add" style="align-self:flex-start;">' + I('plus', 12) + ' Ajouter une ligne</button></div>';
      default:
        return '<div class="field">' + label + '<input class="input" id="' + id + '" data-key="' + f.key + '" maxlength="' + (f.max || 200) + '" value="' + esc(v || '') + '" /></div>';
    }
  }

  function chkRow(x) {
    return '<div class="chk-row"><input type="checkbox" ' + (x && x.done ? 'checked' : '') + ' aria-label="Fait" /><input class="input" maxlength="200" placeholder="Élément de la liste" value="' + esc((x && x.text) || '') + '" />' +
      '<button type="button" class="btn-icon chk-rm" aria-label="Retirer">' + I('close', 14) + '</button></div>';
  }

  function openFormByName(name, item, done) {
    loadMeta().then(function (m) { openForm(m.collections[name], item, done); }).catch(function (e) { AG.toast(e.message, 'error'); });
  }

  function openForm(def, item, done) {
    var isEdit = Boolean(item && item.id);
    var fields = def.fields.filter(function (f) { return !f.virtual && !f.hidden; });
    var imgState = {};
    var html = '';
    var buf = [];
    var flush = function () {
      if (!buf.length) return;
      html += '<div class="form-row">' + buf.join('') + (buf.length === 1 ? '<div></div>' : '') + '</div>';
      buf = [];
    };
    fields.forEach(function (f) {
      var val = isEdit ? item[f.key] : (item && item[f.key] !== undefined ? item[f.key] : (f.default === 'today' ? todayStr() : f.default));
      if (f.type === 'image') val = isEdit && item.hasLogoData ? item.logoSrc : '';
      var h = fieldHtml(f, val);
      if (SHORT[f.type]) { buf.push(h); if (buf.length === 2) flush(); } else { flush(); html += h; }
    });
    flush();
    var people = '<datalist id="dl-people">' + AG.getPeopleSuggestions().map(function (p) { return '<option value="' + esc(p) + '"></option>'; }).join('') + '</datalist>';

    AG.openModal({
      title: (isEdit ? 'Modifier — ' : 'Nouveau — ') + def.singular,
      large: true,
      bodyHtml: '<form id="adm-form" novalidate>' + html + people + '<div id="adm-form-err" class="callout callout-amber" style="display:none;"></div></form>',
      footerHtml: (isEdit ? '<button class="btn btn-danger" id="adm-del" style="margin-right:auto;">' + I('trash', 14) + ' Supprimer</button>' : '') +
        (isEdit && def.name === 'adm_commissions'
          ? '<button class="btn btn-secondary" id="adm-mk-quote" title="Créer un devis à partir de cette mission">' + I('note', 13) + ' Devis</button>' +
            '<button class="btn btn-secondary" id="adm-mk-invoice" title="Créer une facture à partir de cette mission">' + I('note', 13) + ' Facture</button>' +
            (item.balance > 0 ? '<button class="btn btn-secondary" id="adm-mk-remind" title="Préparer un message de relance">' + I('chat', 13) + ' Relance</button>' : '')
          : '') +
        '<button class="btn btn-secondary" data-close-modal>Annuler</button><button class="btn btn-primary" id="adm-save">' + (isEdit ? 'Enregistrer' : 'Créer') + '</button>',
      onMount: function (modal, close) {
        var form = modal.querySelector('#adm-form');
        var err = modal.querySelector('#adm-form-err');
        var addBtn = modal.querySelector('#chk-add');
        if (addBtn) {
          var editor = modal.querySelector('.chk-editor');
          var bindRm = function () {
            editor.querySelectorAll('.chk-rm').forEach(function (b) { b.onclick = function () { b.closest('.chk-row').remove(); }; });
          };
          bindRm();
          addBtn.addEventListener('click', function () {
            editor.insertAdjacentHTML('beforeend', chkRow(null));
            bindRm();
            editor.lastElementChild.querySelector('.input').focus();
          });
        }
        var first = form.querySelector('input.input,textarea');
        if (first) first.focus();
        // Logo : fichier réduit dans le navigateur, envoyé seulement s'il a changé.
        form.querySelectorAll('[data-file]').forEach(function (inp) {
          var key = inp.getAttribute('data-file');
          var prev = form.querySelector('[data-img="' + key + '"] .img-prev');
          inp.addEventListener('change', async function () {
            if (!inp.files || !inp.files[0]) return;
            try {
              var url = await readImage(inp.files[0]);
              imgState[key] = url;
              prev.innerHTML = '<img src="' + esc(url) + '" alt="" />';
            } catch (e) { inp.value = ''; AG.toast(e.message, 'error'); }
          });
        });
        form.querySelectorAll('[data-img-clear]').forEach(function (b) {
          b.addEventListener('click', function () {
            var key = b.getAttribute('data-img-clear');
            imgState[key] = '';
            form.querySelector('[data-img="' + key + '"] .img-prev').innerHTML = '<span class="td-muted" style="font-size:11px;">Aucun</span>';
            var fi = form.querySelector('[data-file="' + key + '"]'); if (fi) fi.value = '';
          });
        });
        var uidIn = form.querySelector('[data-key="universeId"]');
        var luIn = form.querySelector('[data-key="logoUrl"]');
        if (def.name === 'adm_portfolio' && uidIn && luIn) {
          luIn.closest('.field').insertAdjacentHTML('beforeend', '<button type="button" class="btn btn-secondary btn-sm" id="rbx-icon" style="align-self:flex-start;margin-top:6px;">' + I('gamepad', 13) + ' Récupérer l’icône du jeu Roblox</button>');
          modal.querySelector('#rbx-icon').addEventListener('click', async function (ev) {
            var id = uidIn.value.trim();
            if (!/^\d+$/.test(id)) { AG.toast('Renseigne d’abord l’Universe ID du jeu (chiffres).', 'error'); return; }
            ev.target.disabled = true;
            try {
              var r = await AG.v2('portfolio/roblox-icon', { params: { universeId: id } });
              luIn.value = r.url;
              imgState.logoData = '';
              var pv = form.querySelector('[data-img="logoData"] .img-prev'); if (pv) pv.innerHTML = '<img src="' + esc(r.url) + '" alt="" />';
              AG.toast('Icône trouvée : elle sera utilisée comme logo (lien) à l’enregistrement.', 'success');
            } catch (e) { AG.toast(e.message, 'error'); }
            ev.target.disabled = false;
          });
        }
        if (def.name === 'adm_commissions' && isEdit) {
          var mk = async function (kind) {
            try {
              var r = await AG.v2('adm_invoices/from-commission', { method: 'POST', body: { commissionId: item.id, kind: kind } });
              close();
              AG.state.pendingInvoice = r.item.id;
              AG.toast((kind === 'quote' ? 'Devis ' : 'Facture ') + r.item.number + ' créé(e) en brouillon.', 'success');
              go('adm-invoices');
            } catch (e) { AG.toast(e.message, 'error'); }
          };
          modal.querySelector('#adm-mk-quote').addEventListener('click', function () { mk('quote'); });
          modal.querySelector('#adm-mk-invoice').addEventListener('click', function () { mk('invoice'); });
          var rm = modal.querySelector('#adm-mk-remind');
          if (rm) rm.addEventListener('click', function () { if (AG.adm.openReminder) AG.adm.openReminder({ client: item.client, title: item.title, amount: item.balance, currency: item.currency, dueDate: item.dueDate, contact: item.contact }); });
        }
        if (def.name === 'adm_commissions') {
          // Passer une mission à « Payé » pré-remplit la date de paiement (modifiable).
          var stSel = form.querySelector('[data-key="status"]');
          var pdIn = form.querySelector('[data-key="paidDate"]');
          if (stSel && pdIn) stSel.addEventListener('change', function () { if (stSel.value === 'paid' && !pdIn.value) pdIn.value = todayStr(); });
        }

        function collect() {
          var out = {};
          Object.keys(imgState).forEach(function (k) { out[k] = imgState[k]; });
          fields.forEach(function (f) {
            var n = form.querySelector('[data-key="' + f.key + '"]');
            if (!n) return;
            if (f.type === 'bool') out[f.key] = n.checked;
            else if (f.type === 'number' || f.type === 'money' || f.type === 'amount') { if (n.value !== '') out[f.key] = Number(n.value); }
            else if (f.type === 'tags') out[f.key] = n.value.split(',').map(function (t) { return t.trim(); }).filter(Boolean);
            else if (f.type === 'checklist') {
              out[f.key] = Array.prototype.map.call(n.querySelectorAll('.chk-row'), function (r) {
                return { text: r.querySelector('.input').value.trim(), done: r.querySelector('input[type=checkbox]').checked };
              }).filter(function (x) { return x.text; });
            } else out[f.key] = n.value.trim();
          });
          return out;
        }

        async function save() {
          err.style.display = 'none';
          var btn = modal.querySelector('#adm-save');
          btn.disabled = true;
          try {
            await AG.v2(isEdit ? def.name + '/' + item.id : def.name, { method: isEdit ? 'PATCH' : 'POST', body: collect() });
            close();
            AG.toast(isEdit ? 'Modifications enregistrées.' : def.singular + ' créé(e).', 'success');
            if (done) await done();
          } catch (e) {
            btn.disabled = false;
            err.textContent = e.message;
            err.style.display = 'flex';
          }
        }
        modal.querySelector('#adm-save').addEventListener('click', save);
        form.addEventListener('submit', function (e) { e.preventDefault(); save(); });
        var del = modal.querySelector('#adm-del');
        if (del) del.addEventListener('click', function () {
          close();
          confirmModal('Supprimer « ' + (item[def.titleField] || 'cet élément') + ' » ?', 'Cette action est définitive et sera inscrite au journal d’audit.', 'Supprimer', true, async function () {
            await AG.v2(def.name + '/' + item.id, { method: 'DELETE' });
            AG.toast('Supprimé.', 'success');
            if (done) await done();
          });
        });
      }
    });
  }

  function openTemplateModal(templates, done) {
    AG.openModal({
      title: 'Créer une checklist depuis un modèle',
      bodyHtml: '<div class="tpl-list">' + templates.map(function (t) {
        return '<button class="tpl-item" data-tpl="' + esc(t.id) + '"><strong>' + esc(t.title) + '</strong><span>' + t.items + ' étapes</span></button>';
      }).join('') + '</div>',
      footerHtml: '<button class="btn btn-secondary" data-close-modal>Fermer</button>',
      onMount: function (modal, close) {
        modal.querySelectorAll('[data-tpl]').forEach(function (b) {
          b.addEventListener('click', async function () {
            try {
              await AG.v2('adm_checklists/from-template', { method: 'POST', body: { template: b.getAttribute('data-tpl') } });
              close();
              AG.toast('Checklist créée.', 'success');
              if (done) await done();
            } catch (e) { AG.toast(e.message, 'error'); }
          });
        });
      }
    });
  }

  // ==================== AGENDA / ÉCHÉANCES ====================

  V.renderAdmAgenda = async function (el) {
    el.innerHTML = header('Agenda & échéances', 'Revues d’accès, contrats, tâches et politiques à traiter dans les 120 prochains jours.',
      '<button class="btn btn-secondary btn-sm" id="ag-refresh">' + I('refresh', 13) + ' Actualiser</button>') + spinner();
    el.querySelector('#ag-refresh').addEventListener('click', function () { V.renderAdmAgenda(el); });
    var list;
    try { list = (await AG.v2('admin/deadlines', { params: { to: addDays(120) } })).deadlines; } catch (err) {
      if (alive(el, 'adm-agenda')) el.querySelector('.empty-state').outerHTML = errorState(err);
      return;
    }
    if (!alive(el, 'adm-agenda')) return;

    var groups = [
      ['En retard', 'crimson', function (d) { return d.daysLeft < 0; }],
      ['Aujourd’hui et cette semaine', 'amber', function (d) { return d.daysLeft >= 0 && d.daysLeft <= 7; }],
      ['Ce mois-ci', 'blue', function (d) { return d.daysLeft > 7 && d.daysLeft <= 31; }],
      ['Plus tard', '', function (d) { return d.daysLeft > 31; }]
    ];
    var listHtml = groups.map(function (g) {
      var rows = list.filter(g[2]);
      if (!rows.length) return '';
      return '<div class="card mb-3"><div class="card-header"><div class="card-title">' + g[0] + '</div>' + badge(g[1], String(rows.length)) + '</div>' +
        rows.map(function (d) {
          return '<div class="dl-row" data-go="' + esc(routeOf(d.collection)) + '" role="link" tabindex="0">' +
            '<div class="dl-date">' + esc(AG.fmtDate(d.date)) + '</div>' +
            '<div class="alert-body"><strong>' + esc(d.title) + '</strong><span>' + esc(d.kind) + '</span></div>' +
            badge(stateTone(d.state), daysLabel(d.daysLeft)) + '</div>';
        }).join('') + '</div>';
    }).join('') || '<div class="card"><div class="empty-state"><div class="empty-icon">' + I('calendar', 20) + '</div><strong>Aucune échéance</strong><span>Ajoutez des dates de revue ou d’échéance dans vos registres.</span></div></div>';

    var now = new Date();
    var first = new Date(now.getFullYear(), now.getMonth(), 1);
    var offset = (first.getDay() + 6) % 7;
    var days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    var byDate = {};
    list.forEach(function (d) { (byDate[d.date] = byDate[d.date] || []).push(d); });
    var cal = '';
    ['L', 'M', 'M', 'J', 'V', 'S', 'D'].forEach(function (d) { cal += '<div class="cal-h">' + d + '</div>'; });
    for (var i = 0; i < offset; i++) cal += '<div class="cal-cell cal-empty"></div>';
    for (var day = 1; day <= days; day++) {
      var key = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
      var evs = byDate[key] || [];
      cal += '<div class="cal-cell' + (key === todayStr() ? ' cal-today' : '') + (evs.length ? ' cal-has' : '') + '" title="' + esc(evs.map(function (e) { return e.title; }).join(' • ')) + '">' + day + (evs.length ? '<span class="cal-dot">' + evs.length + '</span>' : '') + '</div>';
    }

    el.innerHTML = header('Agenda & échéances', 'Revues d’accès, contrats, tâches et politiques à traiter dans les 120 prochains jours.',
      '<button class="btn btn-secondary btn-sm" id="ag-refresh">' + I('refresh', 13) + ' Actualiser</button>') +
      '<div class="grid-asymmetric"><div>' + listHtml + '</div>' +
      '<div class="card" style="align-self:start;"><div class="card-header"><div class="card-title">' + esc(now.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })) + '</div></div><div class="cal-grid">' + cal + '</div></div></div>';
    wireGo(el);
    el.querySelector('#ag-refresh').addEventListener('click', function () { V.renderAdmAgenda(el); });
  };

  // ==================== RECHERCHE GLOBALE ====================

  V.renderAdmSearch = function (el) {
    el.innerHTML = header('Recherche globale', 'Cherchez dans tous les registres et dans les comptes du portail.') +
      '<div class="card mb-4"><input class="input" id="gs-q" placeholder="Au moins 2 caractères : nom d’un contrat, d’un membre, d’un incident…" autocomplete="off" /></div>' +
      '<div id="gs-res"></div>';
    var input = el.querySelector('#gs-q');
    var res = el.querySelector('#gs-res');
    var timer = null;
    var seq = 0;
    input.focus();
    input.addEventListener('input', function () {
      clearTimeout(timer);
      var q = input.value.trim();
      if (q.length < 2) { res.innerHTML = ''; return; }
      timer = setTimeout(async function () {
        var my = ++seq;
        try {
          var r = await AG.v2('admin/search', { params: { q: q } });
          if (my !== seq) return;
          if (!r.results.length) { res.innerHTML = '<div class="card"><div class="empty-state"><div class="empty-icon">' + I('search', 20) + '</div><strong>Aucun résultat</strong></div></div>'; return; }
          res.innerHTML = '<div class="card">' + r.results.map(function (x) {
            var target = x.collection === 'users' ? 'sec-accounts' : routeOf(x.collection);
            return '<div class="dl-row" data-go="' + esc(target) + '" role="link" tabindex="0"><div class="alert-body"><strong>' + esc(x.title) + '</strong><span>' + esc(x.snippet) + '</span></div>' + badge('', x.label) + '</div>';
          }).join('') + '</div>';
          wireGo(res);
        } catch (err) { res.innerHTML = errorState(err); }
      }, 220);
    });
  };

  // ==================== SAUVEGARDE ====================

  V.renderAdmBackup = async function (el) {
    el.innerHTML = header('Sauvegarde & exports', 'Téléchargez vos données : sauvegarde complète du portail ou export d’un registre.') + spinner();
    var counts;
    try {
      var res = await Promise.all([AG.v2('admin/counts'), loadMeta()]);
      counts = res[0].counts;
    } catch (err) {
      if (alive(el, 'adm-backup')) el.querySelector('.empty-state').outerHTML = errorState(err);
      return;
    }
    if (!alive(el, 'adm-backup')) return;
    var owner = AG.isOwner();
    var total = 0;
    Object.keys(counts).forEach(function (k) { total += counts[k]; });
    el.innerHTML = header('Sauvegarde & exports', 'Téléchargez vos données : sauvegarde complète du portail ou export d’un registre.') +
      '<div class="card mb-4"><div class="card-header"><div><div class="card-title">Sauvegarde complète (JSON)</div><div class="card-subtitle">Toutes les données du portail, sans les mots de passe. Chaque export est inscrit au journal d’audit.</div></div>' +
        (owner ? '<button class="btn btn-primary" id="bk-full">' + I('download', 14) + ' Télécharger la sauvegarde</button>' : badge('', 'Fondateur uniquement')) + '</div>' +
        '<div class="callout callout-accent">' + I('alert', 16) + '<span>Conservez ce fichier dans un endroit privé : il contient les notes, contrats, contacts et le journal d’audit. Il n’existe pas (encore) de fonction de restauration automatique : en cas de besoin, les données se réimportent à la main dans le stockage.</span></div></div>' +
      '<div class="card"><div class="card-header"><div class="card-title">Exports par registre</div><span class="card-subtitle">' + total + ' élément(s) au total</span></div>' +
      '<div class="table-wrap"><table><thead><tr><th>Registre</th><th class="td-right">Éléments</th><th></th></tr></thead><tbody>' +
      Object.keys(META.collections).map(function (k) {
        var d = META.collections[k];
        return '<tr><td><strong>' + esc(d.label) + '</strong></td><td class="td-right">' + (counts[k] || 0) + '</td>' +
          '<td class="td-right" style="white-space:nowrap;"><button class="btn btn-secondary btn-sm" data-exp="' + k + '" data-fmt="csv">CSV</button> <button class="btn btn-secondary btn-sm" data-exp="' + k + '" data-fmt="json">JSON</button></td></tr>';
      }).join('') + '</tbody></table></div></div>';
    var full = el.querySelector('#bk-full');
    if (full) full.addEventListener('click', function () { AG.v2Download('admin/export').catch(function (e) { AG.toast(e.message, 'error'); }); });
    el.querySelectorAll('[data-exp]').forEach(function (b) {
      b.addEventListener('click', function () { AG.v2Download(b.getAttribute('data-exp') + '/export', { format: b.getAttribute('data-fmt') }).catch(function (e) { AG.toast(e.message, 'error'); }); });
    });
  };

  // ==================== EXPLORATEUR API v2 ====================

  var API = { endpoints: null, active: null, filter: '', last: null };

  V.renderAdmApi = async function (el) {
    el.innerHTML = header('Explorateur API v2', 'Testez toutes les routes de l’API d’administration avec votre session.') + spinner();
    try {
      if (!API.endpoints) API.endpoints = (await AG.v2('system/endpoints')).endpoints;
    } catch (err) {
      if (alive(el, 'adm-api')) el.querySelector('.empty-state').outerHTML = errorState(err);
      return;
    }
    if (!alive(el, 'adm-api')) return;
    var eps = API.endpoints;
    if (!API.active) API.active = eps.filter(function (e) { return e.path === 'security/overview'; })[0] || eps[0];

    el.innerHTML = header('Explorateur API v2', eps.length + ' routes. Les requêtes utilisent votre session : les actions d’écriture modifient vraiment les données.',
      '<button class="btn btn-secondary btn-sm" id="api-dl">' + I('download', 13) + ' Catalogue (JSON)</button>') +
      '<div class="api-layout"><div class="api-menu card" id="api-menu"></div><div id="api-main"></div></div>';

    el.querySelector('#api-dl').addEventListener('click', function () {
      var blob = new Blob([JSON.stringify(eps, null, 2)], { type: 'application/json' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'api-v2-catalogue.json'; a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 500);
    });

    function drawMenu() {
      var f = API.filter.toLowerCase();
      var groups = {};
      eps.forEach(function (e) {
        if (f && (e.path + ' ' + e.method + ' ' + e.desc).toLowerCase().indexOf(f) === -1) return;
        (groups[e.group] = groups[e.group] || []).push(e);
      });
      el.querySelector('#api-menu').innerHTML = '<input class="input" id="api-filter" placeholder="Filtrer…" value="' + esc(API.filter) + '" style="margin-bottom:10px;" />' +
        Object.keys(groups).map(function (g) {
          return '<div class="api-menu-group">' + esc(g) + '</div>' + groups[g].map(function (e) {
            var idx = eps.indexOf(e);
            return '<button class="api-ep' + (API.active === e ? ' active' : '') + '" data-ep="' + idx + '"><span class="m m-' + e.method + '">' + e.method + '</span><span class="p">/' + esc(e.path) + '</span></button>';
          }).join('');
        }).join('');
      var inp = el.querySelector('#api-filter');
      inp.addEventListener('input', function () { API.filter = inp.value; var pos = inp.selectionStart; drawMenu(); var n = el.querySelector('#api-filter'); n.focus(); n.setSelectionRange(pos, pos); });
      el.querySelectorAll('[data-ep]').forEach(function (b) {
        b.addEventListener('click', function () { API.active = eps[Number(b.getAttribute('data-ep'))]; API.last = null; drawMenu(); drawMain(); });
      });
    }

    function drawMain() {
      var e = API.active;
      var hasId = /:id/.test(e.path);
      var wantsBody = e.method !== 'GET' && e.method !== 'DELETE';
      el.querySelector('#api-main').innerHTML =
        '<div class="card mb-3">' +
          '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px;"><span class="m m-' + e.method + '" style="font-size:13px;">' + e.method + '</span><code class="mono" style="font-size:14px;">/api/v2?route=' + esc(e.path) + '</code>' + (e.public ? badge('sage', 'Public') : badge('', 'Admin')) + '</div>' +
          '<p class="card-subtitle" style="margin-bottom:14px;">' + esc(e.desc) + '</p>' +
          (hasId ? '<div class="field"><label class="field-label" for="api-id">Identifiant (:id)</label><input class="input mono" id="api-id" placeholder="ex. anote_xxxx" /></div>' : '') +
          '<div class="field"><label class="field-label" for="api-qs">Paramètres de requête</label><input class="input mono" id="api-qs" placeholder="q=test&limit=10" /></div>' +
          (wantsBody || e.method === 'DELETE' ? '<div class="field"><label class="field-label" for="api-body">Corps JSON</label><textarea class="textarea mono" id="api-body" rows="5" placeholder="{ }">' + esc(sampleBody(e)) + '</textarea></div>' : '') +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;"><button class="btn btn-primary" id="api-send">' + I('send', 14) + ' Envoyer</button><button class="btn btn-secondary" id="api-curl">' + I('copy', 14) + ' Copier en cURL</button></div>' +
        '</div>' +
        '<div class="card" id="api-out"><div class="card-subtitle">La réponse s’affichera ici.</div></div>';

      function buildUrl() {
        var path = e.path;
        if (hasId) {
          var id = el.querySelector('#api-id').value.trim();
          if (!id) throw new Error('Renseignez l’identifiant (:id).');
          path = path.replace(':id', encodeURIComponent(id));
        }
        var qs = el.querySelector('#api-qs').value.trim().replace(/^[?&]+/, '');
        return '/api/v2?route=' + path + (qs ? '&' + qs : '');
      }

      el.querySelector('#api-curl').addEventListener('click', function () {
        try {
          var bodyEl = el.querySelector('#api-body');
          var cmd = 'curl -X ' + e.method + ' "' + location.origin + buildUrl() + '" -H "Cookie: ag_studio_session=<votre cookie>"' +
            (bodyEl && bodyEl.value.trim() ? ' -H "Content-Type: application/json" -d \'' + bodyEl.value.trim().replace(/'/g, "'\\''") + '\'' : '');
          AG.copyText(cmd);
        } catch (err) { AG.toast(err.message, 'error'); }
      });

      el.querySelector('#api-send').addEventListener('click', async function () {
        var out = el.querySelector('#api-out');
        var url;
        try { url = buildUrl(); } catch (err) { AG.toast(err.message, 'error'); return; }
        var bodyEl = el.querySelector('#api-body');
        var opts = { method: e.method, credentials: 'same-origin', headers: {} };
        if (bodyEl && bodyEl.value.trim()) {
          try { JSON.parse(bodyEl.value); } catch (_) { AG.toast('Le corps n’est pas un JSON valide.', 'error'); return; }
          opts.body = bodyEl.value; opts.headers['Content-Type'] = 'application/json';
        }
        if (e.method !== 'GET') {
          if (!window.confirm(e.method + ' ' + e.path + ' va modifier des données réelles. Continuer ?')) return;
        }
        out.innerHTML = spinner('Requête en cours…');
        var t0 = performance.now();
        try {
          var res = await fetch(url, opts);
          var text = await res.text();
          var ms = Math.round(performance.now() - t0);
          var pretty = text;
          try { pretty = JSON.stringify(JSON.parse(text), null, 2); } catch (_) {}
          if (pretty.length > 60000) pretty = pretty.slice(0, 60000) + '\n… (tronqué)';
          out.innerHTML = '<div style="display:flex;gap:10px;align-items:center;margin-bottom:10px;">' + badge(res.ok ? 'sage' : 'crimson', 'HTTP ' + res.status) + '<span class="card-subtitle">' + ms + ' ms · ' + (text.length / 1024).toFixed(1) + ' Ko</span>' +
            '<button class="btn btn-ghost btn-sm" id="api-copy" style="margin-left:auto;">' + I('copy', 13) + ' Copier</button></div><pre class="json-viewer">' + esc(pretty) + '</pre>';
          out.querySelector('#api-copy').addEventListener('click', function () { AG.copyText(pretty); });
        } catch (err) {
          out.innerHTML = '<div class="callout callout-amber">' + I('alert', 16) + '<span>' + esc(err.message) + '</span></div>';
        }
      });
    }

    drawMenu();
    drawMain();
  };

  function sampleBody(e) {
    var p = e.path;
    if (e.method === 'POST' && /^adm_[a-z_]+$/.test(p)) return JSON.stringify({ title: 'Exemple' }, null, 2);
    if (p === 'security/blocklist') return JSON.stringify({ ip: '203.0.113.5', reason: 'Test' }, null, 2);
    if (p === 'security/audit/note') return JSON.stringify({ text: 'Vérification manuelle effectuée.' }, null, 2);
    if (/\/bulk$/.test(p)) return JSON.stringify({ action: 'update', ids: [], patch: {} }, null, 2);
    if (/accounts\/(en|dis)able/.test(p)) return JSON.stringify({ id: '' }, null, 2);
    if (/from-template/.test(p)) return JSON.stringify({ template: 'durcissement-securite' }, null, 2);
    if (/revoke-sessions/.test(p)) return JSON.stringify({ keepMe: true }, null, 2);
    return e.method === 'PATCH' || e.method === 'PUT' ? '{\n  \n}' : '';
  }
})();
