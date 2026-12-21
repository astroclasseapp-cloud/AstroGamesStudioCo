(function () {
  'use strict';

  var AG = window.AG;
  var I = window.AGIcon;

  var COM_STATUS = {
    pending: { label: 'En attente', cls: 'badge badge-amber' },
    approved: { label: 'Validé', cls: 'badge badge-blue' },
    paid: { label: 'Payé', cls: 'badge badge-sage' },
    cancelled: { label: 'Annulé', cls: 'badge badge-crimson' }
  };

  var COM_CATS = {
    recruitment: 'Recrutement dev',
    freelance: 'Prestation / Freelance',
    revshare: 'Partage revenus (RevShare)',
    referral: 'Apport d’affaires'
  };

  var REV_SOURCES = {
    gamepasses: 'Gamepasses',
    dev_products: 'Produits Dev',
    premium: 'Premium Payouts',
    ads: 'Publicités / Immersive',
    sponsorship: 'Sponsorship',
    group_payout: 'Payout / Autre'
  };

  // ==================== COMMISSIONS ====================
  AG.views.openCommissionModal = function (existing) {
    var c = existing && existing.id ? existing : {
      title: '', category: 'recruitment', developerName: '', recruiterName: (AG.state.user && AG.state.user.displayName) || 'Astroclasse',
      gameTitle: '', grossRobux: 0, commissionPercent: 10, commissionRobux: 0, status: 'pending', dueDate: '', paidDate: '', notes: ''
    };
    var isEdit = Boolean(c.id);
    var people = AG.getPeopleSuggestions();
    var games = (AG.state.games || []).map(function (g) { return g.title; });

    AG.openModal({
      title: isEdit ? 'Modifier la commission' : 'Nouvelle commission',
      large: true,
      bodyHtml:
        '<form id="com-form">' +
          '<div class="field"><label class="field-label">Intitulé de la commission *</label><input class="input" id="cm-title" value="' + AG.esc(c.title) + '" placeholder="Ex : Recrutement Scripter Luau — Combat" required /></div>' +
          '<div class="form-row">' +
            '<div class="field"><label class="field-label">Type</label><select class="select" id="cm-cat">' +
              Object.keys(COM_CATS).map(function (k) { return '<option value="' + k + '"' + (c.category === k ? ' selected' : '') + '>' + COM_CATS[k] + '</option>'; }).join('') +
            '</select></div>' +
            '<div class="field"><label class="field-label">Jeu concerné</label><input class="input" id="cm-game" list="cm-games-list" value="' + AG.esc(c.gameTitle) + '" placeholder="Nom du jeu" />' +
              '<datalist id="cm-games-list">' + games.map(function (g) { return '<option value="' + AG.esc(g) + '">'; }).join('') + '</datalist>' +
            '</div>' +
          '</div>' +
          '<div class="form-row">' +
            '<div class="field"><label class="field-label">Développeur recruté / prestataire</label><input class="input" id="cm-dev" list="cm-people" value="' + AG.esc(c.developerName) + '" placeholder="Ex : Scripter Externe" /></div>' +
            '<div class="field"><label class="field-label">Recruteur / bénéficiaire commission</label><input class="input" id="cm-rec" list="cm-people" value="' + AG.esc(c.recruiterName) + '" /></div>' +
          '</div>' +
          '<datalist id="cm-people">' + people.map(function (p) { return '<option value="' + AG.esc(p) + '">'; }).join('') + '</datalist>' +
          '<div class="form-row-3">' +
            '<div class="field"><label class="field-label">Montant contrat (R$)</label><input class="input" id="cm-gross" type="number" min="0" value="' + AG.esc(c.grossRobux) + '" /></div>' +
            '<div class="field"><label class="field-label">Taux commission (%)</label><input class="input" id="cm-pct" type="number" min="0" max="100" step="0.5" value="' + AG.esc(c.commissionPercent) + '" /></div>' +
            '<div class="field"><label class="field-label">Commission calculée (R$)</label><input class="input" id="cm-amt" type="number" min="0" value="' + AG.esc(c.commissionRobux) + '" />' +
              '<span class="field-hint" id="cm-fiat-preview">≈ ' + AG.fmtFiat(c.commissionRobux) + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="form-row-3">' +
            '<div class="field"><label class="field-label">Statut</label><select class="select" id="cm-status">' +
              Object.keys(COM_STATUS).map(function (k) { return '<option value="' + k + '"' + (c.status === k ? ' selected' : '') + '>' + COM_STATUS[k].label + '</option>'; }).join('') +
            '</select></div>' +
            '<div class="field"><label class="field-label">Échéance prévue</label><input class="input" id="cm-due" type="date" value="' + AG.esc(c.dueDate) + '" /></div>' +
            '<div class="field"><label class="field-label">Date de paiement</label><input class="input" id="cm-paid" type="date" value="' + AG.esc(c.paidDate) + '" /></div>' +
          '</div>' +
          '<div class="field"><label class="field-label">Notes / Conditions</label><textarea class="textarea" id="cm-notes" placeholder="Détails de paiement, Group Payout, conditions…">' + AG.esc(c.notes) + '</textarea></div>' +
        '</form>',
      footerHtml:
        (isEdit ? '<button class="btn btn-danger" id="cm-del" style="margin-right:auto;">' + I('trash', 14) + ' Supprimer</button>' : '') +
        '<button class="btn btn-secondary" data-close-modal>Annuler</button>' +
        '<button class="btn btn-primary" id="cm-save">' + (isEdit ? 'Enregistrer' : 'Ajouter la commission') + '</button>',
      onMount: function (modal, close) {
        var grossEl = modal.querySelector('#cm-gross');
        var pctEl = modal.querySelector('#cm-pct');
        var amtEl = modal.querySelector('#cm-amt');
        var fiatEl = modal.querySelector('#cm-fiat-preview');

        var recalc = function () {
          var g = Number(grossEl.value || 0);
          var p = Number(pctEl.value || 0);
          var res = Math.round(g * (p / 100));
          amtEl.value = res;
          fiatEl.textContent = '≈ ' + AG.fmtFiat(res);
        };
        grossEl.addEventListener('input', recalc);
        pctEl.addEventListener('input', recalc);
        amtEl.addEventListener('input', function () {
          fiatEl.textContent = '≈ ' + AG.fmtFiat(Number(amtEl.value || 0));
        });

        modal.querySelector('#cm-save').addEventListener('click', async function () {
          var payload = {
            id: c.id,
            title: modal.querySelector('#cm-title').value.trim(),
            category: modal.querySelector('#cm-cat').value,
            gameTitle: modal.querySelector('#cm-game').value.trim(),
            developerName: modal.querySelector('#cm-dev').value.trim(),
            recruiterName: modal.querySelector('#cm-rec').value.trim(),
            grossRobux: Number(grossEl.value || 0),
            commissionPercent: Number(pctEl.value || 0),
            commissionRobux: Number(amtEl.value || 0),
            status: modal.querySelector('#cm-status').value,
            dueDate: modal.querySelector('#cm-due').value,
            paidDate: modal.querySelector('#cm-paid').value,
            notes: modal.querySelector('#cm-notes').value.trim()
          };
          if (!payload.title) return AG.toast('Le titre est requis.', 'error');
          try {
            if (isEdit) {
              var r = await AG.api('/api/studio?resource=commissions', { method: 'PATCH', body: payload });
              var idx = AG.state.commissions.findIndex(function (x) { return x.id === c.id; });
              if (idx !== -1) AG.state.commissions[idx] = r.item;
              AG.toast('Commission mise à jour.', 'success');
            } else {
              var cr = await AG.api('/api/studio?resource=commissions', { method: 'POST', body: payload });
              AG.state.commissions.unshift(cr.item);
              AG.toast('Commission ajoutée.', 'success');
            }
            close();
            AG.app.renderCurrentView();
          } catch (err) { AG.toast(err.message, 'error'); }
        });

        var del = modal.querySelector('#cm-del');
        if (del) {
          del.addEventListener('click', async function () {
            try {
              await AG.api('/api/studio?resource=commissions&id=' + encodeURIComponent(c.id), { method: 'DELETE' });
              AG.state.commissions = AG.state.commissions.filter(function (x) { return x.id !== c.id; });
              close();
              AG.toast('Commission supprimée.', 'success');
              AG.app.renderCurrentView();
            } catch (err) { AG.toast(err.message, 'error'); }
          });
        }
      }
    });
  };

  AG.views.renderCommissions = function (el) {
    var st = AG.state;
    var items = st.commissions || [];
    var sumBy = function (statusArr) {
      return items.filter(function (c) { return statusArr.indexOf(c.status) !== -1; })
        .reduce(function (a, c) { return a + Number(c.commissionRobux || 0); }, 0);
    };
    var totalPending = sumBy(['pending']);
    var totalApproved = sumBy(['approved']);
    var totalPaid = sumBy(['paid']);
    var totalContracts = items.filter(function (c) { return c.status !== 'cancelled'; })
      .reduce(function (a, c) { return a + Number(c.grossRobux || 0); }, 0);

    var filtered = items.filter(function (c) {
      if (st.commissionFilter !== 'all' && c.status !== st.commissionFilter) return false;
      if (st.commissionSearch) {
        var q = st.commissionSearch.toLowerCase();
        if ((c.title + ' ' + c.developerName + ' ' + c.recruiterName + ' ' + c.gameTitle).toLowerCase().indexOf(q) === -1) return false;
      }
      return true;
    });

    el.innerHTML =
      '<div class="page-header">' +
        '<div><h1 class="page-heading">Commissions & Recrutements</h1><p class="page-sub">Suivez les revenus générés par le recrutement de développeurs et les prestations du studio.</p></div>' +
        '<div class="page-actions">' +
          '<button class="btn btn-secondary" id="com-csv-btn">' + I('download', 14) + ' Export CSV</button>' +
          '<button class="btn btn-primary" id="new-com-btn">' + I('plus', 15) + ' Nouvelle commission</button>' +
        '</div>' +
      '</div>' +
      '<div class="grid-4 mb-4">' +
        '<div class="kpi-card"><div class="kpi-top"><span class="kpi-label">En attente</span><span class="kpi-icon amber">' + I('alert', 16) + '</span></div><div class="kpi-value">' + AG.fmtCompact(totalPending) + ' R$</div><div class="kpi-sub">≈ ' + AG.fmtFiat(totalPending) + '</div></div>' +
        '<div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Validées à payer</span><span class="kpi-icon blue">' + I('check', 16) + '</span></div><div class="kpi-value">' + AG.fmtCompact(totalApproved) + ' R$</div><div class="kpi-sub">≈ ' + AG.fmtFiat(totalApproved) + '</div></div>' +
        '<div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Déjà versées</span><span class="kpi-icon sage">' + I('wallet', 16) + '</span></div><div class="kpi-value">' + AG.fmtCompact(totalPaid) + ' R$</div><div class="kpi-sub">≈ ' + AG.fmtFiat(totalPaid) + '</div></div>' +
        '<div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Volume recruté</span><span class="kpi-icon accent">' + I('users', 16) + '</span></div><div class="kpi-value">' + AG.fmtCompact(totalContracts) + ' R$</div><div class="kpi-sub">Contrats cumulés</div></div>' +
      '</div>' +

      '<div class="card mb-4">' +
        '<div class="card-header"><div><h2 class="card-title">Calculateur rapide de commission & DevEx</h2><div class="card-subtitle">Simulez un split de recrutement avant validation</div></div></div>' +
        '<div class="form-row-3">' +
          '<div class="field" style="margin-bottom:0;"><label class="field-label">Montant du contrat (Robux)</label><input class="input" id="calc-gross" type="number" value="50000" min="0" /></div>' +
          '<div class="field" style="margin-bottom:0;"><label class="field-label">Taux de commission (%)</label><input class="input" id="calc-pct" type="number" value="15" min="0" max="100" step="0.5" /></div>' +
          '<div class="field" style="margin-bottom:0;"><label class="field-label">Résultat estimé</label><div id="calc-out" style="padding:9px 12px;border-radius:8px;background:var(--accent-soft);border:1px solid var(--accent-border);font-weight:600;color:var(--accent);">7 500 R$ ≈ ' + AG.fmtFiat(7500) + '</div></div>' +
        '</div>' +
      '</div>' +

      '<div class="filter-bar">' +
        '<div class="pill-tabs">' +
          '<button class="pill-tab' + (st.commissionFilter === 'all' ? ' active' : '') + '" data-cfilter="all">Toutes (' + items.length + ')</button>' +
          '<button class="pill-tab' + (st.commissionFilter === 'pending' ? ' active' : '') + '" data-cfilter="pending">En attente</button>' +
          '<button class="pill-tab' + (st.commissionFilter === 'approved' ? ' active' : '') + '" data-cfilter="approved">Validées</button>' +
          '<button class="pill-tab' + (st.commissionFilter === 'paid' ? ' active' : '') + '" data-cfilter="paid">Payées</button>' +
        '</div>' +
        '<input class="input" id="com-search-inp" style="max-width:260px;" placeholder="Rechercher dev, recruteur, jeu…" value="' + AG.esc(st.commissionSearch) + '" />' +
      '</div>' +

      '<div class="table-wrap"><table><thead><tr>' +
        '<th>Intitulé & Jeu</th><th>Type</th><th>Dev / Recruteur</th><th class="td-right">Contrat</th><th class="td-right">Commission</th><th>Statut</th><th>Échéance</th><th></th>' +
      '</tr></thead><tbody>' +
      (filtered.length
        ? filtered.map(function (c) {
            var sm = COM_STATUS[c.status] || COM_STATUS.pending;
            return '<tr>' +
              '<td><strong>' + AG.esc(c.title) + '</strong><div class="td-muted" style="font-size:12px;">' + AG.esc(c.gameTitle || 'Studio général') + '</div></td>' +
              '<td><span class="badge">' + AG.esc(COM_CATS[c.category] || c.category) + '</span></td>' +
              '<td><div>' + AG.esc(c.developerName || '—') + '</div><div class="td-muted" style="font-size:11.5px;">Recruteur : ' + AG.esc(c.recruiterName || '—') + '</div></td>' +
              '<td class="td-right mono">' + AG.fmtRobux(c.grossRobux) + '</td>' +
              '<td class="td-right"><strong class="mono">' + AG.fmtRobux(c.commissionRobux) + '</strong><div class="td-muted" style="font-size:11px;">' + AG.esc(c.commissionPercent) + '% • ' + AG.fmtFiat(c.commissionRobux) + '</div></td>' +
              '<td><select class="select" data-quick-com-status="' + AG.esc(c.id) + '" style="padding:4px 8px;font-size:12px;width:auto;">' +
                Object.keys(COM_STATUS).map(function (k) { return '<option value="' + k + '"' + (c.status === k ? ' selected' : '') + '>' + COM_STATUS[k].label + '</option>'; }).join('') +
              '</select></td>' +
              '<td class="td-muted">' + AG.fmtDate(c.paidDate || c.dueDate) + '</td>' +
              '<td class="td-right"><button class="btn-icon" data-edit-com="' + AG.esc(c.id) + '">' + I('edit', 14) + '</button></td>' +
            '</tr>';
          }).join('')
        : '<tr><td colspan="8"><div class="empty-state" style="padding:28px;">Aucune commission pour ce filtre.</div></td></tr>') +
      '</tbody></table></div>';

    var updateCalc = function () {
      var g = Number(document.getElementById('calc-gross').value || 0);
      var p = Number(document.getElementById('calc-pct').value || 0);
      var amt = Math.round(g * (p / 100));
      document.getElementById('calc-out').textContent = AG.fmtRobux(amt) + ' ≈ ' + AG.fmtFiat(amt);
    };
    document.getElementById('calc-gross').addEventListener('input', updateCalc);
    document.getElementById('calc-pct').addEventListener('input', updateCalc);

    document.getElementById('new-com-btn').addEventListener('click', function () { AG.views.openCommissionModal(); });
    document.getElementById('com-csv-btn').addEventListener('click', function () {
      AG.exportCsv('astrogames-commissions.csv',
        ['Titre', 'Type', 'Jeu', 'Développeur', 'Recruteur', 'Contrat R$', 'Taux %', 'Commission R$', 'Valeur DevEx', 'Statut', 'Date'],
        filtered.map(function (c) {
          return [c.title, COM_CATS[c.category] || c.category, c.gameTitle, c.developerName, c.recruiterName, c.grossRobux, c.commissionPercent, c.commissionRobux, AG.fmtFiat(c.commissionRobux), c.status, c.paidDate || c.dueDate || ''];
        })
      );
    });
    el.querySelectorAll('[data-cfilter]').forEach(function (b) {
      b.addEventListener('click', function () { st.commissionFilter = b.getAttribute('data-cfilter'); AG.views.renderCommissions(el); });
    });
    document.getElementById('com-search-inp').addEventListener('input', function (e) { st.commissionSearch = e.target.value; AG.views.renderCommissions(el); });
    el.querySelectorAll('[data-edit-com]').forEach(function (b) {
      b.addEventListener('click', function () {
        var found = st.commissions.find(function (x) { return x.id === b.getAttribute('data-edit-com'); });
        if (found) AG.views.openCommissionModal(found);
      });
    });
    el.querySelectorAll('[data-quick-com-status]').forEach(function (sel) {
      sel.addEventListener('change', async function () {
        var id = sel.getAttribute('data-quick-com-status');
        try {
          var r = await AG.api('/api/studio?resource=commissions', { method: 'PATCH', body: { id: id, status: sel.value } });
          var idx = st.commissions.findIndex(function (x) { return x.id === id; });
          if (idx !== -1) st.commissions[idx] = r.item;
          AG.toast('Statut de commission mis à jour.', 'success');
          AG.views.renderCommissions(el);
        } catch (err) { AG.toast(err.message, 'error'); }
      });
    });
  };

  // ==================== REVENUS STUDIO ====================
  AG.views.openRevenueModal = function (existing) {
    var r = existing && existing.id ? existing : {
      gameTitle: (AG.state.games[0] && AG.state.games[0].title) || '',
      gameId: '', source: 'gamepasses', grossRobux: 0, marketplaceFee: true,
      date: new Date().toISOString().slice(0, 10), notes: ''
    };
    var isEdit = Boolean(r.id);
    var feePct = Math.round(((AG.state.settings && AG.state.settings.marketplaceFeeRate) || 0.30) * 100);
    var gameTitles = (AG.state.games || []).map(function (g) { return g.title; });

    AG.openModal({
      title: isEdit ? 'Modifier un revenu' : 'Ajouter un revenu du studio',
      bodyHtml:
        '<form id="rev-form">' +
          '<div class="form-row">' +
            '<div class="field"><label class="field-label">Jeu Roblox</label><input class="input" id="rv-game" list="rv-games" value="' + AG.esc(r.gameTitle) + '" placeholder="Nom de votre jeu" required />' +
              '<datalist id="rv-games">' + gameTitles.map(function (t) { return '<option value="' + AG.esc(t) + '">'; }).join('') + '</datalist>' +
            '</div>' +
            '<div class="field"><label class="field-label">Source</label><select class="select" id="rv-src">' +
              Object.keys(REV_SOURCES).map(function (k) { return '<option value="' + k + '"' + (r.source === k ? ' selected' : '') + '>' + REV_SOURCES[k] + '</option>'; }).join('') +
            '</select></div>' +
          '</div>' +
          '<div class="form-row">' +
            '<div class="field"><label class="field-label">Montant brut (Robux)</label><input class="input" id="rv-gross" type="number" min="1" value="' + AG.esc(r.grossRobux) + '" required /></div>' +
            '<div class="field"><label class="field-label">Date</label><input class="input" id="rv-date" type="date" value="' + AG.esc(r.date) + '" /></div>' +
          '</div>' +
          '<div class="field"><label class="checkbox-row"><input type="checkbox" id="rv-fee"' + (r.marketplaceFee !== false ? ' checked' : '') + ' /> Appliquer la taxe Marketplace Roblox (-' + feePct + '%)</label>' +
            '<div class="field-hint" id="rv-net-preview"></div>' +
          '</div>' +
          '<div class="field"><label class="field-label">Notes</label><textarea class="textarea" id="rv-notes" placeholder="Ex : Mise à jour week-end, événement spécial…">' + AG.esc(r.notes) + '</textarea></div>' +
        '</form>',
      footerHtml:
        (isEdit ? '<button class="btn btn-danger" id="rv-del" style="margin-right:auto;">' + I('trash', 14) + ' Supprimer</button>' : '') +
        '<button class="btn btn-secondary" data-close-modal>Annuler</button>' +
        '<button class="btn btn-primary" id="rv-save">' + (isEdit ? 'Enregistrer' : 'Ajouter le revenu') + '</button>',
      onMount: function (modal, close) {
        var gEl = modal.querySelector('#rv-gross');
        var fEl = modal.querySelector('#rv-fee');
        var pEl = modal.querySelector('#rv-net-preview');
        var update = function () {
          var g = Number(gEl.value || 0);
          var net = fEl.checked ? Math.round(g * (1 - feePct / 100)) : g;
          pEl.textContent = 'Net studio : ' + AG.fmtRobux(net) + ' ≈ ' + AG.fmtFiat(net) + ' (DevEx)';
        };
        gEl.addEventListener('input', update);
        fEl.addEventListener('change', update);
        update();

        modal.querySelector('#rv-save').addEventListener('click', async function () {
          var payload = {
            id: r.id,
            gameTitle: modal.querySelector('#rv-game').value.trim() || 'Studio général',
            source: modal.querySelector('#rv-src').value,
            grossRobux: Number(gEl.value || 0),
            marketplaceFee: fEl.checked,
            date: modal.querySelector('#rv-date').value,
            notes: modal.querySelector('#rv-notes').value.trim()
          };
          if (payload.grossRobux <= 0) return AG.toast('Montant invalide.', 'error');
          try {
            if (isEdit) {
              var res = await AG.api('/api/studio?resource=revenues', { method: 'PATCH', body: payload });
              var idx = AG.state.revenues.findIndex(function (x) { return x.id === r.id; });
              if (idx !== -1) AG.state.revenues[idx] = res.item;
              AG.toast('Revenu mis à jour.', 'success');
            } else {
              var cr = await AG.api('/api/studio?resource=revenues', { method: 'POST', body: payload });
              AG.state.revenues.unshift(cr.item);
              AG.toast('Revenu ajouté au registre.', 'success');
            }
            close();
            AG.app.renderCurrentView();
          } catch (err) { AG.toast(err.message, 'error'); }
        });

        var del = modal.querySelector('#rv-del');
        if (del) {
          del.addEventListener('click', async function () {
            try {
              await AG.api('/api/studio?resource=revenues&id=' + encodeURIComponent(r.id), { method: 'DELETE' });
              AG.state.revenues = AG.state.revenues.filter(function (x) { return x.id !== r.id; });
              close();
              AG.toast('Entrée supprimée.', 'success');
              AG.app.renderCurrentView();
            } catch (err) { AG.toast(err.message, 'error'); }
          });
        }
      }
    });
  };

  AG.views.renderRevenues = function (el) {
    var st = AG.state;
    var items = st.revenues || [];
    var totalGross = items.reduce(function (a, r) { return a + Number(r.grossRobux || 0); }, 0);
    var totalNet = items.reduce(function (a, r) { return a + Number(r.netRobux || 0); }, 0);
    var thisMonth = new Date().toISOString().slice(0, 7);
    var monthNet = items.filter(function (r) { return String(r.date || '').slice(0, 7) === thisMonth; })
      .reduce(function (a, r) { return a + Number(r.netRobux || 0); }, 0);

    var byGame = {};
    items.forEach(function (r) {
      var k = r.gameTitle || 'Studio général';
      byGame[k] = (byGame[k] || 0) + Number(r.netRobux || 0);
    });
    var gameBars = Object.keys(byGame).map(function (k, idx) {
      var colors = ['var(--accent)', 'var(--sage)', 'var(--blue)', 'var(--amber)'];
      return { label: k, value: byGame[k], color: colors[idx % colors.length] };
    }).sort(function (a, b) { return b.value - a.value; });

    var filtered = items.filter(function (r) {
      if (st.revenueSourceFilter !== 'all' && r.source !== st.revenueSourceFilter) return false;
      if (st.revenueSearch) {
        var q = st.revenueSearch.toLowerCase();
        if ((r.gameTitle + ' ' + r.notes + ' ' + (REV_SOURCES[r.source] || '')).toLowerCase().indexOf(q) === -1) return false;
      }
      return true;
    }).sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });

    el.innerHTML =
      '<div class="page-header">' +
        '<div><h1 class="page-heading">Revenus du Studio</h1><p class="page-sub">Comptabilité Robux, conversion DevEx automatique (' + AG.esc(st.settings.currency) + ') et répartition par jeu.</p></div>' +
        '<div class="page-actions">' +
          '<button class="btn btn-secondary" id="rev-csv-btn">' + I('download', 14) + ' Export CSV</button>' +
          '<button class="btn btn-primary" id="new-rev-btn">' + I('plus', 15) + ' Ajouter un revenu</button>' +
        '</div>' +
      '</div>' +
      '<div class="grid-4 mb-4">' +
        '<div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Total net studio</span><span class="kpi-icon sage">' + I('trending', 16) + '</span></div><div class="kpi-value">' + AG.fmtCompact(totalNet) + ' R$</div><div class="kpi-sub">≈ ' + AG.fmtFiat(totalNet) + '</div></div>' +
        '<div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Total brut</span><span class="kpi-icon accent">' + I('robux', 16) + '</span></div><div class="kpi-value">' + AG.fmtCompact(totalGross) + ' R$</div><div class="kpi-sub">Avant frais marketplace</div></div>' +
        '<div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Mois en cours</span><span class="kpi-icon blue">' + I('calendar', 16) + '</span></div><div class="kpi-value">' + AG.fmtCompact(monthNet) + ' R$</div><div class="kpi-sub">≈ ' + AG.fmtFiat(monthNet) + '</div></div>' +
        '<div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Fonds du groupe live</span><span class="kpi-icon amber">' + I('shield', 16) + '</span></div><div class="kpi-value" id="live-group-funds-val">—</div><div class="kpi-sub">' + (st.robloxCookieConfigured ? '<a href="#" id="fetch-funds-btn">Charger via API Roblox</a>' : 'Optionnel : ROBLOX_COOKIE') + '</div></div>' +
      '</div>' +

      '<div class="grid-asymmetric mb-4">' +
        '<div class="card"><div class="card-header"><div><h2 class="card-title">Tendance mensuelle</h2><div class="card-subtitle">Revenus nets vs commissions</div></div></div>' + AG.renderAreaChartSvg(AG.buildMonthlySeries(6)) + '</div>' +
        '<div class="card"><div class="card-header"><div><h2 class="card-title">Répartition par jeu</h2><div class="card-subtitle">Cumul net en Robux</div></div></div>' + AG.renderBarChartHtml(gameBars) + '</div>' +
      '</div>' +

      '<div class="filter-bar">' +
        '<select class="select" id="rev-src-filter" style="width:auto;min-width:180px;">' +
          '<option value="all">Toutes les sources</option>' +
          Object.keys(REV_SOURCES).map(function (k) { return '<option value="' + k + '"' + (st.revenueSourceFilter === k ? ' selected' : '') + '>' + REV_SOURCES[k] + '</option>'; }).join('') +
        '</select>' +
        '<input class="input" id="rev-search-inp" style="max-width:250px;" placeholder="Filtrer par jeu ou note…" value="' + AG.esc(st.revenueSearch) + '" />' +
      '</div>' +

      '<div class="table-wrap"><table><thead><tr>' +
        '<th>Date</th><th>Jeu</th><th>Source</th><th class="td-right">Brut</th><th class="td-right">Net studio</th><th class="td-right">Équivalent DevEx</th><th>Notes</th><th></th>' +
      '</tr></thead><tbody>' +
      (filtered.length
        ? filtered.map(function (r) {
            return '<tr>' +
              '<td class="td-muted">' + AG.fmtDate(r.date) + '</td>' +
              '<td><strong>' + AG.esc(r.gameTitle) + '</strong></td>' +
              '<td><span class="badge">' + AG.esc(REV_SOURCES[r.source] || r.source) + '</span></td>' +
              '<td class="td-right mono td-muted">' + AG.fmtRobux(r.grossRobux) + '</td>' +
              '<td class="td-right"><strong class="mono">' + AG.fmtRobux(r.netRobux) + '</strong></td>' +
              '<td class="td-right">' + AG.fmtFiat(r.netRobux) + '</td>' +
              '<td class="td-muted" style="max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + AG.esc(r.notes || '—') + '</td>' +
              '<td class="td-right"><button class="btn-icon" data-edit-rev="' + AG.esc(r.id) + '">' + I('edit', 14) + '</button></td>' +
            '</tr>';
          }).join('')
        : '<tr><td colspan="8"><div class="empty-state" style="padding:26px;">Aucun revenu enregistré.</div></td></tr>') +
      '</tbody></table></div>';

    document.getElementById('new-rev-btn').addEventListener('click', function () { AG.views.openRevenueModal(); });
    document.getElementById('rev-csv-btn').addEventListener('click', function () {
      AG.exportCsv('astrogames-revenus.csv',
        ['Date', 'Jeu', 'Source', 'Brut R$', 'Taxe 30%', 'Net R$', 'Valeur DevEx', 'Notes'],
        filtered.map(function (r) {
          return [r.date, r.gameTitle, REV_SOURCES[r.source] || r.source, r.grossRobux, r.marketplaceFee ? 'Oui' : 'Non', r.netRobux, AG.fmtFiat(r.netRobux), r.notes || ''];
        })
      );
    });
    document.getElementById('rev-src-filter').addEventListener('change', function (e) { st.revenueSourceFilter = e.target.value; AG.views.renderRevenues(el); });
    document.getElementById('rev-search-inp').addEventListener('input', function (e) { st.revenueSearch = e.target.value; AG.views.renderRevenues(el); });
    el.querySelectorAll('[data-edit-rev]').forEach(function (b) {
      b.addEventListener('click', function () {
        var found = st.revenues.find(function (x) { return x.id === b.getAttribute('data-edit-rev'); });
        if (found) AG.views.openRevenueModal(found);
      });
    });

    var fundsBtn = document.getElementById('fetch-funds-btn');
    if (fundsBtn) {
      fundsBtn.addEventListener('click', async function (e) {
        e.preventDefault();
        var gid = st.settings.defaultGroupId;
        if (!gid) return AG.toast('Renseignez d’abord le Group ID dans Paramètres.', 'error');
        try {
          var res = await AG.api('/api/roblox?action=group-funds&groupId=' + encodeURIComponent(gid));
          if (res.configured && res.data && res.data.robux !== undefined) {
            document.getElementById('live-group-funds-val').textContent = AG.fmtRobux(res.data.robux);
            AG.toast('Solde du groupe actualisé.', 'success');
          } else {
            AG.toast(res.message || 'Cookie non configuré.', 'info');
          }
        } catch (err) { AG.toast(err.message, 'error'); }
      });
    }
  };
})();
