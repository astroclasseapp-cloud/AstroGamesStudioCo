(function () {
  'use strict';

  // Pages d'outils : statistiques de jeux, temps passé, profil & alertes, sauvegardes automatiques,
  // double authentification (carte dans Paramètres) et étape « code » de la connexion.

  var AG = window.AG;
  var I = window.AGIcon;
  var esc = AG.esc;
  var V = AG.views;
  var A = AG.adm;
  var spinner = A.spinner, errorState = A.errorState, alive = A.alive, badge = A.badge, kpi = A.kpi, header = A.header;

  function num(v) { var n = Number(String(v).replace(',', '.')); return isFinite(n) ? n : 0; }
  function fmtN(n) { return n === null || n === undefined ? '—' : new Intl.NumberFormat('fr-FR').format(n); }

  // ==================== STATISTIQUES DES JEUX ====================

  function spark(values, color, label) {
    var w = 300, h = 70, pad = 4;
    if (values.length < 2) return '<div class="td-muted" style="font-size:12px;padding:18px 0;">Au moins 2 jours de données sont nécessaires pour tracer la courbe.</div>';
    var min = Math.min.apply(null, values), max = Math.max.apply(null, values);
    var span = max - min || 1;
    var pts = values.map(function (v, i) { return (pad + i * (w - 2 * pad) / (values.length - 1)).toFixed(1) + ',' + (h - pad - (v - min) / span * (h - 2 * pad)).toFixed(1); });
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" class="chart-svg" role="img" aria-label="' + esc(label) + '" preserveAspectRatio="none" style="height:70px;"><polyline points="' + pts.join(' ') + '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>' +
      '<div class="card-subtitle" style="display:flex;justify-content:space-between;"><span>min ' + esc(fmtN(min)) + '</span><span>max ' + esc(fmtN(max)) + '</span></div>';
  }

  V.renderStStats = function (el) {
    var route = AG.state.route;
    var canSnap = AG.isAdmin();
    el.innerHTML = header('Statistiques des jeux', 'Joueurs en ligne, visites, favoris et votes, relevés chaque jour pour voir les tendances.',
      canSnap ? '<button class="btn btn-primary btn-sm" id="gs-snap">' + I('activity', 13) + ' Relever maintenant</button>' : '') + '<div id="gs-body">' + spinner() + '</div>';
    var body = el.querySelector('#gs-body');
    function draw(st) {
      if (!st.games.length) {
        body.innerHTML = '<div class="card"><div class="empty-state"><div class="empty-icon">' + I('gamepad', 20) + '</div><strong>Pas encore de statistiques</strong>' +
          '<span>' + (st.tracked ? 'Aucun relevé pour le moment : ' + (canSnap ? 'clique sur « Relever maintenant ». ' : '') + 'Un relevé automatique est fait chaque jour.' : 'Ajoute un jeu avec son Universe ID (page « Jeux & Stats »), puis un relevé sera fait chaque jour.') + '</span></div></div>';
        return;
      }
      body.innerHTML = '<div class="callout mb-3" style="display:flex;">' + I('alert', 15) + '<div>Relevés issus de l’API publique de Roblox. <strong>La rétention (joueurs qui reviennent) n’y est pas disponible</strong> : elle reste visible uniquement dans le Creator Dashboard de Roblox.' + (st.lastSnapshot ? ' Dernier relevé : ' + esc(AG.fmtDate(st.lastSnapshot)) + '.' : '') + '</div></div>' +
        st.games.map(function (g) {
          var l = g.latest;
          return '<div class="card mb-4"><div class="card-header"><div><div class="card-title">' + esc(g.name) + '</div><div class="card-subtitle">Universe ' + esc(g.universeId) + ' · ' + g.points + ' relevé(s)</div></div></div>' +
            '<div class="grid-4 mb-3">' + kpi('Joueurs en ligne', fmtN(l.playing), 'Pic : ' + fmtN(g.peakPlaying) + ' (' + esc(AG.fmtDate(g.peakDate)) + ')', 'users', 'accent') +
              kpi('Visites totales', AG.fmtCompact(l.visits), g.visitsPerDay !== null ? '≈ ' + fmtN(Math.round(g.visitsPerDay)) + ' / jour' : 'Tendance dès le 2ᵉ relevé', 'eye', 'blue') +
              kpi('7 derniers jours', g.visitsLast7d !== null ? '+' + fmtN(g.visitsLast7d) : '—', 'visites' + (g.favoritesDelta !== null ? ' · ' + (g.favoritesDelta >= 0 ? '+' : '') + fmtN(g.favoritesDelta) + ' favoris' : ''), 'trending', 'sage') +
              kpi('Votes positifs', g.likeRatio !== null ? g.likeRatio + ' %' : '—', fmtN(l.up) + ' 👍 · ' + fmtN(l.down) + ' 👎', 'check', 'amber') + '</div>' +
            '<div class="grid-2"><div><div class="kpi-label">Joueurs en ligne au fil des jours</div>' + spark(g.series.map(function (x) { return x.playing; }), 'var(--accent)', 'Joueurs en ligne') + '</div>' +
            '<div><div class="kpi-label">Visites cumulées</div>' + spark(g.series.map(function (x) { return x.visits; }), 'var(--blue)', 'Visites cumulées') + '</div></div></div>';
        }).join('');
    }
    function load() {
      return AG.v2('stats/games').then(function (r) { if (alive(el, route)) draw(r.stats); }).catch(function (e) { if (alive(el, route)) body.innerHTML = errorState(e); });
    }
    var snap = el.querySelector('#gs-snap');
    if (snap) snap.addEventListener('click', async function () {
      snap.disabled = true;
      try { var r = await AG.v2('stats/games/snapshot', { method: 'POST', body: {} }); AG.toast(r.result.taken ? r.result.taken + ' jeu(x) relevé(s).' : (r.result.message || 'Aucun jeu à relever.'), r.result.taken ? 'success' : 'info'); if (alive(el, route)) draw(r.stats); }
      catch (e) { AG.toast(e.message, 'error'); }
      snap.disabled = false;
    });
    load();
  };

  // ==================== TEMPS PASSÉ ====================

  var TIMER_KEY = 'ag_timer_v1';
  function timerGet() { try { return JSON.parse(localStorage.getItem(TIMER_KEY) || 'null'); } catch (_) { return null; } }
  function timerSet(v) { try { if (v) localStorage.setItem(TIMER_KEY, JSON.stringify(v)); else localStorage.removeItem(TIMER_KEY); } catch (_) {} }

  V.renderStTime = function (el) {
    var route = AG.state.route;
    var slot = null, api = null, tick = null;
    function me() { return (AG.state.user && (AG.state.user.displayName || AG.state.user.username)) || ''; }
    function fmtElapsed(ms) { var s = Math.floor(ms / 1000); return ('0' + Math.floor(s / 3600)).slice(-2) + ':' + ('0' + Math.floor(s % 3600 / 60)).slice(-2) + ':' + ('0' + s % 60).slice(-2); }
    function list(rows) { return rows.length ? rows.map(function (r) { return '<div class="dl-row"><div class="alert-body"><strong>' + esc(r.name) + '</strong></div><strong>' + esc(r.hours) + ' h</strong></div>'; }).join('') : '<div class="td-muted" style="padding:8px 0;">Rien pour l’instant.</div>'; }

    function draw(sum) {
      if (!slot || !alive(el, route)) return;
      var t = timerGet();
      slot.innerHTML = '<div class="grid-4 mb-3">' + kpi('Cette semaine', sum.week.hours + ' h', sum.week.billable + ' h facturables', 'calendar', 'accent') + kpi('Ce mois-ci', sum.month.hours + ' h', sum.month.entries + ' entrée(s)', 'activity', 'blue') +
        kpi('Mes heures', sum.mine.week + ' h', 'semaine · ' + sum.mine.month + ' h ce mois', 'users', 'sage') + kpi('Aujourd’hui', (sum.days[sum.days.length - 1] || { hours: 0 }).hours + ' h', 'sur 14 jours : ' + sum.days.reduce(function (s, d) { return s + d.hours; }, 0).toFixed(2).replace(/\.?0+$/, '') + ' h', 'tasks', 'amber') + '</div>' +
        '<div class="card mb-3" id="tm-card"><div class="card-header"><div><div class="card-title">Chronomètre</div><div class="card-subtitle">Lance-le quand tu commences, arrête-le : l’entrée est ajoutée toute seule (arrondie au quart d’heure).</div></div>' +
          '<strong class="mono" id="tm-clock" style="font-size:22px;">' + (t ? fmtElapsed(Date.now() - t.start) : '00:00:00') + '</strong></div>' +
          '<div class="form-row"><div class="field"><label class="field-label">Projet</label><input class="input" id="tm-proj" maxlength="120" placeholder="Nom du jeu ou du projet" value="' + esc(t ? t.project : '') + '" /></div>' +
          '<div class="field"><label class="field-label">Tâche</label><input class="input" id="tm-task" maxlength="200" placeholder="Ce que tu fais" value="' + esc(t ? t.task : '') + '" /></div></div>' +
          '<button class="btn ' + (t ? 'btn-danger' : 'btn-primary') + '" id="tm-btn">' + (t ? 'Arrêter et enregistrer' : 'Démarrer') + '</button></div>' +
        '<div class="grid-2 mb-4"><div class="card"><div class="card-title" style="margin-bottom:6px;">Par personne (mois)</div>' + list(sum.month.byPerson) + '</div><div class="card"><div class="card-title" style="margin-bottom:6px;">Par projet (mois)</div>' + list(sum.month.byProject) + '</div></div>';
      var clock = slot.querySelector('#tm-clock');
      if (tick) clearInterval(tick);
      if (t) tick = setInterval(function () { if (!document.body.contains(clock)) { clearInterval(tick); return; } clock.textContent = fmtElapsed(Date.now() - t.start); }, 1000);
      slot.querySelector('#tm-btn').addEventListener('click', async function () {
        var cur = timerGet();
        var project = slot.querySelector('#tm-proj').value.trim(), task = slot.querySelector('#tm-task').value.trim();
        if (!cur) { timerSet({ start: Date.now(), project: project, task: task }); load(); return; }
        var hours = Math.max(0.25, Math.round((Date.now() - cur.start) / 3600000 * 4) / 4);
        try {
          await AG.v2('adm_timelog', { method: 'POST', body: { date: A.todayStr(), person: me(), project: project || cur.project, task: task || cur.task, hours: hours, billable: false } });
          timerSet(null); AG.toast(hours + ' h enregistrée(s).', 'success'); if (api) api.refresh(); load();
        } catch (e) { AG.toast(e.message, 'error'); }
      });
    }
    function load() { return AG.v2('adm_timelog/summary').then(function (r) { draw(r.summary); }).catch(function (e) { if (slot && alive(el, route)) slot.innerHTML = errorState(e); }); }
    return V.renderAdmCollection(el, 'adm_timelog', {
      newLabel: 'Ajouter des heures',
      onMount: function (s) { slot = s; slot.innerHTML = spinner(); load(); },
      onChange: load,
      onReady: function (a) { api = a; }
    });
  };

  // ==================== CALENDRIER ====================

  var CAL = { month: null };
  V.renderStCalendar = async function (el) {
    var route = AG.state.route;
    var meta;
    try { meta = await A.loadMeta(); } catch (e) { el.innerHTML = errorState(e); return; }
    var def = meta.collections.adm_events;
    var ro = AG.state.user && AG.state.user.role === 'viewer';
    if (!CAL.month) CAL.month = A.todayStr().slice(0, 7);
    var kinds = A.fieldOf(def, 'kind').options || [];
    function tone(k) { var o = kinds.filter(function (x) { return x[0] === k; })[0]; return o ? o[2] : ''; }
    function kindLabel(k) { var o = kinds.filter(function (x) { return x[0] === k; })[0]; return o ? o[1] : k; }
    var items = [];
    async function load() { var r = await AG.v2('adm_events', { params: { limit: 500 } }); items = r.items || []; }
    function shift(n) { var d = new Date(CAL.month + '-01T12:00:00'); d.setMonth(d.getMonth() + n); CAL.month = d.toISOString().slice(0, 7); draw(); }
    function draw() {
      if (!alive(el, route)) return;
      var first = new Date(CAL.month + '-01T12:00:00');
      var start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
      var today = A.todayStr(), cells = '';
      for (var i = 0; i < 42; i++) {
        var d = new Date(start); d.setDate(start.getDate() + i);
        var ymd = d.toISOString().slice(0, 10);
        var inMonth = ymd.slice(0, 7) === CAL.month;
        var evs = items.filter(function (e) { return e.date <= ymd && ymd <= (e.endDate || e.date); });
        cells += '<div class="cal-cell' + (inMonth ? '' : ' cal-out') + (ymd === today ? ' cal-today' : '') + '" data-day="' + ymd + '"><div class="cal-num">' + d.getDate() + '</div>' +
          evs.slice(0, 3).map(function (e) { return '<button class="cal-ev cal-' + (tone(e.kind) || 'neutral') + '" data-ev="' + esc(e.id) + '" title="' + esc(kindLabel(e.kind) + ' — ' + e.title) + '">' + esc(e.title) + '</button>'; }).join('') +
          (evs.length > 3 ? '<span class="cal-more">+' + (evs.length - 3) + '</span>' : '') + '</div>';
      }
      var upcoming = items.filter(function (e) { return (e.endDate || e.date) >= today; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; }).slice(0, 8);
      el.innerHTML = header('Calendrier de l’équipe', 'Sorties, réunions, congés et échéances. Clique sur un jour pour ajouter un événement.',
        '<button class="btn btn-secondary btn-sm" id="cal-prev" aria-label="Mois précédent">' + I('chevron', 13) + '</button><button class="btn btn-secondary btn-sm" id="cal-today">Aujourd’hui</button><button class="btn btn-secondary btn-sm" id="cal-next" aria-label="Mois suivant">' + I('chevron', 13) + '</button>') +
        '<div class="card mb-4"><div class="card-header"><div class="card-title" style="text-transform:capitalize;">' + esc(A.monthLabel(CAL.month, true)) + '</div></div>' +
        '<div class="cal-head">' + ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map(function (x) { return '<span>' + x + '</span>'; }).join('') + '</div><div class="cal-grid">' + cells + '</div></div>' +
        '<div class="card"><div class="card-title" style="margin-bottom:6px;">À venir</div>' + (upcoming.length ? upcoming.map(function (e) {
          return '<div class="dl-row"><div class="dl-date">' + esc(AG.fmtDate(e.date)) + '</div><div class="alert-body"><strong>' + esc(e.title) + '</strong><span>' + esc(kindLabel(e.kind)) + (e.person ? ' · ' + esc(e.person) : '') + '</span></div></div>';
        }).join('') : '<div class="td-muted" style="padding:8px 0;">Aucun événement à venir.</div>') + '</div>';
      el.querySelector('#cal-prev').addEventListener('click', function () { shift(-1); });
      el.querySelector('#cal-next').addEventListener('click', function () { shift(1); });
      el.querySelector('#cal-today').addEventListener('click', function () { CAL.month = A.todayStr().slice(0, 7); draw(); });
      el.querySelectorAll('[data-ev]').forEach(function (b) {
        b.addEventListener('click', function (e) {
          e.stopPropagation();
          var ev = items.filter(function (x) { return x.id === b.getAttribute('data-ev'); })[0];
          if (ev && !ro) A.openForm(def, ev, async function () { await load(); draw(); });
        });
      });
      el.querySelectorAll('[data-day]').forEach(function (c) {
        c.addEventListener('click', function () { if (!ro) A.openForm(def, { date: c.getAttribute('data-day') }, async function () { await load(); draw(); }); });
      });
    }
    el.innerHTML = spinner();
    try { await load(); } catch (e) { el.innerHTML = errorState(e); return; }
    draw();
  };

  // ==================== PROFIL & ALERTES (fondateur) ====================

  var ALERTS = [
    ['incidents', 'Incident critique ou élevé déclaré'], ['overdue', 'Facture ou mission en retard de paiement'], ['dueSoon', 'Échéance dans moins de 2 jours'],
    ['payments', 'Facture marquée payée'], ['quotes', 'Nouvelle demande de commission (vitrine)'], ['applications', 'Nouvelle candidature (vitrine)'], ['weekly', 'Résumé de la semaine (le lundi)']
  ];

  function getPath(o, path) { return path.split('.').reduce(function (x, k) { return x ? x[k] : undefined; }, o); }
  function setPath(o, path, v) { var ks = path.split('.'); var c = o; ks.slice(0, -1).forEach(function (k) { c = c[k] = c[k] || {}; }); c[ks[ks.length - 1]] = v; }

  V.renderAdmProfile = function (el) {
    var route = AG.state.route;
    el.innerHTML = header('Profil & alertes', 'Identité de facturation, objectifs, alertes Discord et vitrine publique.') + '<div id="pf-body">' + spinner() + '</div>';
    var body = el.querySelector('#pf-body');
    function inp(path, label, p, attrs, hint) {
      return '<div class="field"><label class="field-label">' + esc(label) + '</label><input class="input" data-p="' + path + '" ' + (attrs || '') + ' value="' + esc(getPath(p, path) === undefined ? '' : getPath(p, path)) + '" />' + (hint ? '<span class="field-hint">' + esc(hint) + '</span>' : '') + '</div>';
    }
    function area(path, label, p, rows) { return '<div class="field"><label class="field-label">' + esc(label) + '</label><textarea class="textarea" rows="' + (rows || 3) + '" data-p="' + path + '">' + esc(getPath(p, path) || '') + '</textarea></div>'; }
    function chk(path, label, p) { return '<label class="checkbox-row" style="padding:5px 0;"><input type="checkbox" data-p="' + path + '" ' + (getPath(p, path) ? 'checked' : '') + ' /> ' + esc(label) + '</label>'; }
    function draw(p) {
      body.innerHTML =
        '<div class="grid-2" style="align-items:start;">' +
          '<div class="card"><div class="card-header"><div><div class="card-title">Identité de facturation</div><div class="card-subtitle">Affichée sur tes devis et factures.</div></div></div>' +
            inp('legalName', 'Nom ou raison sociale', p, 'maxlength="120"') + area('address', 'Adresse', p, 3) +
            '<div class="form-row">' + inp('email', 'E-mail', p, 'maxlength="160"') + inp('phone', 'Téléphone', p, 'maxlength="40"') + '</div>' +
            '<div class="form-row">' + inp('taxId', 'N° SIRET / TVA (facultatif)', p, 'maxlength="60"') + inp('iban', 'IBAN ou coordonnées de paiement', p, 'maxlength="60"') + '</div>' +
            '<div class="form-row">' + inp('defaultTaxRate', 'Taxe par défaut (%)', p, 'type="number" min="0" max="100" step="0.1"') + inp('dueDays', 'Délai de paiement (jours)', p, 'type="number" min="0" max="365"') + '</div>' +
            '<div class="field"><label class="field-label">Monnaie par défaut</label><select class="select" data-p="defaultCurrency">' + [['EUR', 'Euro'], ['USD', 'Dollar'], ['ROBUX', 'Robux']].map(function (o) { return '<option value="' + o[0] + '"' + (p.defaultCurrency === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' +
            area('paymentTerms', 'Conditions de paiement', p, 2) + area('invoiceFooter', 'Pied de page des documents', p, 2) + '</div>' +
          '<div style="display:flex;flex-direction:column;gap:16px;">' +
            '<div class="card"><div class="card-header"><div><div class="card-title">Objectifs mensuels</div><div class="card-subtitle">Encaissements nets visés par mois (0 = pas d’objectif).</div></div></div>' +
              '<div class="form-row-3" style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;">' + inp('goals.EUR', 'Euro (€)', p, 'type="number" min="0" step="10"') + inp('goals.USD', 'Dollar ($)', p, 'type="number" min="0" step="10"') + inp('goals.ROBUX', 'Robux', p, 'type="number" min="0" step="100"') + '</div></div>' +
            '<div class="card"><div class="card-header"><div><div class="card-title">Alertes Discord</div><div class="card-subtitle">' + (p.discordConfigured ? badge('sage', 'Webhook configuré') : badge('amber', 'Non configuré')) + '</div></div></div>' +
              inp('discordWebhook', 'URL du webhook Discord', p, 'autocomplete="off" placeholder="https://discord.com/api/webhooks/…"', 'Discord : Paramètres du salon → Intégrations → Webhooks. Seules les adresses discord.com sont acceptées. Elle n’est jamais réaffichée en entier.') +
              '<div style="margin:6px 0 10px;">' + ALERTS.map(function (a) { return chk('alerts.' + a[0], a[1], p); }).join('') + '</div>' +
              '<div style="display:flex;gap:8px;flex-wrap:wrap;"><button class="btn btn-secondary btn-sm" id="pf-test">Envoyer un message de test</button><button class="btn btn-secondary btn-sm" id="pf-digest">Envoyer le résumé maintenant</button></div></div>' +
            '<div class="card"><div class="card-header"><div><div class="card-title">Vitrine publique</div><div class="card-subtitle">Page d’accueil du site (<a class="link-inline" href="/" target="_blank" rel="noopener">voir le site</a>) : jeux, logiciels, réalisations, formulaires de demande et de candidature. Le bouton « Se connecter » y est toujours présent.</div></div></div>' +
              chk('pub.showcase', 'Afficher les jeux, logiciels et formulaires sur la page d’accueil', p) + inp('pub.headline', 'Accroche', p, 'maxlength="160"') + area('pub.about', 'À propos', p, 3) + area('pub.services', 'Services proposés (un par ligne)', p, 3) +
              '<div class="form-row">' + inp('pub.contactDiscord', 'Contact Discord', p, 'maxlength="160"') + inp('pub.contactEmail', 'Contact e-mail', p, 'maxlength="160"') + '</div>' +
              chk('pub.commissionsOpen', 'Accepter les demandes de commission', p) + chk('pub.recruiting', 'Accepter les candidatures', p) + chk('pub.showChangelog', 'Afficher les dernières mises à jour publiques', p) + '</div>' +
          '</div></div>' +
        '<div style="margin-top:16px;"><button class="btn btn-primary" id="pf-save">' + I('check', 14) + ' Enregistrer</button></div>';
    }
    function collect() {
      var out = {};
      body.querySelectorAll('[data-p]').forEach(function (n) {
        var v = n.type === 'checkbox' ? n.checked : n.type === 'number' ? num(n.value) : n.value.trim();
        setPath(out, n.getAttribute('data-p'), v);
      });
      return out;
    }
    async function save() { var r = await AG.v2('profile', { method: 'PUT', body: collect() }); A.invalidateProfile(); return r.profile; }
    AG.v2('profile').then(function (r) {
      if (!alive(el, route)) return;
      draw(r.profile);
      wire();
    }).catch(function (e) { body.innerHTML = errorState(e); });
    function wire() {
      var save1 = body.querySelector('#pf-save');
      if (save1 && !save1.__w) { save1.__w = true; save1.addEventListener('click', async function (e) { e.target.disabled = true; try { var p = await save(); AG.toast('Profil enregistré.', 'success'); draw(p); wire(); } catch (err) { AG.toast(err.message, 'error'); e.target.disabled = false; } }); }
      var act = function (id, route2, okMsg) {
        var b = body.querySelector(id); if (!b) return;
        b.addEventListener('click', async function () {
          b.disabled = true;
          try { await save(); var r = await AG.v2(route2, { method: 'POST', body: {} }); AG.toast(r.message || okMsg, 'success'); } catch (err) { AG.toast(err.message, 'error'); }
          b.disabled = false;
        });
      };
      act('#pf-test', 'alerts/test', 'Message de test envoyé.'); act('#pf-digest', 'digest/send', 'Résumé envoyé.');
    }
  };

  // ==================== SAUVEGARDES AUTOMATIQUES (fondateur) ====================

  V.renderAdmBackups = function (el) {
    var route = AG.state.route;
    el.innerHTML = header('Sauvegardes automatiques', 'Une copie de tes données chaque jour (7 jours glissants) et une copie manuelle.',
      '<button class="btn btn-secondary btn-sm" id="bk-cron">' + I('activity', 13) + ' Lancer la tâche quotidienne</button><button class="btn btn-primary btn-sm" id="bk-run">' + I('download', 13) + ' Sauvegarder maintenant</button>') + '<div id="bk-body">' + spinner() + '</div>';
    var body = el.querySelector('#bk-body');
    function draw(r) {
      var labels = { manual: 'Manuelle' };
      body.innerHTML = '<div class="callout mb-3" style="display:flex;">' + I('shield', 15) + '<div>Les sauvegardes excluent les mots de passe, la double authentification et l’adresse du webhook. Une restauration conserve les comptes, sessions et journal d’audit actuels.' +
        ' La tâche quotidienne tourne une fois par jour (limite de l’offre gratuite de Vercel)' + (r.cron && r.cron.lastRun ? ' — dernière exécution : ' + esc(AG.fmtRelative(r.cron.lastRun)) : '') + '.' + (r.cronSecret ? '' : ' <em>Conseil : définis CRON_SECRET sur Vercel pour protéger cette route.</em>') + '</div></div>' +
        '<div class="table-wrap"><table><thead><tr><th>Emplacement</th><th>Dernière copie</th><th>Taille</th><th>Éléments</th><th></th></tr></thead><tbody>' +
        r.slots.map(function (s) {
          return '<tr><td><strong>' + esc(labels[s.slot] || 'Jour ' + s.slot.slice(1)) + '</strong></td><td>' + (s.at ? esc(AG.fmtRelative(s.at)) + ' <span class="td-muted">par ' + esc(s.by) + '</span>' : '<span class="td-muted">Jamais</span>') + '</td><td>' + (s.bytes ? esc(Math.round(s.bytes / 1024)) + ' Ko' : '—') + '</td><td>' + (s.items !== undefined ? esc(s.items) : '—') + '</td><td class="td-right" style="white-space:nowrap;">' +
            (s.at ? '<button class="btn btn-secondary btn-sm" data-dl="' + esc(s.slot) + '">' + I('download', 12) + '</button> <button class="btn btn-secondary btn-sm" data-rs="' + esc(s.slot) + '">Restaurer</button>' : '') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
      body.querySelectorAll('[data-dl]').forEach(function (b) { b.addEventListener('click', function () { AG.v2Download('admin/backups/download', { slot: b.getAttribute('data-dl') }).catch(function (e) { AG.toast(e.message, 'error'); }); }); });
      body.querySelectorAll('[data-rs]').forEach(function (b) {
        b.addEventListener('click', function () {
          var slot = b.getAttribute('data-rs');
          AG.openModal({
            title: 'Restaurer la sauvegarde',
            bodyHtml: '<p style="line-height:1.55;color:var(--text-secondary);">Les données du portail (commissions, factures, registres…) reviendront à l’état de cette copie. Une copie de l’état actuel est d’abord placée dans l’emplacement « Manuelle ».</p><div class="field"><label class="field-label">Tape RESTAURER pour confirmer</label><input class="input" id="rs-c" autocomplete="off" /></div>',
            footerHtml: '<button class="btn btn-secondary" data-close-modal>Annuler</button><button class="btn btn-danger" id="rs-go">Restaurer</button>',
            onMount: function (modal, close) {
              modal.querySelector('#rs-go').addEventListener('click', async function () {
                try { await AG.v2('admin/backups/restore', { method: 'POST', body: { slot: slot, confirm: modal.querySelector('#rs-c').value.trim() } }); close(); AG.toast('Sauvegarde restaurée.', 'success'); load(); }
                catch (e) { AG.toast(e.message, 'error'); }
              });
            }
          });
        });
      });
    }
    function load() { return AG.v2('admin/backups').then(function (r) { if (alive(el, route)) draw(r); }).catch(function (e) { if (alive(el, route)) body.innerHTML = errorState(e); }); }
    el.querySelector('#bk-run').addEventListener('click', async function (e) { e.target.disabled = true; try { await AG.v2('admin/backups/run', { method: 'POST', body: {} }); AG.toast('Sauvegarde créée.', 'success'); load(); } catch (err) { AG.toast(err.message, 'error'); } e.target.disabled = false; });
    el.querySelector('#bk-cron').addEventListener('click', async function (e) { e.target.disabled = true; try { var r = await AG.v2('system/cron/run', { method: 'POST', body: {} }); AG.toast((r.result.ran || []).length + ' tâche(s) exécutée(s).', 'success'); load(); } catch (err) { AG.toast(err.message, 'error'); } e.target.disabled = false; });
    load();
  };

  // ==================== DOUBLE AUTHENTIFICATION ====================

  function recoveryModal(codes, onDone) {
    AG.openModal({
      title: 'Codes de secours',
      bodyHtml: '<p style="line-height:1.55;color:var(--text-secondary);margin-bottom:10px;">Conserve ces 10 codes dans un endroit sûr : chacun ne fonctionne <strong>qu’une seule fois</strong> et remplace l’application si tu perds ton téléphone. Ils ne seront plus affichés.</p>' +
        '<pre class="mono" style="background:var(--bg-code);padding:14px;border-radius:10px;columns:2;line-height:1.9;">' + codes.map(esc).join('\n') + '</pre>',
      footerHtml: '<button class="btn btn-secondary" id="rc-copy">' + I('copy', 13) + ' Copier</button><button class="btn btn-primary" id="rc-ok">J’ai noté mes codes</button>',
      onMount: function (modal, close) {
        modal.querySelector('#rc-copy').addEventListener('click', function () { AG.copyText(codes.join('\n')); });
        modal.querySelector('#rc-ok').addEventListener('click', function () { close(); if (onDone) onDone(); });
      }
    });
  }

  V.render2faCard = function (host) {
    function draw(st) {
      host.innerHTML = '<div class="card mt-4"><div class="card-header"><div><h2 class="card-title">Double authentification</h2><div class="card-subtitle">Facultative : un code à 6 chiffres (application Google Authenticator, Authy, 2FAS…) est demandé en plus du mot de passe.</div></div>' +
        (st.enabled ? badge('sage', 'Activée') : badge('', 'Désactivée')) + '</div>' +
        (st.suspendedByEnv ? '<div class="callout callout-amber mb-3" style="display:flex;">' + I('alert', 15) + '<div>Interrupteur d’urgence TOTP_DISABLED actif sur Vercel : le code n’est plus demandé à la connexion.</div></div>' : '') +
        (st.enabled
          ? '<p class="page-sub" style="margin-bottom:12px;">Codes de secours restants : <strong>' + st.recoveryLeft + '</strong>.</p><div style="display:flex;gap:8px;flex-wrap:wrap;"><button class="btn btn-secondary btn-sm" id="tf-regen">Générer de nouveaux codes de secours</button><button class="btn btn-danger btn-sm" id="tf-off">Désactiver</button></div>'
          : '<button class="btn btn-primary btn-sm" id="tf-on">' + I('shield', 13) + ' Activer la double authentification</button>') + '</div>';
      var on = host.querySelector('#tf-on');
      if (on) on.addEventListener('click', startSetup);
      var off = host.querySelector('#tf-off');
      if (off) off.addEventListener('click', function () { askCode('Désactiver la double authentification', 'Désactiver', '2fa-disable', true, function () { AG.toast('Double authentification désactivée.', 'success'); load(); }); });
      var rg = host.querySelector('#tf-regen');
      if (rg) rg.addEventListener('click', function () { askCode('Nouveaux codes de secours', 'Générer', '2fa-recovery', false, function (r) { recoveryModal(r.recoveryCodes, load); }); });
    }
    function load() { AG.api('/api/auth?action=2fa-status').then(function (r) { draw(r.twoFactor); }).catch(function () { host.innerHTML = ''; }); }
    function askCode(title, label, action, danger, done) {
      AG.openModal({
        title: title,
        bodyHtml: '<div class="field"><label class="field-label">Mot de passe</label><input class="input" type="password" id="tf-pw" autocomplete="current-password" /></div><div class="field"><label class="field-label">Code de l’application ou code de secours</label><input class="input mono" id="tf-code" autocomplete="one-time-code" inputmode="numeric" /></div>',
        footerHtml: '<button class="btn btn-secondary" data-close-modal>Annuler</button><button class="btn ' + (danger ? 'btn-danger' : 'btn-primary') + '" id="tf-go">' + esc(label) + '</button>',
        onMount: function (modal, close) {
          modal.querySelector('#tf-go').addEventListener('click', async function (e) {
            e.target.disabled = true;
            try { var r = await AG.api('/api/auth?action=' + action, { method: 'POST', body: { password: modal.querySelector('#tf-pw').value, code: modal.querySelector('#tf-code').value } }); close(); done(r); }
            catch (err) { AG.toast(err.message, 'error'); e.target.disabled = false; }
          });
        }
      });
    }
    function startSetup() {
      AG.openModal({
        title: 'Activer la double authentification',
        bodyHtml: '<div id="tf-step1"><p style="line-height:1.55;color:var(--text-secondary);margin-bottom:10px;">Confirme d’abord ton mot de passe pour générer la clé.</p><div class="field"><label class="field-label">Mot de passe</label><input class="input" type="password" id="tf-pw" autocomplete="current-password" /></div></div><div id="tf-step2" style="display:none;"></div>',
        footerHtml: '<button class="btn btn-secondary" data-close-modal>Annuler</button><button class="btn btn-primary" id="tf-next">Continuer</button>',
        onMount: function (modal, close) {
          var next = modal.querySelector('#tf-next'), stage = 1;
          next.addEventListener('click', async function () {
            next.disabled = true;
            try {
              if (stage === 1) {
                var r = await AG.api('/api/auth?action=2fa-setup', { method: 'POST', body: { password: modal.querySelector('#tf-pw').value } });
                modal.querySelector('#tf-step1').style.display = 'none';
                var s2 = modal.querySelector('#tf-step2'); s2.style.display = '';
                s2.innerHTML = '<p style="line-height:1.55;color:var(--text-secondary);margin-bottom:10px;">Dans ton application d’authentification, ajoute un compte avec cette clé (saisie manuelle, type « basé sur le temps »), ou ouvre le lien depuis ton téléphone :</p>' +
                  '<pre class="mono" style="background:var(--bg-code);padding:12px;border-radius:10px;font-size:15px;letter-spacing:.08em;white-space:pre-wrap;">' + esc(r.secret) + '</pre>' +
                  '<p style="margin:8px 0;"><a class="link-inline" href="' + esc(r.uri) + '">Ouvrir dans mon application</a></p>' +
                  '<div class="field"><label class="field-label">Code à 6 chiffres affiché par l’application</label><input class="input mono" id="tf-code" inputmode="numeric" autocomplete="one-time-code" maxlength="8" /></div>';
                next.textContent = 'Activer'; stage = 2;
              } else {
                var r2 = await AG.api('/api/auth?action=2fa-enable', { method: 'POST', body: { code: modal.querySelector('#tf-code').value } });
                close(); recoveryModal(r2.recoveryCodes, load);
              }
            } catch (err) { AG.toast(err.message, 'error'); }
            next.disabled = false;
          });
        }
      });
    }
    load();
  };

  // ==================== CONNEXION : ÉTAPE « CODE » ====================
  // Appelée par l'écran de connexion quand le serveur répond « needs2fa ».
  AG.askLoginCode = function (form) {
    if (form.querySelector('#login-code')) return;
    var btn = form.querySelector('#login-submit');
    btn.insertAdjacentHTML('beforebegin', '<div class="field" id="login-code-field"><label class="field-label" for="login-code">Code de double authentification</label>' +
      '<input class="input mono" id="login-code" inputmode="text" autocomplete="one-time-code" maxlength="16" placeholder="123456" />' +
      '<span class="field-hint">Code à 6 chiffres de ton application, ou un code de secours.</span></div>');
    form.querySelector('#login-code').focus();
  };
})();
