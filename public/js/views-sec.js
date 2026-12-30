(function () {
  'use strict';

  // Cybersécurité (défensive, sur votre propre portail) : score et contrôles, surveillance des connexions,
  // comptes, liste de blocage d'IP, configuration, journal d'audit et boîte à outils locale.
  // Rien n'est envoyé à un service tiers, à une exception près et signalée : la vérification de fuite de mot de passe
  // (k-anonymat : seuls 5 caractères d'une empreinte SHA-1 quittent le navigateur).

  var AG = window.AG;
  var I = window.AGIcon;
  var esc = AG.esc;
  var V = AG.views;
  var A = AG.adm;

  function toastErr(err) { AG.toast((err && err.message) || 'Erreur', 'error'); }

  // ==================== CENTRE DE SÉCURITÉ ====================

  var STATUS_META = {
    fail: ['crimson', 'Critique', 'alert'],
    warn: ['amber', 'À améliorer', 'alert'],
    ok: ['sage', 'Conforme', 'check'],
    info: ['blue', 'Information', 'eye']
  };

  V.renderSecCenter = async function (el) {
    var title = 'Centre de sécurité';
    var sub = 'Contrôles automatiques de votre portail, classés par urgence.';
    el.innerHTML = A.header(title, sub) + A.spinner();
    var sec;
    try { sec = (await AG.v2('security/overview')).security; } catch (err) {
      if (A.alive(el, 'sec-center')) el.querySelector('.empty-state').outerHTML = A.errorState(err);
      return;
    }
    if (!A.alive(el, 'sec-center')) return;
    var sum = sec.summary || {};
    var order = ['fail', 'warn', 'ok', 'info'];
    var todo = sec.checks.filter(function (c) { return c.status === 'fail' || c.status === 'warn'; })
      .sort(function (a, b) { return (a.status === 'fail' ? 0 : 1) - (b.status === 'fail' ? 0 : 1) || b.weight - a.weight; }).slice(0, 4);

    el.innerHTML = A.header(title, sub,
      '<button class="btn btn-secondary btn-sm" id="sc-refresh">' + I('refresh', 13) + ' Réévaluer</button>' +
      '<button class="btn btn-primary btn-sm" id="sc-report">' + I('download', 13) + ' Rapport (.md)</button>') +
      '<div class="grid-asymmetric mb-4" style="align-items:start;">' +
        '<div class="card"><div class="card-header"><div class="card-title">Score global</div></div>' +
          '<div class="score-row">' + A.gauge(sec.score, sec.grade) +
          '<div class="score-side">' +
            '<div class="score-line">' + A.badge('sage', (sum.ok || 0) + ' conformes') + '</div>' +
            '<div class="score-line">' + A.badge('amber', (sum.warn || 0) + ' à améliorer') + '</div>' +
            '<div class="score-line">' + A.badge('crimson', (sum.fail || 0) + ' critiques') + '</div>' +
            '<p class="card-subtitle" style="margin-top:8px;">Chaque contrôle compte selon son poids : conforme = 100 %, à améliorer = 50 %, critique = 0 %.</p>' +
          '</div></div></div>' +
        '<div class="card"><div class="card-header"><div class="card-title">Plan d’action</div></div>' +
          (todo.length ? todo.map(function (c, i) {
            return '<div class="alert-row" ' + (c.route ? 'data-go="' + esc(c.route) + '" role="link" tabindex="0"' : '') + '>' +
              '<span class="step-no">' + (i + 1) + '</span><div class="alert-body"><strong>' + esc(c.title) + '</strong><span>' + esc(c.detail) + '</span></div>' +
              (c.route ? '<span class="alert-go">' + I('external', 13) + '</span>' : '') + '</div>';
          }).join('') : '<div class="empty-state" style="padding:22px;"><div class="empty-icon">' + I('check', 20) + '</div><strong>Rien d’urgent</strong></div>') +
        '</div>' +
      '</div>' +
      order.map(function (st) {
        var rows = sec.checks.filter(function (c) { return c.status === st; });
        if (!rows.length) return '';
        var m = STATUS_META[st];
        return '<div class="card mb-3"><div class="card-header"><div class="card-title">' + m[1] + '</div>' + A.badge(m[0], String(rows.length)) + '</div>' +
          rows.map(function (c) {
            return '<div class="check-row">' +
              '<span class="check-ic ' + m[0] + '">' + I(m[2], 15) + '</span>' +
              '<div class="alert-body"><strong>' + esc(c.title) + '</strong><span>' + esc(c.detail) + '</span></div>' +
              (c.route ? '<button class="btn btn-ghost btn-sm" data-go="' + esc(c.route) + '">Ouvrir</button>' : '') +
            '</div>';
          }).join('') + '</div>';
      }).join('');

    A.wireGo(el);
    el.querySelector('#sc-refresh').addEventListener('click', function () { V.renderSecCenter(el); });
    el.querySelector('#sc-report').addEventListener('click', function () { AG.v2Download('security/report').catch(toastErr); });
  };

  // ==================== SURVEILLANCE DES CONNEXIONS ====================

  function barChart(rows, labelFn, step) {
    var w = 640, h = 150, padL = 26, padB = 22, padT = 8, padR = 6;
    var totals = rows.map(function (r) { return r.ok + r.fail; });
    var max = Math.max.apply(null, totals.concat([1]));
    var plotH = h - padB - padT;
    var bw = (w - padL - padR) / rows.length;
    var svg = '<svg viewBox="0 0 ' + w + ' ' + h + '" class="chart-svg" preserveAspectRatio="xMidYMid meet" role="img">';
    [0, 0.5, 1].forEach(function (f) {
      var y = padT + plotH - plotH * f;
      svg += '<line x1="' + padL + '" x2="' + (w - padR) + '" y1="' + y + '" y2="' + y + '" stroke="var(--border)" stroke-dasharray="3 4"/>' +
        '<text x="' + (padL - 5) + '" y="' + (y + 3.5) + '" text-anchor="end" fill="var(--text-muted)" font-size="10">' + Math.round(max * f) + '</text>';
    });
    rows.forEach(function (r, i) {
      var x = padL + i * bw + 2;
      var wid = Math.max(2, bw - 4);
      var okH = r.ok / max * plotH;
      var failH = r.fail / max * plotH;
      var y0 = padT + plotH;
      var tip = labelFn(r, i, true) + ' — ' + r.ok + ' réussie(s), ' + r.fail + ' échec(s)';
      if (okH) svg += '<rect x="' + x.toFixed(1) + '" y="' + (y0 - okH).toFixed(1) + '" width="' + wid.toFixed(1) + '" height="' + okH.toFixed(1) + '" rx="2" fill="var(--sage)"><title>' + esc(tip) + '</title></rect>';
      if (failH) svg += '<rect x="' + x.toFixed(1) + '" y="' + (y0 - okH - failH).toFixed(1) + '" width="' + wid.toFixed(1) + '" height="' + failH.toFixed(1) + '" rx="2" fill="var(--crimson)"><title>' + esc(tip) + '</title></rect>';
      if (!okH && !failH) svg += '<rect x="' + x.toFixed(1) + '" y="' + (y0 - 1.5) + '" width="' + wid.toFixed(1) + '" height="1.5" fill="var(--border-strong)"><title>' + esc(tip) + '</title></rect>';
      if (i % step === 0) svg += '<text x="' + (x + wid / 2).toFixed(1) + '" y="' + (h - 6) + '" text-anchor="middle" fill="var(--text-muted)" font-size="10">' + esc(labelFn(r, i, false)) + '</text>';
    });
    return svg + '</svg><div class="chart-legend"><span><span class="legend-swatch" style="background:var(--sage);"></span>Réussies</span><span><span class="legend-swatch" style="background:var(--crimson);"></span>Échecs</span></div>';
  }

  V.renderSecLogins = async function (el) {
    var title = 'Surveillance des connexions';
    var sub = 'Tentatives de connexion, sources suspectes et détection de force brute (5 échecs ou plus en 15 minutes).';
    var actions = '<button class="btn btn-secondary btn-sm" id="lg-refresh">' + I('refresh', 13) + ' Actualiser</button>';
    el.innerHTML = A.header(title, sub, actions) + A.spinner();
    var d;
    try { d = (await AG.v2('security/logins')).logins; } catch (err) {
      if (A.alive(el, 'sec-logins')) el.querySelector('.empty-state').outerHTML = A.errorState(err);
      return;
    }
    if (!A.alive(el, 'sec-logins')) return;
    var owner = AG.isOwner();

    var brute = d.bruteForce.length
      ? '<div class="callout callout-amber mb-3" style="flex-direction:column;align-items:stretch;gap:8px;"><strong style="display:flex;gap:8px;align-items:center;">' + I('alert', 16) + ' Force brute probable</strong>' +
        d.bruteForce.map(function (b) {
          return '<div style="display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap;"><span>' + (b.kind === 'ip' ? 'Adresse <code class="mono">' + esc(b.target) + '</code>' : 'Compte ciblé <strong>' + esc(b.target) + '</strong>') +
            ' — ' + b.attempts + ' échecs, dernier ' + esc(AG.fmtRelative(b.last)) + '</span>' +
            (b.kind === 'ip' && owner ? '<button class="btn btn-danger btn-sm" data-block="' + esc(b.target) + '">' + I('lock', 12) + ' Bloquer cette adresse</button>' : '') + '</div>';
        }).join('') + '</div>'
      : '';

    var ipRows = d.topFailedIps.map(function (x) {
      return '<tr><td class="mono">' + esc(x.key) + '</td><td class="td-right">' + x.count + '</td><td class="td-right">' + (owner ? '<button class="btn btn-secondary btn-sm" data-block="' + esc(x.key) + '">Bloquer</button>' : '') + '</td></tr>';
    }).join('') || '<tr><td colspan="3" class="td-muted">Aucun échec enregistré.</td></tr>';
    var userRows = d.topFailedUsernames.map(function (x) { return '<tr><td>' + esc(x.key) + '</td><td class="td-right">' + x.count + '</td></tr>'; }).join('') || '<tr><td colspan="2" class="td-muted">Aucun échec enregistré.</td></tr>';

    el.innerHTML = A.header(title, sub, actions) + brute +
      '<div class="grid-4 mb-4">' +
        A.kpi('Réussies (24 h)', d.last24h.ok, '7 j : ' + d.last7d.ok, 'check', 'sage') +
        A.kpi('Échecs (24 h)', d.last24h.fail, '7 j : ' + d.last7d.fail, 'alert', d.last24h.fail ? 'amber' : 'sage') +
        A.kpi('Bloquées (24 h)', d.last24h.blocked, 'Adresses sur liste noire', 'lock', d.last24h.blocked ? 'accent' : 'sage', 'sec-firewall') +
        A.kpi('Alertes force brute', d.bruteForce.length, d.bruteForce.length ? 'Action recommandée' : 'Rien à signaler', 'shield', d.bruteForce.length ? 'accent' : 'sage') +
      '</div>' +
      '<div class="grid-2 mb-4">' +
        '<div class="card"><div class="card-header"><div class="card-title">24 dernières heures</div></div>' +
          barChart(d.hourly, function (r) { var t = new Date(r.start); return t.getHours() + ' h'; }, 3) + '</div>' +
        '<div class="card"><div class="card-header"><div class="card-title">14 derniers jours</div></div>' +
          barChart(d.daily, function (r, i, full) { var t = new Date(r.day + 'T12:00:00'); return full ? t.toLocaleDateString('fr-FR') : t.getDate() + '/' + (t.getMonth() + 1); }, 2) + '</div>' +
      '</div>' +
      '<div class="grid-2 mb-4">' +
        '<div class="card"><div class="card-header"><div class="card-title">Adresses sources d’échecs</div></div><div class="table-wrap"><table><thead><tr><th>Adresse IP</th><th class="td-right">Échecs</th><th></th></tr></thead><tbody>' + ipRows + '</tbody></table></div></div>' +
        '<div class="card"><div class="card-header"><div class="card-title">Comptes les plus visés</div></div><div class="table-wrap"><table><thead><tr><th>Identifiant saisi</th><th class="td-right">Échecs</th></tr></thead><tbody>' + userRows + '</tbody></table></div></div>' +
      '</div>' +
      '<div class="card"><div class="card-header"><div class="card-title">Derniers événements de connexion</div><button class="btn btn-ghost btn-sm" data-go="sec-audit">Journal complet</button></div>' +
        '<div class="table-wrap"><table><thead><tr><th>Date</th><th>Événement</th><th>Identifiant</th><th>Adresse IP</th><th>Navigateur</th></tr></thead><tbody>' +
        (d.recent.map(function (l) {
          return '<tr><td style="white-space:nowrap;">' + esc(AG.fmtTime(l.createdAt)) + '</td><td>' + A.badge(A.actionTone(l.action), l.action) + '</td><td>' + esc(l.actor) + '</td><td class="mono">' + esc(l.ip || '—') + '</td><td class="td-muted" style="max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="' + esc(l.ua || '') + '">' + esc(l.ua || '—') + '</td></tr>';
        }).join('') || '<tr><td colspan="5" class="td-muted">Aucun événement.</td></tr>') + '</tbody></table></div></div>';

    A.wireGo(el);
    el.querySelector('#lg-refresh').addEventListener('click', function () { V.renderSecLogins(el); });
    el.querySelectorAll('[data-block]').forEach(function (b) {
      b.addEventListener('click', function () {
        var ip = b.getAttribute('data-block');
        A.confirmModal('Bloquer ' + esc(ip) + ' ?', 'Cette adresse ne pourra plus se connecter au portail. Vous pourrez la débloquer dans « Pare-feu IP ».', 'Bloquer', true, async function () {
          await AG.v2('security/blocklist', { method: 'POST', body: { ip: ip, reason: 'Échecs de connexion répétés' } });
          AG.toast('Adresse bloquée.', 'success');
          V.renderSecLogins(el);
        });
      });
    });
  };

  // ==================== COMPTES & SESSIONS ====================

  var FLAG_META = {
    privileged: ['amber', 'Privilégié'], disabled: ['crimson', 'Désactivé'],
    dormant: ['amber', 'Dormant (60 j+)'], never_logged_in: ['blue', 'Jamais connecté']
  };

  V.renderSecAccounts = async function (el) {
    var title = 'Comptes & sessions';
    var sub = 'État de chaque compte, désactivation et déconnexion générale.';
    el.innerHTML = A.header(title, sub) + A.spinner();
    var accounts;
    try { accounts = (await AG.v2('security/accounts')).accounts; } catch (err) {
      if (A.alive(el, 'sec-accounts')) el.querySelector('.empty-state').outerHTML = A.errorState(err);
      return;
    }
    if (!A.alive(el, 'sec-accounts')) return;
    var owner = AG.isOwner();
    var me = AG.state.user || {};

    var actions = '<button class="btn btn-secondary btn-sm" data-go="team">' + I('users', 13) + ' Gérer les rôles</button>' +
      (owner ? '<button class="btn btn-danger btn-sm" id="ac-revoke">' + I('logout', 13) + ' Déconnecter tout le monde</button>' : '');

    el.innerHTML = A.header(title, sub, actions) +
      '<div class="callout callout-accent mb-3">' + I('shield', 16) + '<span>« Déconnecter tout le monde » invalide immédiatement toutes les sessions ouvertes (vous restez connecté). À utiliser si vous soupçonnez qu’un accès a fuité.</span></div>' +
      '<div class="table-wrap"><table><thead><tr><th>Compte</th><th>Rôle</th><th>Dernière connexion</th><th>Créé le</th><th>Signaux</th><th></th></tr></thead><tbody>' +
      accounts.map(function (a) {
        var canToggle = owner && !a.isSuperAdmin && a.id !== me.id;
        return '<tr><td><strong>' + esc(a.displayName || a.username) + '</strong><div class="td-muted" style="font-size:11.5px;">@' + esc(a.username) + '</div></td>' +
          '<td>' + esc(a.role === 'owner' ? 'Fondateur' : ((AG.state.roleLabels || {})[a.role] || a.role)) + '</td>' +
          '<td>' + esc(a.lastLoginAt ? AG.fmtRelative(a.lastLoginAt) : 'jamais') + '</td>' +
          '<td>' + esc(AG.fmtDate(a.createdAt)) + '</td>' +
          '<td><div style="display:flex;gap:5px;flex-wrap:wrap;">' + (a.flags.map(function (f) { var m = FLAG_META[f] || ['', f]; return A.badge(m[0], m[1]); }).join('') || A.badge('sage', 'RAS')) + '</div></td>' +
          '<td class="td-right">' + (canToggle ? (a.active
            ? '<button class="btn btn-secondary btn-sm" data-off="' + esc(a.id) + '" data-name="' + esc(a.username) + '">Désactiver</button>'
            : '<button class="btn btn-primary btn-sm" data-on="' + esc(a.id) + '">Réactiver</button>') : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>';

    A.wireGo(el);
    var rev = el.querySelector('#ac-revoke');
    if (rev) rev.addEventListener('click', function () {
      A.confirmModal('Déconnecter tout le monde ?', 'Toutes les sessions ouvertes (y compris sur d’autres appareils) seront invalidées. Chacun devra se reconnecter.', 'Révoquer les sessions', true, async function () {
        await AG.v2('security/revoke-sessions', { method: 'POST', body: { keepMe: true } });
        AG.toast('Sessions révoquées.', 'success');
        V.renderSecAccounts(el);
      });
    });
    el.querySelectorAll('[data-off]').forEach(function (b) {
      b.addEventListener('click', function () {
        A.confirmModal('Désactiver « ' + esc(b.getAttribute('data-name')) + ' » ?', 'Ce compte ne pourra plus se connecter. Vous pourrez le réactiver à tout moment.', 'Désactiver', true, async function () {
          await AG.v2('security/accounts/disable', { method: 'POST', body: { id: b.getAttribute('data-off') } });
          AG.toast('Compte désactivé.', 'success');
          V.renderSecAccounts(el);
        });
      });
    });
    el.querySelectorAll('[data-on]').forEach(function (b) {
      b.addEventListener('click', async function () {
        try { await AG.v2('security/accounts/enable', { method: 'POST', body: { id: b.getAttribute('data-on') } }); AG.toast('Compte réactivé.', 'success'); V.renderSecAccounts(el); } catch (err) { toastErr(err); }
      });
    });
  };

  // ==================== PARE-FEU IP ====================

  V.renderSecFirewall = async function (el) {
    var title = 'Pare-feu IP';
    var sub = 'Liste de blocage des adresses refusées à la connexion.';
    el.innerHTML = A.header(title, sub) + A.spinner();
    var bl, who;
    try {
      var res = await Promise.all([AG.v2('security/blocklist'), AG.v2('admin/whoami')]);
      bl = res[0]; who = res[1];
    } catch (err) {
      if (A.alive(el, 'sec-firewall')) el.querySelector('.empty-state').outerHTML = A.errorState(err);
      return;
    }
    if (!A.alive(el, 'sec-firewall')) return;
    var owner = AG.isOwner();

    el.innerHTML = A.header(title, sub) +
      '<div class="grid-2 mb-4">' +
        '<div class="card"><div class="card-header"><div class="card-title">Votre connexion actuelle</div></div>' +
          '<div class="kv"><span>Adresse IP</span><strong class="mono">' + esc(who.ip) + '</strong></div>' +
          '<div class="kv"><span>HTTPS</span><strong>' + (who.https ? A.badge('sage', 'Oui') : A.badge('amber', 'Non')) + '</strong></div>' +
          '<div class="kv"><span>Compte</span><strong>' + esc(who.username) + ' (' + esc(who.role) + ')</strong></div>' +
          '<div class="kv"><span>Navigateur</span><strong style="font-size:12px;font-weight:500;word-break:break-all;">' + esc(who.userAgent || '—') + '</strong></div></div>' +
        '<div class="card"><div class="card-header"><div class="card-title">Bloquer une adresse</div></div>' +
          (owner ? '<form id="fw-form"><div class="field"><label class="field-label" for="fw-ip">Adresse IPv4 ou IPv6</label><input class="input mono" id="fw-ip" placeholder="203.0.113.5" autocomplete="off" /></div>' +
            '<div class="field"><label class="field-label" for="fw-reason">Motif (facultatif)</label><input class="input" id="fw-reason" maxlength="200" placeholder="Tentatives répétées" /></div>' +
            '<button class="btn btn-primary" type="submit">' + I('lock', 14) + ' Bloquer</button></form>'
            : '<div class="callout">' + I('lock', 16) + '<span>Seul le fondateur peut modifier la liste.</span></div>') + '</div>' +
      '</div>' +
      '<div class="card"><div class="card-header"><div class="card-title">Adresses bloquées</div>' + A.badge('', String(bl.blocked.length) + ' / 200') + '</div>' +
        (bl.blocked.length ? '<div class="table-wrap"><table><thead><tr><th>Adresse</th><th>Motif</th><th>Ajoutée</th><th>Par</th><th></th></tr></thead><tbody>' +
          bl.blocked.map(function (b) {
            return '<tr><td class="mono">' + esc(b.ip) + '</td><td>' + esc(b.reason || '—') + '</td><td>' + esc(AG.fmtRelative(b.createdAt)) + '</td><td>' + esc(b.by) + '</td>' +
              '<td class="td-right">' + (owner ? '<button class="btn btn-secondary btn-sm" data-unblock="' + esc(b.ip) + '">Débloquer</button>' : '') + '</td></tr>';
          }).join('') + '</tbody></table></div>'
          : '<div class="empty-state" style="padding:26px;"><div class="empty-icon">' + I('shield', 20) + '</div><strong>Aucune adresse bloquée</strong></div>') + '</div>' +
      '<div class="callout callout-amber mt-3">' + I('alert', 16) + '<span><strong>Portée :</strong> le blocage s’applique à la page de connexion du portail (c’est un filtre applicatif, pas un vrai pare-feu réseau). Si vous vous bloquez par erreur, ajoutez la variable <code class="mono">IP_BLOCKLIST_DISABLED=1</code> dans Vercel pour le désactiver temporairement.</span></div>';

    var form = el.querySelector('#fw-form');
    if (form) form.addEventListener('submit', async function (e) {
      e.preventDefault();
      try {
        await AG.v2('security/blocklist', { method: 'POST', body: { ip: el.querySelector('#fw-ip').value.trim(), reason: el.querySelector('#fw-reason').value.trim() } });
        AG.toast('Adresse bloquée.', 'success');
        V.renderSecFirewall(el);
      } catch (err) { toastErr(err); }
    });
    el.querySelectorAll('[data-unblock]').forEach(function (b) {
      b.addEventListener('click', async function () {
        try { await AG.v2('security/blocklist', { method: 'DELETE', params: { ip: b.getAttribute('data-unblock') } }); AG.toast('Adresse débloquée.', 'success'); V.renderSecFirewall(el); } catch (err) { toastErr(err); }
      });
    });
  };

  // ==================== CONFIGURATION ====================

  V.renderSecConfig = async function (el) {
    var title = 'Configuration & santé';
    var sub = 'Environnement d’exécution, stockage et variables définies (leurs valeurs ne sont jamais affichées).';
    el.innerHTML = A.header(title, sub) + A.spinner();
    var cfg, health;
    try {
      var res = await Promise.all([AG.v2('security/config'), AG.v2('system/health')]);
      cfg = res[0].config; health = res[1];
    } catch (err) {
      if (A.alive(el, 'sec-config')) el.querySelector('.empty-state').outerHTML = A.errorState(err);
      return;
    }
    if (!A.alive(el, 'sec-config')) return;
    var blob = health.blob || {};
    var counts = health.counts || {};
    var up = cfg.runtime.uptimeSec;

    el.innerHTML = A.header(title, sub, '<button class="btn btn-secondary btn-sm" id="cf-refresh">' + I('refresh', 13) + ' Actualiser</button>') +
      '<div class="grid-4 mb-4">' +
        A.kpi('Stockage', cfg.storage.mode, cfg.storage.mode === 'blob' ? 'Persistant (Vercel Blob)' : cfg.storage.mode === 'kv' ? 'Persistant (KV)' : 'Temporaire : données non garanties', 'box', cfg.storage.mode === 'tmp' ? 'amber' : 'sage') +
        A.kpi('Blob', blob.ok ? 'Opérationnel' : (cfg.storage.blobConfigured ? 'Erreur' : 'Non configuré'), esc(blob.error || ''), 'activity', blob.ok ? 'sage' : 'amber') +
        A.kpi('Runtime', cfg.runtime.node, esc(cfg.runtime.platform) + ' · ' + cfg.runtime.rssMb + ' Mo', 'code', 'blue') +
        A.kpi('Instance active', (up >= 3600 ? Math.floor(up / 3600) + ' h' : up >= 60 ? Math.floor(up / 60) + ' min' : up + ' s'), 'Depuis le dernier démarrage', 'refresh', 'blue') +
      '</div>' +
      '<div class="grid-2 mb-4">' +
        '<div class="card"><div class="card-header"><div class="card-title">Déploiement</div></div>' +
          [['Plateforme', cfg.deployment.vercel ? 'Vercel' : 'Local / autre'], ['Environnement', cfg.deployment.environment], ['Région', cfg.deployment.region], ['Branche', cfg.deployment.branch], ['Commit', cfg.deployment.commit ? String(cfg.deployment.commit).slice(0, 10) : '—'], ['URL', cfg.deployment.url]]
            .map(function (r) { return '<div class="kv"><span>' + r[0] + '</span><strong class="mono" style="font-size:12.5px;">' + esc(r[1]) + '</strong></div>'; }).join('') + '</div>' +
        '<div class="card"><div class="card-header"><div class="card-title">Variables d’environnement</div></div>' +
          cfg.variables.map(function (v) {
            return '<div class="kv"><span class="mono" style="font-size:12px;">' + esc(v.name) + '</span><strong>' + (v.set ? A.badge('sage', 'Définie') : A.badge(v.name === 'SESSION_SECRET' ? 'amber' : '', 'Absente')) + (v.note ? ' <span class="td-muted" style="font-size:11.5px;font-weight:400;">' + esc(v.note) + '</span>' : '') + '</strong></div>';
          }).join('') +
          (cfg.variables.some(function (v) { return v.name === 'SESSION_SECRET' && !v.set; })
            ? '<div class="callout callout-amber" style="margin-top:12px;">' + I('alert', 16) + '<span>Ajoutez <code class="mono">SESSION_SECRET</code> dans Vercel (Settings → Environment Variables) avec une valeur de 32 caractères ou plus. <a href="#sec-tools" data-go="sec-tools" class="link-inline">Générer une valeur</a></span></div>' : '') + '</div>' +
      '</div>' +
      '<div class="grid-2">' +
        '<div class="card"><div class="card-header"><div class="card-title">Volumes de données</div></div>' +
          Object.keys(counts).map(function (k) { return '<div class="kv"><span>' + esc(k) + '</span><strong>' + counts[k] + '</strong></div>'; }).join('') +
          '<div class="kv"><span>Comptes</span><strong>' + health.users + '</strong></div><div class="kv"><span>Entrées du journal d’audit</span><strong>' + health.auditEntries + '</strong></div></div>' +
        '<div class="card"><div class="card-header"><div class="card-title">Dépendances</div></div>' +
          (cfg.dependencies.map(function (d) { return '<div class="kv"><span class="mono" style="font-size:12px;">' + esc(d.name) + '</span><strong class="mono" style="font-size:12px;">' + esc(d.range) + '</strong></div>'; }).join('') || '<span class="card-subtitle">Aucune.</span>') + '</div>' +
      '</div>';
    A.wireGo(el);
    el.querySelector('#cf-refresh').addEventListener('click', function () { V.renderSecConfig(el); });
  };

  // ==================== JOURNAL D'AUDIT ====================

  var AUD = { q: '', action: '', actor: '', from: '', to: '', offset: 0, limit: 100, actions: null };

  V.renderSecAudit = async function (el) {
    var title = 'Journal d’audit';
    var sub = 'Toutes les actions sensibles : connexions, modifications, exports, blocages.';
    el.innerHTML = A.header(title, sub) + A.spinner();

    async function load() {
      var r = await AG.v2('security/audit', { params: { q: AUD.q, action: AUD.action, actor: AUD.actor, from: AUD.from, to: AUD.to, limit: AUD.limit, offset: AUD.offset } });
      AUD.actions = r.actions;
      return r;
    }
    var r;
    try { r = await load(); } catch (err) {
      if (A.alive(el, 'sec-audit')) el.querySelector('.empty-state').outerHTML = A.errorState(err);
      return;
    }
    if (!A.alive(el, 'sec-audit')) return;

    function filterParams() { return { q: AUD.q, action: AUD.action, actor: AUD.actor, from: AUD.from, to: AUD.to }; }

    function drawActionOptions() {
      var sel = el.querySelector('#au-action');
      if (!sel) return;
      sel.innerHTML = '<option value="">Toutes les actions</option>' +
        Object.keys(AUD.actions || {}).sort().map(function (a) { return '<option value="' + esc(a) + '"' + (AUD.action === a ? ' selected' : '') + '>' + esc(a) + ' (' + AUD.actions[a] + ')</option>'; }).join('');
    }

    function draw(res) {
      drawActionOptions();
      var from = res.total ? res.offset + 1 : 0;
      var to = Math.min(res.total, res.offset + res.logs.length);
      el.querySelector('#au-table').innerHTML =
        '<div class="table-wrap"><table><thead><tr><th>Date</th><th>Action</th><th>Acteur</th><th>Détails</th><th>Adresse IP</th></tr></thead><tbody>' +
        (res.logs.map(function (l) {
          return '<tr><td style="white-space:nowrap;">' + esc(AG.fmtTime(l.createdAt)) + '</td><td>' + A.badge(A.actionTone(l.action), l.action) + '</td><td>' + esc(l.actor) + '</td><td>' + esc(l.details) + '</td><td class="mono td-muted" title="' + esc(l.ua || '') + '">' + esc(l.ip || '—') + '</td></tr>';
        }).join('') || '<tr><td colspan="5" class="td-muted" style="text-align:center;padding:28px;">Aucune entrée pour ces filtres.</td></tr>') + '</tbody></table></div>' +
        '<div class="pager"><span class="card-subtitle">' + from + '–' + to + ' sur ' + res.total + '</span>' +
          '<span><button class="btn btn-secondary btn-sm" id="au-prev" ' + (res.offset <= 0 ? 'disabled' : '') + '>Précédent</button> <button class="btn btn-secondary btn-sm" id="au-next" ' + (to >= res.total ? 'disabled' : '') + '>Suivant</button></span></div>';
      var go = async function (delta) { AUD.offset = Math.max(0, AUD.offset + delta); try { draw(await load()); } catch (e) { toastErr(e); } };
      var prev = el.querySelector('#au-prev'); var next = el.querySelector('#au-next');
      if (prev) prev.addEventListener('click', function () { go(-AUD.limit); });
      if (next) next.addEventListener('click', function () { go(AUD.limit); });
    }

    el.innerHTML = A.header(title, sub,
      '<button class="btn btn-secondary btn-sm" id="au-fp">' + I('hash', 13) + ' Empreinte</button>' +
      '<button class="btn btn-secondary btn-sm" id="au-csv">' + I('download', 13) + ' Export CSV</button>') +
      '<div class="filter-bar">' +
        '<input class="input" id="au-q" style="max-width:200px;" placeholder="Rechercher…" value="' + esc(AUD.q) + '" />' +
        '<select class="select" id="au-action" style="width:auto;max-width:210px;"><option value="">Toutes les actions</option>' +
          Object.keys(AUD.actions || {}).sort().map(function (a) { return '<option value="' + esc(a) + '"' + (AUD.action === a ? ' selected' : '') + '>' + esc(a) + ' (' + AUD.actions[a] + ')</option>'; }).join('') + '</select>' +
        '<input class="input" id="au-actor" style="max-width:150px;" placeholder="Acteur" value="' + esc(AUD.actor) + '" />' +
        '<input class="input" type="date" id="au-from" style="width:auto;" value="' + esc(AUD.from) + '" aria-label="Du" />' +
        '<input class="input" type="date" id="au-to" style="width:auto;" value="' + esc(AUD.to) + '" aria-label="Au" />' +
        '<button class="btn btn-ghost btn-sm" id="au-reset">Réinitialiser</button>' +
      '</div>' +
      '<div id="au-table"></div>' +
      '<div class="card mt-4"><div class="card-header"><div class="card-title">Ajouter une note au journal</div></div>' +
        '<form id="au-note-form" style="display:flex;gap:8px;flex-wrap:wrap;"><input class="input" id="au-note" maxlength="400" placeholder="Ex. : Revue mensuelle des accès effectuée" style="flex:1;min-width:240px;" /><button class="btn btn-primary" type="submit">' + I('plus', 14) + ' Ajouter</button></form></div>';
    draw(r);

    var timer = null;
    var reload = function () { AUD.offset = 0; clearTimeout(timer); timer = setTimeout(async function () { try { draw(await load()); } catch (e) { toastErr(e); } }, 250); };
    [['au-q', 'q'], ['au-actor', 'actor']].forEach(function (p) { el.querySelector('#' + p[0]).addEventListener('input', function (e) { AUD[p[1]] = e.target.value.trim(); reload(); }); });
    [['au-action', 'action'], ['au-from', 'from'], ['au-to', 'to']].forEach(function (p) { el.querySelector('#' + p[0]).addEventListener('change', function (e) { AUD[p[1]] = e.target.value; reload(); }); });
    el.querySelector('#au-reset').addEventListener('click', function () { AUD.q = AUD.action = AUD.actor = AUD.from = AUD.to = ''; AUD.offset = 0; V.renderSecAudit(el); });
    el.querySelector('#au-csv').addEventListener('click', function () { AG.v2Download('security/audit/export', filterParams()).catch(toastErr); });
    el.querySelector('#au-fp').addEventListener('click', async function () {
      try {
        var f = (await AG.v2('security/audit/fingerprint')).fingerprint;
        AG.openModal({
          title: 'Empreinte du journal d’audit',
          bodyHtml: '<p class="card-subtitle" style="margin-bottom:12px;">Empreinte SHA-256 du journal à cet instant (' + f.entries + ' entrées, du ' + esc(AG.fmtDate(f.oldest)) + ' au ' + esc(AG.fmtDate(f.newest)) + ').</p>' +
            '<pre class="json-viewer" style="word-break:break-all;white-space:pre-wrap;">' + esc(f.sha256) + '</pre>' +
            '<div class="callout callout-accent" style="margin-top:12px;">' + I('shield', 16) + '<span>L’empreinte change à chaque nouvelle entrée. Notez-la hors du portail avec la date : elle permet de prouver plus tard qu’un export correspond bien au journal tel qu’il était à ce moment.</span></div>',
          footerHtml: '<button class="btn btn-secondary" data-close-modal>Fermer</button><button class="btn btn-primary" id="fp-copy">' + I('copy', 14) + ' Copier</button>',
          onMount: function (m) { m.querySelector('#fp-copy').addEventListener('click', function () { AG.copyText(f.sha256); }); }
        });
      } catch (err) { toastErr(err); }
    });
    el.querySelector('#au-note-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var inp = el.querySelector('#au-note');
      if (!inp.value.trim()) return;
      try {
        await AG.v2('security/audit/note', { method: 'POST', body: { text: inp.value.trim() } });
        inp.value = '';
        AUD.offset = 0;
        AG.toast('Note ajoutée au journal.', 'success');
        draw(await load());
      } catch (err) { toastErr(err); }
    });
  };

  // ==================== BOÎTE À OUTILS ====================

  var enc = new TextEncoder();
  var dec = new TextDecoder();

  function toHex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return b.toString(16).padStart(2, '0'); }).join(''); }
  function toB64(buf) { var s = ''; new Uint8Array(buf).forEach(function (b) { s += String.fromCharCode(b); }); return btoa(s); }
  function toB64Url(buf) { return toB64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function fromB64(str) {
    var s = String(str).replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
    while (s.length % 4) s += '=';
    var bin = atob(s);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function randBytes(n) { var b = new Uint8Array(n); crypto.getRandomValues(b); return b; }
  function randInt(max) {
    var lim = Math.floor(0x100000000 / max) * max;
    var buf = new Uint32Array(1);
    do { crypto.getRandomValues(buf); } while (buf[0] >= lim);
    return buf[0] % max;
  }
  function digest(algo, data) { return crypto.subtle.digest(algo, typeof data === 'string' ? enc.encode(data) : data); }
  async function hmac(algo, keyStr, data) {
    var key = await crypto.subtle.importKey('raw', typeof keyStr === 'string' ? enc.encode(keyStr) : keyStr, { name: 'HMAC', hash: algo }, false, ['sign']);
    return crypto.subtle.sign('HMAC', key, typeof data === 'string' ? enc.encode(data) : data);
  }

  var TOOLS = { tab: 'password', timer: null };
  var TOOL_TABS = [
    ['password', 'Mots de passe', 'lock'], ['hash', 'Hash & HMAC', 'hash'], ['encode', 'Encodeurs & JWT', 'code'],
    ['generate', 'Générateurs', 'sparkles'], ['totp', 'TOTP (2FA)', 'shield'], ['headers', 'En-têtes HTTP', 'globe'],
    ['secrets', 'Scanner de secrets', 'eye'], ['link', 'Inspecteur de lien', 'external']
  ];

  V.renderSecTools = function (el) {
    el.innerHTML = A.header('Boîte à outils cybersécurité', 'Outils défensifs exécutés dans votre navigateur : rien n’est envoyé à un serveur, sauf mention contraire.') +
      '<div class="pill-tabs mb-4" id="tool-tabs">' + TOOL_TABS.map(function (t) {
        return '<button class="pill-tab' + (TOOLS.tab === t[0] ? ' active' : '') + '" data-tool="' + t[0] + '">' + I(t[2], 13) + ' ' + esc(t[1]) + '</button>';
      }).join('') + '</div><div id="tool-body"></div>';
    var body = el.querySelector('#tool-body');
    function show(tab) {
      TOOLS.tab = tab;
      if (TOOLS.timer) { clearInterval(TOOLS.timer); TOOLS.timer = null; }
      el.querySelectorAll('[data-tool]').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-tool') === tab); });
      var fn = TOOL_VIEWS[tab] || TOOL_VIEWS.password;
      body.innerHTML = '';
      fn(body);
    }
    el.querySelectorAll('[data-tool]').forEach(function (b) { b.addEventListener('click', function () { show(b.getAttribute('data-tool')); }); });
    show(TOOLS.tab);
  };

  function card(title, inner, sub) {
    return '<div class="card mb-3"><div class="card-header"><div><div class="card-title">' + esc(title) + '</div>' + (sub ? '<div class="card-subtitle">' + sub + '</div>' : '') + '</div></div>' + inner + '</div>';
  }
  function copyBtn(id) { return '<button class="btn btn-secondary btn-sm" data-copy="' + id + '">' + I('copy', 13) + ' Copier</button>'; }
  function wireCopy(root) {
    root.querySelectorAll('[data-copy]').forEach(function (b) {
      b.addEventListener('click', function () {
        var n = root.querySelector('#' + b.getAttribute('data-copy'));
        if (n) AG.copyText('value' in n ? n.value : n.textContent);
      });
    });
  }

  var TOOL_VIEWS = {};

  // ----- Mots de passe : générateur, testeur, fuite
  var COMMON_PW = ['password', 'motdepasse', '123456', '12345678', '123456789', 'qwerty', 'azerty', 'azerty123', 'qwerty123', 'admin', 'admin123', 'letmein', 'welcome', 'iloveyou', 'monkey', 'dragon', 'football', 'roblox', 'roblox123', 'minecraft', 'abc123', 'password1', 'soleil', 'doudou', '000000', '111111', 'astro', 'astroclasse', 'astrogames'];

  function estimatePassword(pw) {
    var pool = 0;
    if (/[a-z]/.test(pw)) pool += 26;
    if (/[A-Z]/.test(pw)) pool += 26;
    if (/\d/.test(pw)) pool += 10;
    if (/[^A-Za-z0-9]/.test(pw)) pool += 32;
    var bits = pw.length * Math.log2(Math.max(pool, 1));
    var notes = [];
    var lower = pw.toLowerCase();
    var stripped = lower.replace(/[^a-z0-9]/g, '').replace(/[0-9]+$/, '');
    if (COMMON_PW.indexOf(lower) !== -1 || COMMON_PW.indexOf(stripped) !== -1) { bits = Math.min(bits, 12); notes.push('Mot de passe très courant : il figure dans tous les dictionnaires d’attaque.'); }
    else if (COMMON_PW.some(function (c) { return c.length >= 5 && lower.indexOf(c) !== -1; })) { bits *= 0.6; notes.push('Contient un mot courant ou lié au studio.'); }
    if (/(.)\1{2,}/.test(pw)) { bits *= 0.8; notes.push('Caractères répétés (aaa, 111…).'); }
    if (/(0123|1234|2345|3456|4567|5678|6789|abcd|bcde|cdef|qwer|wert|azer|zert)/i.test(pw)) { bits *= 0.75; notes.push('Suite de caractères prévisible (1234, abcd, azerty…).'); }
    if (/^\d+$/.test(pw)) notes.push('Uniquement des chiffres.');
    if (/^(19|20)\d{2}$/.test(pw) || /(19|20)\d{2}$/.test(pw)) { bits -= 4; notes.push('Se termine par une année : très fréquent.'); }
    if (pw.length < 12) notes.push('Visez 14 caractères ou plus.');
    bits = Math.max(0, bits);
    var guessesPerSec = 1e10; // attaque hors ligne rapide sur un hash faible
    var seconds = Math.pow(2, bits) / 2 / guessesPerSec;
    return { bits: bits, seconds: seconds, notes: notes };
  }

  function humanTime(s) {
    if (s < 1) return 'instantané';
    if (s < 60) return Math.round(s) + ' secondes';
    if (s < 3600) return Math.round(s / 60) + ' minutes';
    if (s < 86400) return Math.round(s / 3600) + ' heures';
    if (s < 86400 * 365) return Math.round(s / 86400) + ' jours';
    var y = s / (86400 * 365);
    if (y < 1000) return Math.round(y) + ' ans';
    if (y < 1e6) return Math.round(y / 1000) + ' milliers d’années';
    if (y < 1e9) return Math.round(y / 1e6) + ' millions d’années';
    return 'plus que l’âge de l’univers';
  }

  TOOL_VIEWS.password = function (body) {
    body.innerHTML =
      card('Générateur de mot de passe',
        '<div class="field"><div class="input-group"><input class="input mono" id="pg-out" readonly /><button class="input-suffix-btn" id="pg-regen" title="Régénérer" type="button">' + I('refresh', 15) + '</button></div></div>' +
        '<div class="field"><label class="field-label" for="pg-len">Longueur : <strong id="pg-len-v">20</strong></label><input type="range" id="pg-len" min="8" max="64" value="20" /></div>' +
        '<div style="display:flex;gap:16px;flex-wrap:wrap;margin-bottom:12px;">' +
          ['lower:Minuscules', 'upper:Majuscules', 'digits:Chiffres', 'symbols:Symboles'].map(function (s) { var p = s.split(':'); return '<label class="checkbox-row"><input type="checkbox" data-set="' + p[0] + '" checked /> ' + p[1] + '</label>'; }).join('') + '</div>' +
        '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">' + copyBtn('pg-out') + '<span class="card-subtitle" id="pg-bits"></span></div>',
        'Tirage cryptographique (crypto.getRandomValues), sans biais.') +
      card('Testeur de robustesse',
        '<div class="field"><div class="input-group"><input class="input mono" id="pt-in" type="password" placeholder="Saisissez un mot de passe à évaluer" autocomplete="off" /><button class="input-suffix-btn" id="pt-eye" type="button" title="Afficher">' + I('eye', 15) + '</button></div></div>' +
        '<div id="pt-out"></div>',
        'Estimation locale. Ne testez pas un mot de passe réel que vous utilisez ailleurs si vous partagez votre écran.') +
      card('Vérifier une fuite de données (Have I Been Pwned)',
        '<div class="field"><input class="input mono" id="hb-in" type="password" placeholder="Mot de passe à vérifier" autocomplete="off" /></div>' +
        '<button class="btn btn-primary btn-sm" id="hb-go">' + I('search', 13) + ' Vérifier</button><div id="hb-out" style="margin-top:12px;"></div>',
        'Méthode k-anonymat : seuls les 5 premiers caractères de l’empreinte SHA-1 sont envoyés à api.pwnedpasswords.com, jamais le mot de passe.');

    var sets = { lower: 'abcdefghijklmnopqrstuvwxyz', upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', digits: '0123456789', symbols: '!@#$%^&*()-_=+[]{};:,.?' };
    function gen() {
      var len = Number(body.querySelector('#pg-len').value);
      var active = Array.prototype.filter.call(body.querySelectorAll('[data-set]'), function (c) { return c.checked; }).map(function (c) { return c.getAttribute('data-set'); });
      if (!active.length) { body.querySelector('#pg-out').value = ''; body.querySelector('#pg-bits').textContent = 'Cochez au moins un jeu de caractères.'; return; }
      var all = active.map(function (k) { return sets[k]; }).join('');
      var chars = active.map(function (k) { return sets[k][randInt(sets[k].length)]; });
      while (chars.length < len) chars.push(all[randInt(all.length)]);
      for (var i = chars.length - 1; i > 0; i--) { var j = randInt(i + 1); var t = chars[i]; chars[i] = chars[j]; chars[j] = t; }
      body.querySelector('#pg-out').value = chars.join('');
      body.querySelector('#pg-bits').textContent = '≈ ' + Math.round(len * Math.log2(all.length)) + ' bits d’entropie';
    }
    body.querySelector('#pg-len').addEventListener('input', function (e) { body.querySelector('#pg-len-v').textContent = e.target.value; gen(); });
    body.querySelectorAll('[data-set]').forEach(function (c) { c.addEventListener('change', gen); });
    body.querySelector('#pg-regen').addEventListener('click', gen);
    wireCopy(body);
    gen();

    var pin = body.querySelector('#pt-in');
    body.querySelector('#pt-eye').addEventListener('click', function () { pin.type = pin.type === 'password' ? 'text' : 'password'; });
    pin.addEventListener('input', function () {
      var out = body.querySelector('#pt-out');
      if (!pin.value) { out.innerHTML = ''; return; }
      var e = estimatePassword(pin.value);
      var level = e.bits < 40 ? ['crimson', 'Très faible', 15] : e.bits < 60 ? ['amber', 'Faible', 38] : e.bits < 80 ? ['blue', 'Correct', 62] : e.bits < 110 ? ['sage', 'Fort', 84] : ['sage', 'Très fort', 100];
      out.innerHTML = '<div style="display:flex;gap:10px;align-items:center;margin-bottom:8px;">' + A.badge(level[0], level[1]) + '<span class="card-subtitle">≈ ' + Math.round(e.bits) + ' bits · cassé en ' + esc(humanTime(e.seconds)) + ' (10 milliards d’essais/s)</span></div>' +
        '<div class="mini-bar ' + level[0] + '"><div style="width:' + level[2] + '%;"></div></div>' +
        (e.notes.length ? '<ul class="tips">' + e.notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>' : '');
    });

    body.querySelector('#hb-go').addEventListener('click', async function () {
      var out = body.querySelector('#hb-out');
      var pw = body.querySelector('#hb-in').value;
      if (!pw) { AG.toast('Saisissez un mot de passe.', 'error'); return; }
      out.innerHTML = '<span class="card-subtitle">Vérification…</span>';
      try {
        var h = toHex(await digest('SHA-1', pw)).toUpperCase();
        var res = await fetch('https://api.pwnedpasswords.com/range/' + h.slice(0, 5), { headers: { 'Add-Padding': 'true' } });
        if (!res.ok) throw new Error('Service indisponible (HTTP ' + res.status + ').');
        var found = 0;
        (await res.text()).split('\n').forEach(function (line) {
          var p = line.trim().split(':');
          if (p[0] === h.slice(5)) found = Number(p[1]) || 0;
        });
        out.innerHTML = found
          ? '<div class="callout callout-amber">' + I('alert', 16) + '<span>Ce mot de passe apparaît <strong>' + AG.fmtNum(found) + ' fois</strong> dans des fuites de données connues. Ne l’utilisez plus nulle part.</span></div>'
          : '<div class="callout callout-sage">' + I('check', 16) + '<span>Absent des fuites connues. Cela ne le rend pas fort pour autant : utilisez aussi le testeur.</span></div>';
      } catch (err) {
        out.innerHTML = '<div class="callout callout-amber">' + I('alert', 16) + '<span>Impossible de joindre le service : ' + esc(err.message) + '</span></div>';
      }
    });
  };

  // ----- Hash & HMAC
  TOOL_VIEWS.hash = function (body) {
    body.innerHTML = card('Calculateur d’empreintes',
      '<div class="form-row"><div class="field"><label class="field-label" for="h-algo">Algorithme</label><select class="select" id="h-algo"><option>SHA-256</option><option>SHA-512</option><option>SHA-384</option><option>SHA-1</option></select></div>' +
      '<div class="field"><label class="field-label" for="h-key">Clé HMAC (facultatif)</label><input class="input mono" id="h-key" placeholder="vide = hash simple" autocomplete="off" /></div></div>' +
      '<div class="field"><label class="field-label" for="h-in">Texte</label><textarea class="textarea mono" id="h-in" rows="4" placeholder="Texte à hacher"></textarea></div>' +
      '<div class="field"><label class="field-label">Hexadécimal</label><div class="input-group"><input class="input mono" id="h-hex" readonly /></div></div>' +
      '<div class="field"><label class="field-label">Base64</label><input class="input mono" id="h-b64" readonly /></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;">' + copyBtn('h-hex') + copyBtn('h-b64') + '</div>' +
      '<div class="field" style="margin-top:14px;"><label class="field-label" for="h-cmp">Comparer avec une empreinte attendue</label><input class="input mono" id="h-cmp" placeholder="Collez l’empreinte hexadécimale à vérifier" /><div id="h-cmp-out" class="field-hint"></div></div>',
      'SHA-1 est cassé pour la sécurité : ne l’utilisez que pour comparer d’anciennes empreintes.');
    wireCopy(body);
    async function run() {
      var algo = body.querySelector('#h-algo').value;
      var text = body.querySelector('#h-in').value;
      var key = body.querySelector('#h-key').value;
      try {
        var buf = key ? await hmac(algo, key, text) : await digest(algo, text);
        body.querySelector('#h-hex').value = toHex(buf);
        body.querySelector('#h-b64').value = toB64(buf);
        var want = body.querySelector('#h-cmp').value.trim().toLowerCase().replace(/\s+/g, '');
        var out = body.querySelector('#h-cmp-out');
        out.innerHTML = want ? (want === toHex(buf) ? '<span style="color:var(--sage);">✓ Les empreintes correspondent.</span>' : '<span style="color:var(--crimson);">✗ Les empreintes sont différentes.</span>') : '';
      } catch (err) { toastErr(err); }
    }
    ['#h-algo', '#h-key', '#h-in', '#h-cmp'].forEach(function (s) { body.querySelector(s).addEventListener('input', run); });
    run();
  };

  // ----- Encodeurs & JWT
  TOOL_VIEWS.encode = function (body) {
    body.innerHTML = card('Encodeurs / décodeurs',
      '<div class="field"><label class="field-label" for="e-in">Entrée</label><textarea class="textarea mono" id="e-in" rows="4"></textarea></div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">' +
        [['b64e', 'Base64 →'], ['b64d', '← Base64'], ['b64ue', 'Base64URL →'], ['b64ud', '← Base64URL'], ['urle', 'URL →'], ['urld', '← URL'], ['hexe', 'Hex →'], ['hexd', '← Hex'], ['htmle', 'Échapper HTML']]
          .map(function (b) { return '<button class="btn btn-secondary btn-sm" data-enc="' + b[0] + '">' + b[1] + '</button>'; }).join('') + '</div>' +
      '<div class="field"><label class="field-label" for="e-out">Résultat</label><textarea class="textarea mono" id="e-out" rows="4" readonly></textarea></div>' + copyBtn('e-out')) +
      card('Décodeur JWT',
        '<div class="field"><textarea class="textarea mono" id="j-in" rows="3" placeholder="eyJhbGciOi…"></textarea></div><div id="j-out"></div>',
        'Le décodage ne vérifie PAS la signature : ne vous fiez jamais au contenu d’un jeton non vérifié.');
    wireCopy(body);
    var ops = {
      b64e: function (s) { return toB64(enc.encode(s)); },
      b64d: function (s) { return dec.decode(fromB64(s)); },
      b64ue: function (s) { return toB64Url(enc.encode(s)); },
      b64ud: function (s) { return dec.decode(fromB64(s)); },
      urle: function (s) { return encodeURIComponent(s); },
      urld: function (s) { return decodeURIComponent(s); },
      hexe: function (s) { return toHex(enc.encode(s)); },
      hexd: function (s) { var c = s.replace(/\s+/g, ''); if (!/^([0-9a-f]{2})+$/i.test(c)) throw new Error('Hexadécimal invalide.'); var b = new Uint8Array(c.length / 2); for (var i = 0; i < b.length; i++) b[i] = parseInt(c.substr(i * 2, 2), 16); return dec.decode(b); },
      htmle: function (s) { return esc(s); }
    };
    body.querySelectorAll('[data-enc]').forEach(function (b) {
      b.addEventListener('click', function () {
        try { body.querySelector('#e-out').value = ops[b.getAttribute('data-enc')](body.querySelector('#e-in').value); } catch (err) { AG.toast('Conversion impossible : ' + err.message, 'error'); }
      });
    });
    body.querySelector('#j-in').addEventListener('input', function (e) {
      var out = body.querySelector('#j-out');
      var tok = e.target.value.trim();
      if (!tok) { out.innerHTML = ''; return; }
      try {
        var parts = tok.split('.');
        if (parts.length < 2) throw new Error('Un JWT comporte trois segments séparés par des points.');
        var head = JSON.parse(dec.decode(fromB64(parts[0])));
        var pay = JSON.parse(dec.decode(fromB64(parts[1])));
        var notes = [];
        var now = Math.floor(Date.now() / 1000);
        ['iat', 'nbf', 'exp'].forEach(function (k) { if (typeof pay[k] === 'number') notes.push(k + ' : ' + new Date(pay[k] * 1000).toLocaleString('fr-FR')); });
        var expired = typeof pay.exp === 'number' && pay.exp < now;
        var warn = String(head.alg).toLowerCase() === 'none' ? '<div class="callout callout-amber" style="margin-bottom:10px;">' + I('alert', 16) + '<span>Algorithme « none » : ce jeton n’est pas signé, il peut être forgé par n’importe qui.</span></div>' : '';
        out.innerHTML = warn + '<div style="display:flex;gap:8px;margin-bottom:8px;">' + (typeof pay.exp === 'number' ? A.badge(expired ? 'crimson' : 'sage', expired ? 'Expiré' : 'Non expiré') : A.badge('amber', 'Sans expiration')) + A.badge('', 'alg : ' + head.alg) + '</div>' +
          '<div class="grid-2"><div><div class="field-label">En-tête</div><pre class="json-viewer">' + esc(JSON.stringify(head, null, 2)) + '</pre></div><div><div class="field-label">Contenu</div><pre class="json-viewer">' + esc(JSON.stringify(pay, null, 2)) + '</pre></div></div>' +
          (notes.length ? '<p class="card-subtitle" style="margin-top:8px;">' + notes.map(esc).join(' · ') + '</p>' : '');
      } catch (err) { out.innerHTML = '<div class="callout callout-amber">' + I('alert', 16) + '<span>Jeton illisible : ' + esc(err.message) + '</span></div>'; }
    });
  };

  // ----- Générateurs
  TOOL_VIEWS.generate = function (body) {
    function row(id, label, hint) {
      return '<div class="field"><label class="field-label" for="' + id + '">' + label + '</label><div class="input-group"><input class="input mono" id="' + id + '" readonly /><button class="input-suffix-btn" data-regen="' + id + '" type="button" title="Régénérer">' + I('refresh', 15) + '</button></div>' + (hint ? '<span class="field-hint">' + hint + '</span>' : '') + '<div>' + copyBtn(id) + '</div></div>';
    }
    body.innerHTML =
      card('Secret de session du portail',
        row('g-sess', 'SESSION_SECRET (48 octets, Base64URL)', 'À coller dans Vercel → Settings → Environment Variables → <code class="mono">SESSION_SECRET</code>, puis redéployer. Les sessions en cours seront invalidées une fois.'),
        'Remplace le secret dérivé automatiquement par un secret que vous contrôlez.') +
      card('Identifiants aléatoires',
        row('g-uuid', 'UUID v4') + row('g-hex', 'Jeton hexadécimal (32 octets)') + row('g-b64', 'Jeton Base64URL (32 octets)') + row('g-pin', 'Code PIN à 6 chiffres') + row('g-pass', 'Phrase de passe (5 mots)', 'Facile à retenir : séparée par des tirets.'));
    wireCopy(body);
    var WORDS = ['astre', 'cometre', 'nebula', 'orbite', 'fusee', 'lune', 'saturne', 'cosmos', 'galaxie', 'pulsar', 'meteore', 'aurore', 'zenith', 'vortex', 'quartz', 'cobalt', 'ambre', 'ivoire', 'ebene', 'jade', 'corail', 'indigo', 'safran', 'tilleul', 'lagune', 'falaise', 'sentier', 'cascade', 'banquise', 'savane', 'foret', 'rivage', 'horizon', 'phare', 'boussole', 'sextant', 'voilier', 'archipel', 'volcan', 'geyser', 'mistral', 'zephyr', 'tempete', 'brume', 'givre', 'rosee', 'lucioles', 'colibri', 'faucon', 'lynx', 'panda', 'koala', 'dauphin', 'tortue', 'castor', 'renard', 'hibou', 'cigogne', 'pelican', 'bison', 'yack', 'lama', 'zebre', 'tigre', 'orchidee', 'jasmin', 'bambou', 'fougere', 'lierre', 'sapin', 'cedre', 'olivier', 'figuier', 'cerise', 'mangue', 'citron', 'pomelo', 'noisette', 'amande', 'cannelle', 'vanille', 'gingembre', 'moutarde', 'tamarin', 'bijou', 'tambour', 'violon', 'guitare', 'clavier', 'piano', 'harpe', 'cymbale', 'flute', 'opera', 'poeme', 'roman', 'fable', 'legende', 'mythe', 'oracle', 'talisman', 'blason', 'donjon', 'citadelle', 'pont', 'tour', 'phalange', 'bouclier', 'epee', 'arc', 'lance', 'armure', 'casque', 'banniere', 'tresor', 'coffre', 'cle', 'serrure', 'enigme', 'puzzle', 'labyrinthe', 'mirage', 'echo', 'reflet', 'ombre', 'lueur', 'braise', 'etincelle', 'foudre', 'tonnerre', 'averse', 'bruine', 'blizzard', 'avalanche', 'glacier', 'toundra', 'steppe', 'oasis', 'dune', 'canyon', 'plateau', 'delta', 'estuaire', 'fjord', 'atoll', 'recif', 'corail2', 'perle', 'nacre', 'opale', 'topaze', 'rubis', 'saphir', 'emeraude', 'onyx', 'granit', 'basalte', 'marbre', 'argile', 'cuivre', 'bronze', 'titane', 'platine', 'mercure'].filter(function (w) { return !/\d/.test(w); });
    var gens = {
      'g-sess': function () { return toB64Url(randBytes(48)); },
      'g-uuid': function () { return crypto.randomUUID ? crypto.randomUUID() : (function () { var b = randBytes(16); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128; var h = toHex(b); return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20); })(); },
      'g-hex': function () { return toHex(randBytes(32)); },
      'g-b64': function () { return toB64Url(randBytes(32)); },
      'g-pin': function () { var s = ''; for (var i = 0; i < 6; i++) s += randInt(10); return s; },
      'g-pass': function () { var w = []; for (var i = 0; i < 5; i++) w.push(WORDS[randInt(WORDS.length)]); return w.join('-'); }
    };
    function fill(id) { body.querySelector('#' + id).value = gens[id](); }
    Object.keys(gens).forEach(fill);
    body.querySelectorAll('[data-regen]').forEach(function (b) { b.addEventListener('click', function () { fill(b.getAttribute('data-regen')); }); });
  };

  // ----- TOTP
  var B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  function b32Encode(bytes) {
    var bits = '', out = '';
    bytes.forEach(function (b) { bits += b.toString(2).padStart(8, '0'); });
    for (var i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.substr(i, 5).padEnd(5, '0'), 2)];
    return out;
  }
  function b32Decode(str) {
    var clean = String(str).toUpperCase().replace(/[\s=-]/g, '');
    var bits = '';
    for (var i = 0; i < clean.length; i++) {
      var v = B32.indexOf(clean[i]);
      if (v === -1) throw new Error('Caractère Base32 invalide : « ' + clean[i] + ' ».');
      bits += v.toString(2).padStart(5, '0');
    }
    var out = new Uint8Array(Math.floor(bits.length / 8));
    for (var j = 0; j < out.length; j++) out[j] = parseInt(bits.substr(j * 8, 8), 2);
    return out;
  }
  async function totp(secretBytes, counter) {
    var msg = new Uint8Array(8);
    var c = counter;
    for (var i = 7; i >= 0; i--) { msg[i] = c & 255; c = Math.floor(c / 256); }
    var key = await crypto.subtle.importKey('raw', secretBytes, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
    var h = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg));
    var off = h[19] & 15;
    var code = ((h[off] & 127) << 24 | h[off + 1] << 16 | h[off + 2] << 8 | h[off + 3]) % 1000000;
    return String(code).padStart(6, '0');
  }

  TOOL_VIEWS.totp = function (body) {
    body.innerHTML =
      card('Générer un secret TOTP',
        '<div class="field"><label class="field-label" for="t-secret">Secret (Base32)</label><div class="input-group"><input class="input mono" id="t-secret" /><button class="input-suffix-btn" id="t-new" type="button" title="Nouveau secret">' + I('refresh', 15) + '</button></div></div>' +
        '<div class="field"><label class="field-label" for="t-uri">URI otpauth:// (à transformer en QR code ou à saisir dans l’appli)</label><input class="input mono" id="t-uri" readonly /></div>' + copyBtn('t-secret') + ' ' + copyBtn('t-uri'),
        'Pour tester une application d’authentification ou préparer un secret de démonstration.') +
      card('Code à usage unique courant',
        '<div style="display:flex;align-items:center;gap:18px;flex-wrap:wrap;"><div id="totp-code" class="totp-code">——————</div><div style="flex:1;min-width:160px;"><div class="mini-bar"><div id="totp-bar" style="width:0;"></div></div><div class="card-subtitle" id="totp-left" style="margin-top:6px;"></div></div></div><div id="t-err" class="field-hint" style="color:var(--crimson);margin-top:8px;"></div>') +
      '<div class="callout callout-amber">' + I('alert', 16) + '<span>Ne saisissez pas ici le secret d’un compte réel (GitHub, Vercel, Roblox…) : gardez-le dans une application d’authentification dédiée. Le portail lui-même n’utilise pas encore de double authentification à la connexion.</span></div>';
    wireCopy(body);
    var secretInput = body.querySelector('#t-secret');
    function newSecret() { secretInput.value = b32Encode(randBytes(20)); updateUri(); tick(); }
    function updateUri() { body.querySelector('#t-uri').value = 'otpauth://totp/AstroGames:admin?secret=' + secretInput.value.replace(/\s+/g, '') + '&issuer=AstroGames&algorithm=SHA1&digits=6&period=30'; }
    async function tick() {
      var codeEl = document.getElementById('totp-code');
      if (!codeEl) { if (TOOLS.timer) { clearInterval(TOOLS.timer); TOOLS.timer = null; } return; }
      var secs = Math.floor(Date.now() / 1000);
      var left = 30 - (secs % 30);
      document.getElementById('totp-bar').style.width = (left / 30 * 100) + '%';
      document.getElementById('totp-left').textContent = 'Renouvellement dans ' + left + ' s';
      try {
        var code = await totp(b32Decode(secretInput.value), Math.floor(secs / 30));
        codeEl.textContent = code.slice(0, 3) + ' ' + code.slice(3);
        document.getElementById('t-err').textContent = '';
      } catch (err) { codeEl.textContent = '——————'; document.getElementById('t-err').textContent = secretInput.value ? err.message : ''; }
    }
    secretInput.addEventListener('input', function () { updateUri(); tick(); });
    body.querySelector('#t-new').addEventListener('click', newSecret);
    newSecret();
    TOOLS.timer = setInterval(tick, 1000);
  };

  // ----- En-têtes HTTP
  var HEADER_CHECKS = [
    ['strict-transport-security', 'HSTS (HTTPS obligatoire)', 'crit', 'Force le navigateur à n’utiliser que HTTPS.'],
    ['content-security-policy', 'Content-Security-Policy', 'warn', 'Limite les sources de scripts et réduit l’impact d’une faille XSS.'],
    ['x-content-type-options', 'X-Content-Type-Options', 'crit', 'Valeur attendue : nosniff.'],
    ['x-frame-options', 'X-Frame-Options', 'crit', 'Empêche l’affichage du site dans une iframe (clickjacking).'],
    ['referrer-policy', 'Referrer-Policy', 'warn', 'Limite les informations d’URL transmises aux autres sites.'],
    ['permissions-policy', 'Permissions-Policy', 'warn', 'Désactive les API sensibles du navigateur (caméra, micro…).'],
    ['cross-origin-opener-policy', 'Cross-Origin-Opener-Policy', 'info', 'Isole le contexte de navigation (optionnel).']
  ];

  TOOL_VIEWS.headers = function (body) {
    body.innerHTML = card('Analyseur d’en-têtes de sécurité (votre propre site)',
      '<div class="field"><label class="field-label" for="hd-path">Chemin à analyser</label><div style="display:flex;gap:8px;"><input class="input mono" id="hd-path" value="/" /><button class="btn btn-primary" id="hd-go">' + I('search', 14) + ' Analyser</button></div>' +
      '<span class="field-hint">Uniquement les pages de ce portail (' + esc(location.origin) + '). Exemples : <code class="mono">/</code>, <code class="mono">/api/health</code>.</span></div><div id="hd-out"></div>');
    async function run() {
      var out = body.querySelector('#hd-out');
      var path = body.querySelector('#hd-path').value.trim() || '/';
      if (path.charAt(0) !== '/' || path.indexOf('//') === 0) { AG.toast('Le chemin doit commencer par un seul « / ».', 'error'); return; }
      out.innerHTML = A.spinner('Analyse…');
      try {
        var res = await fetch(path, { cache: 'no-store', credentials: 'omit' });
        var h = {};
        res.headers.forEach(function (v, k) { h[k.toLowerCase()] = v; });
        var score = 0, max = 0;
        var rows = HEADER_CHECKS.map(function (c) {
          var w = c[2] === 'crit' ? 3 : c[2] === 'warn' ? 2 : 1;
          var v = h[c[0]];
          if (c[0] === 'x-frame-options' && !v && /frame-ancestors/.test(h['content-security-policy'] || '')) v = 'via CSP frame-ancestors';
          var ok = Boolean(v);
          if (c[0] === 'x-content-type-options') ok = /nosniff/i.test(v || '');
          if (c[0] === 'strict-transport-security' && location.protocol !== 'https:') { return '<tr><td><strong>' + esc(c[1]) + '</strong><div class="td-muted" style="font-size:11.5px;">' + esc(c[3]) + '</div></td><td>' + A.badge('blue', 'Non applicable') + '</td><td class="td-muted">Page non servie en HTTPS.</td></tr>'; }
          max += w; if (ok) score += w;
          return '<tr><td><strong>' + esc(c[1]) + '</strong><div class="td-muted" style="font-size:11.5px;">' + esc(c[3]) + '</div></td><td>' + (ok ? A.badge('sage', 'Présent') : A.badge(c[2] === 'crit' ? 'crimson' : c[2] === 'warn' ? 'amber' : '', 'Absent')) + '</td><td class="mono td-muted" style="font-size:11.5px;word-break:break-all;">' + esc(v || '—') + '</td></tr>';
        }).join('');
        var pct = max ? Math.round(score / max * 100) : 100;
        var extra = [];
        if (h['server']) extra.push('Server : ' + h['server']);
        if (h['x-powered-by']) extra.push('X-Powered-By : ' + h['x-powered-by'] + ' (à masquer)');
        if (path.indexOf('/api/') === 0) extra.push(/no-store/.test(h['cache-control'] || '') ? 'Cache-Control : no-store ✓ (les réponses d’API ne sont pas mises en cache)' : 'Cache-Control : ' + (h['cache-control'] || 'absent') + ' — les réponses d’API devraient être « no-store ».');
        out.innerHTML = '<div style="display:flex;gap:12px;align-items:center;margin:12px 0;">' + A.badge(pct >= 80 ? 'sage' : pct >= 55 ? 'amber' : 'crimson', 'Couverture ' + pct + ' %') + '<span class="card-subtitle">HTTP ' + res.status + ' · ' + esc(location.protocol.replace(':', '').toUpperCase()) + '</span></div>' +
          '<div class="table-wrap"><table><thead><tr><th>En-tête</th><th>État</th><th>Valeur</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
          (extra.length ? '<ul class="tips" style="margin-top:12px;">' + extra.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '') +
          '<details style="margin-top:12px;"><summary class="card-subtitle" style="cursor:pointer;">Tous les en-têtes reçus (' + Object.keys(h).length + ')</summary><pre class="json-viewer" style="margin-top:8px;">' + esc(Object.keys(h).sort().map(function (k) { return k + ': ' + h[k]; }).join('\n')) + '</pre></details>' +
          '<p class="card-subtitle" style="margin-top:10px;">Les attributs des cookies (HttpOnly, Secure, SameSite) ne sont pas lisibles depuis le navigateur ; le cookie de session du portail est posé avec HttpOnly et SameSite=Lax côté serveur.</p>';
      } catch (err) { out.innerHTML = '<div class="callout callout-amber">' + I('alert', 16) + '<span>' + esc(err.message) + '</span></div>'; }
    }
    body.querySelector('#hd-go').addEventListener('click', run);
    body.querySelector('#hd-path').addEventListener('keydown', function (e) { if (e.key === 'Enter') run(); });
    run();
  };

  // ----- Scanner de secrets
  var SECRET_PATTERNS = [
    { label: 'Jeton GitHub', sev: 'crit', re: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/g, advice: 'Révoquez-le dans GitHub → Settings → Developer settings.' },
    { label: 'Cookie de session Roblox (.ROBLOSECURITY)', sev: 'crit', re: /_\|WARNING:-DO-NOT-SHARE-THIS[^\s"']{20,}/g, advice: 'Déconnectez-vous de Roblox partout pour l’invalider.' },
    { label: 'Clé privée', sev: 'crit', re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY(?: BLOCK)?-----/g, advice: 'Régénérez la paire de clés.' },
    { label: 'Clé d’accès AWS', sev: 'crit', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, advice: 'Désactivez la clé dans la console IAM.' },
    { label: 'Clé secrète Stripe', sev: 'crit', re: /\b[sr]k_live_[A-Za-z0-9]{16,}\b/g, advice: 'Faites une rotation de la clé dans le tableau de bord Stripe.' },
    { label: 'Webhook Discord', sev: 'crit', re: /https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+/g, advice: 'Supprimez le webhook et recréez-le.' },
    { label: 'Jeton de bot Discord', sev: 'crit', re: /\b[MNO][A-Za-z\d_-]{23,25}\.[A-Za-z\d_-]{6}\.[A-Za-z\d_-]{27,}\b/g, advice: 'Réinitialisez le jeton dans le portail développeurs Discord.' },
    { label: 'Jeton Slack', sev: 'crit', re: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g, advice: 'Révoquez le jeton dans l’administration Slack.' },
    { label: 'Chaîne de connexion avec mot de passe', sev: 'crit', re: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^\s:@\/]+:[^\s@]+@\S+/gi, advice: 'Changez le mot de passe de la base.' },
    { label: 'Clé d’API Google', sev: 'warn', re: /\bAIza[0-9A-Za-z_-]{35}\b/g, advice: 'Restreignez ou régénérez la clé.' },
    { label: 'Jeton JWT', sev: 'warn', re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, advice: 'Vérifiez sa durée de validité ; invalidez-le si besoin.' },
    { label: 'Mot de passe / secret affecté', sev: 'warn', re: /\b(?:pass(?:word)?|pwd|mot[_ ]?de[_ ]?passe|secret|token|api[_-]?key)\s*[:=]\s*["']?([^\s"',;]{6,})/gi, advice: 'Sortez-le du code : variable d’environnement ou gestionnaire de secrets.' }
  ];

  function mask(s) {
    var t = String(s);
    return t.length <= 8 ? '••••' : t.slice(0, 4) + '••••••' + t.slice(-2);
  }

  TOOL_VIEWS.secrets = function (body) {
    body.innerHTML = card('Scanner de secrets exposés',
      '<div class="field"><textarea class="textarea mono" id="sc-in" rows="9" placeholder="Collez ici du code, un fichier de configuration, un message ou un log à vérifier avant de le partager…"></textarea></div>' +
      '<div style="display:flex;gap:8px;"><button class="btn btn-primary" id="sc-go">' + I('search', 14) + ' Analyser</button><button class="btn btn-secondary" id="sc-clear">Effacer</button></div><div id="sc-out" style="margin-top:14px;"></div>',
      'Analyse 100 % locale. Les secrets trouvés sont masqués dans le résultat.');
    body.querySelector('#sc-clear').addEventListener('click', function () { body.querySelector('#sc-in').value = ''; body.querySelector('#sc-out').innerHTML = ''; });
    body.querySelector('#sc-go').addEventListener('click', function () {
      var text = body.querySelector('#sc-in').value;
      var out = body.querySelector('#sc-out');
      var found = [];
      SECRET_PATTERNS.forEach(function (p) {
        p.re.lastIndex = 0;
        var m;
        while ((m = p.re.exec(text)) !== null) {
          var line = text.slice(0, m.index).split('\n').length;
          found.push({ p: p, line: line, value: m[1] || m[0] });
          if (m[0].length === 0) p.re.lastIndex++;
        }
      });
      if (!found.length) { out.innerHTML = '<div class="callout callout-sage">' + I('check', 16) + '<span>Aucun secret reconnu. Cette analyse ne couvre que les formats courants : relisez quand même avant de publier.</span></div>'; return; }
      out.innerHTML = '<div class="callout callout-amber" style="margin-bottom:12px;">' + I('alert', 16) + '<span><strong>' + found.length + ' secret(s) potentiel(s)</strong> détecté(s). Considérez-les comme compromis dès qu’ils ont été partagés ou publiés.</span></div>' +
        '<div class="table-wrap"><table><thead><tr><th>Type</th><th>Ligne</th><th>Valeur</th><th>Que faire</th></tr></thead><tbody>' +
        found.map(function (f) {
          return '<tr><td>' + A.badge(f.p.sev === 'crit' ? 'crimson' : 'amber', f.p.sev === 'crit' ? 'Critique' : 'À vérifier') + ' ' + esc(f.p.label) + '</td><td>' + f.line + '</td><td class="mono">' + esc(mask(f.value)) + '</td><td class="td-muted">' + esc(f.p.advice) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    });
  };

  // ----- Inspecteur de lien
  var KNOWN_DOMAINS = ['roblox.com', 'discord.com', 'github.com', 'vercel.com', 'google.com', 'youtube.com', 'paypal.com', 'microsoft.com', 'steampowered.com', 'twitter.com', 'instagram.com', 'facebook.com', 'apple.com', 'amazon.com', 'epicgames.com'];
  var SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'is.gd', 'cutt.ly', 'rb.gy', 'ow.ly', 'buff.ly', 'shorturl.at'];
  var RISKY_TLDS = ['zip', 'mov', 'tk', 'ml', 'ga', 'cf', 'gq', 'top', 'xyz', 'click', 'link', 'work', 'rest', 'icu', 'buzz', 'cyou'];

  function lev(a, b) {
    var d = [];
    for (var i = 0; i <= a.length; i++) { d[i] = [i]; }
    for (var j = 1; j <= b.length; j++) d[0][j] = j;
    for (i = 1; i <= a.length; i++) for (j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }

  function inspectUrl(raw) {
    var findings = [];
    var u;
    try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : 'https://' + raw); } catch (_) { return { error: 'Adresse invalide.' }; }
    var host = u.hostname.toLowerCase();
    var labels = host.split('.');
    var reg = labels.slice(-2).join('.');
    var tld = labels[labels.length - 1];
    var add = function (sev, text) { findings.push({ sev: sev, text: text }); };

    if (/^(javascript|data|vbscript|file):$/.test(u.protocol)) add('crit', 'Schéma « ' + u.protocol + ' » : exécute du code ou lit des données locales. Ne l’ouvrez jamais.');
    else if (u.protocol !== 'https:') add('warn', 'Connexion non chiffrée (' + u.protocol.replace(':', '') + ').');
    if (u.username || u.password) add('crit', 'Contient un « identifiant@ » : technique classique pour faire croire à un autre site. Le vrai site visité est « ' + host + ' ».');
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.indexOf(':') !== -1) add('warn', 'Adresse IP à la place d’un nom de domaine.');
    if (labels.some(function (l) { return l.indexOf('xn--') === 0; })) add('crit', 'Nom en punycode (xn--) : possible imitation avec des lettres d’un autre alphabet (homographe).');
    // eslint-disable-next-line no-control-regex
    if (/[^\x00-\x7F]/.test(raw.split('/')[2] || '')) add('crit', 'Caractères non ASCII dans le nom de domaine.');
    if (labels.length > 4) add('warn', 'Beaucoup de sous-domaines (' + labels.length + ' niveaux) : souvent utilisé pour masquer le vrai domaine.');
    if (RISKY_TLDS.indexOf(tld) !== -1) add('warn', 'Extension « .' + tld + ' » fréquemment utilisée pour des sites malveillants.');
    if (SHORTENERS.indexOf(reg) !== -1) add('warn', 'Lien raccourci : la destination réelle est cachée. Utilisez un « déraccourcisseur » avant d’ouvrir.');
    KNOWN_DOMAINS.forEach(function (k) {
      var brand = k.split('.')[0];
      if (reg === k) return;
      if (labels.slice(0, -2).join('.').indexOf(brand) !== -1 || (labels.length >= 3 && host.indexOf(k + '.') !== -1)) add('crit', 'Utilise « ' + brand + ' » comme sous-domaine d’un autre site (' + reg + ') : le vrai domaine est « ' + reg + ' », pas ' + k + '.');
      else if (lev(reg, k) <= 2 && Math.abs(reg.length - k.length) <= 2) add('crit', 'Ressemble à « ' + k + ' » mais n’est pas ce domaine (' + reg + ') : imitation probable.');
      else if (reg.replace(/-/g, '').indexOf(brand) !== -1 && reg !== k) add('warn', 'Contient « ' + brand + ' » dans un domaine différent (' + reg + ').');
    });
    if (raw.length > 200) add('warn', 'Adresse très longue (' + raw.length + ' caractères).');
    if ((raw.match(/%[0-9a-f]{2}/gi) || []).length > 8) add('warn', 'Nombreux caractères encodés (%xx) : peut masquer le contenu réel.');
    return { url: u, host: host, registrable: reg, findings: findings };
  }

  TOOL_VIEWS.link = function (body) {
    body.innerHTML = card('Inspecteur de lien suspect',
      '<div class="field"><div style="display:flex;gap:8px;"><input class="input mono" id="lk-in" placeholder="Collez le lien reçu (ne l’ouvrez pas)" autocomplete="off" /><button class="btn btn-primary" id="lk-go">' + I('search', 14) + ' Inspecter</button></div></div><div id="lk-out"></div>',
      'Analyse locale de la forme du lien : elle ne visite jamais l’adresse. Pratique pour vérifier un message reçu par un membre ou un candidat.');
    function run() {
      var raw = body.querySelector('#lk-in').value.trim();
      var out = body.querySelector('#lk-out');
      if (!raw) { out.innerHTML = ''; return; }
      var r = inspectUrl(raw);
      if (r.error) { out.innerHTML = '<div class="callout callout-amber">' + I('alert', 16) + '<span>' + esc(r.error) + '</span></div>'; return; }
      var crit = r.findings.filter(function (f) { return f.sev === 'crit'; }).length;
      var warn = r.findings.filter(function (f) { return f.sev === 'warn'; }).length;
      var verdict = crit ? ['crimson', 'Dangereux : n’ouvrez pas ce lien'] : warn ? ['amber', 'Suspect : à vérifier avec prudence'] : ['sage', 'Aucun signal d’alerte détecté'];
      out.innerHTML = '<div style="margin:6px 0 14px;">' + A.badge(verdict[0], verdict[1]) + '</div>' +
        '<div class="kv"><span>Site réellement visité</span><strong class="mono">' + esc(r.host) + '</strong></div>' +
        '<div class="kv"><span>Domaine principal</span><strong class="mono">' + esc(r.registrable) + '</strong></div>' +
        '<div class="kv"><span>Protocole</span><strong>' + esc(r.url.protocol.replace(':', '')) + '</strong></div>' +
        '<div class="kv"><span>Chemin</span><strong class="mono" style="font-size:12px;word-break:break-all;">' + esc(r.url.pathname + r.url.search) + '</strong></div>' +
        (r.findings.length ? '<ul class="tips" style="margin-top:14px;">' + r.findings.map(function (f) { return '<li class="' + f.sev + '">' + esc(f.text) + '</li>'; }).join('') + '</ul>' : '') +
        '<p class="card-subtitle" style="margin-top:12px;">Ce contrôle n’est pas une garantie : en cas de doute, ne cliquez pas et saisissez l’adresse officielle à la main.</p>';
    }
    body.querySelector('#lk-go').addEventListener('click', run);
    body.querySelector('#lk-in').addEventListener('keydown', function (e) { if (e.key === 'Enter') run(); });
  };
})();
