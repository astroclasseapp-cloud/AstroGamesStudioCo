(function () {
  'use strict';

  // Outils « business » du fondateur : clients, devis & factures (impression PDF, relances), calcul des paies.
  // S'appuie sur le rendu générique des registres (views-adm.js) et sur l'API v2 (api/_lib/routes-biz.js).

  var AG = window.AG;
  var I = window.AGIcon;
  var esc = AG.esc;
  var V = AG.views;
  var A = AG.adm;
  var spinner = A.spinner, errorState = A.errorState, alive = A.alive, badge = A.badge, kpi = A.kpi, header = A.header, fmtMoney = A.fmtMoney;
  var CUR = { ROBUX: 'Robux (R$)', EUR: 'Euro (€)', USD: 'Dollar ($)' };

  var BIZ = { profile: null };

  function getProfile() {
    if (BIZ.profile) return Promise.resolve(BIZ.profile);
    return AG.v2('profile').then(function (r) { BIZ.profile = r.profile; return r.profile; });
  }
  A.invalidateProfile = function () { BIZ.profile = null; };

  function num(v) { var n = Number(String(v).replace(',', '.')); return isFinite(n) ? n : 0; }
  function r2(n) { return Math.round((n + 1e-9) * 100) / 100; }
  function frDate(d) { return d ? String(d).split('-').reverse().join('/') : ''; }
  function daysSince(d) { return Math.floor((Date.now() - Date.parse(d + 'T12:00:00')) / 86400000); }

  function totalsHtml(totals) {
    var keys = Object.keys(totals || {});
    if (!keys.length) return '<span class="td-muted">Aucun paiement</span>';
    return keys.map(function (c) {
      var t = totals[c];
      return '<div><strong>' + esc(fmtMoney(t.receivedNet, c)) + '</strong> <span class="td-muted">encaissé net' + (t.toCollect ? ' · ' + esc(fmtMoney(t.toCollect, c)) + ' à encaisser' : '') + (t.invoiceLate ? ' · <span style="color:var(--crimson);">' + esc(fmtMoney(t.invoiceLate, c)) + ' de facture en retard</span>' : '') + '</span></div>';
    }).join('');
  }

  // ==================== RELANCES ====================

  A.openReminder = function (d) {
    var amount = fmtMoney(d.amount, d.currency);
    var what = d.number ? 'la facture ' + d.number + ' (' + amount + ')' : 'le solde de ' + amount;
    var mission = d.title ? ' pour « ' + d.title + ' »' : '';
    var due = d.dueDate ? frDate(d.dueDate) : '';
    var late = d.dueDate ? daysSince(d.dueDate) : 0;
    var name = d.client || '';
    var tones = [
      { id: 'soft', label: 'Courtois', text: 'Bonjour ' + name + ',\n\nJ’espère que tout va bien ! Petit rappel amical : ' + what + mission + (due ? ' était à régler le ' + due : ' est en attente de règlement') + '. Pourrais-tu me confirmer la date de paiement ?\n\nMerci beaucoup et bonne journée !' },
      { id: 'firm', label: 'Ferme', text: 'Bonjour ' + name + ',\n\nSauf erreur de ma part, ' + what + mission + ' reste impayé' + (late > 0 ? 'e, ' + late + ' jour(s) après l’échéance' + (due ? ' du ' + due : '') : '') + '. Merci de procéder au règlement sous 7 jours, ou de me prévenir si un problème bloque le paiement.\n\nCordialement' },
      { id: 'last', label: 'Dernier avis', text: 'Bonjour ' + name + ',\n\nMalgré mes précédents messages, ' + what + mission + ' n’a toujours pas été réglé' + (due ? ' (échéance du ' + due + ')' : '') + '. Sans règlement sous 72 heures, je serai contraint de suspendre la suite de la mission.\n\nMerci de régulariser rapidement.\n\nCordialement' }
    ];
    var cur = late > 30 ? 2 : late > 7 ? 1 : 0;
    AG.openModal({
      title: 'Relance de paiement — ' + (name || 'client'),
      large: true,
      bodyHtml: '<p class="page-sub" style="margin-bottom:10px;">Choisis le ton, ajuste le texte puis copie-le pour l’envoyer par Discord, e-mail ou message privé. Rien n’est envoyé automatiquement.</p>' +
        '<div class="pill-tabs mb-3" id="rm-tones">' + tones.map(function (t, i) { return '<button class="pill-tab' + (i === cur ? ' active' : '') + '" data-i="' + i + '">' + esc(t.label) + '</button>'; }).join('') + '</div>' +
        '<textarea class="textarea" id="rm-text" rows="10"></textarea>' +
        (d.contact ? '<div class="card-subtitle" style="margin-top:8px;">Contact enregistré : ' + esc(d.contact) + '</div>' : ''),
      footerHtml: '<button class="btn btn-secondary" data-close-modal>Fermer</button>' +
        (d.invoiceId ? '<button class="btn btn-secondary" id="rm-log" title="Compte une relance de plus sur la facture">' + I('check', 13) + ' J’ai relancé</button>' : '') +
        '<button class="btn btn-primary" id="rm-copy">' + I('copy', 14) + ' Copier le message</button>',
      onMount: function (modal, close) {
        var ta = modal.querySelector('#rm-text');
        var pick = function (i) {
          cur = i; ta.value = tones[i].text;
          modal.querySelectorAll('#rm-tones [data-i]').forEach(function (b) { b.classList.toggle('active', Number(b.getAttribute('data-i')) === i); });
        };
        pick(cur);
        modal.querySelectorAll('#rm-tones [data-i]').forEach(function (b) { b.addEventListener('click', function () { pick(Number(b.getAttribute('data-i'))); }); });
        modal.querySelector('#rm-copy').addEventListener('click', function () { AG.copyText(ta.value); });
        var log = modal.querySelector('#rm-log');
        if (log) log.addEventListener('click', async function () {
          try { await AG.v2('adm_invoices/remind', { method: 'POST', body: { id: d.invoiceId } }); AG.toast('Relance enregistrée sur la facture.', 'success'); close(); if (d.done) d.done(); }
          catch (e) { AG.toast(e.message, 'error'); }
        });
      }
    });
  };

  // ==================== CLIENTS ====================

  function openClientSheet(name, refresh) {
    AG.openModal({
      title: 'Fiche client — ' + name,
      large: true,
      bodyHtml: '<div id="cs-body">' + spinner() + '</div>',
      footerHtml: '<button class="btn btn-secondary" data-close-modal>Fermer</button><button class="btn btn-primary" id="cs-edit" style="display:none;">' + I('edit', 13) + ' Modifier la fiche</button>',
      onMount: function (modal, close) {
        AG.v2('adm_clients/sheet', { params: { name: name } }).then(function (r) {
          var sh = r.sheet, rec = sh.record;
          var rows = function (list, fn, empty) { return list.length ? list.map(fn).join('') : '<div class="td-muted" style="padding:8px 0;">' + empty + '</div>'; };
          modal.querySelector('#cs-body').innerHTML =
            '<div class="card mb-3"><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:8px;">' +
              (rec ? '<span class="badge">' + esc(rec.status === 'active' ? 'Client actif' : rec.status === 'prospect' ? 'Prospect' : rec.status === 'vip' ? 'VIP' : 'Inactif') + '</span>' : badge('amber', 'Pas encore de fiche')) +
              (rec && rec.channel ? '<span class="td-muted">Canal : ' + esc(rec.channel) + '</span>' : '') +
              (rec && rec.contact ? '<span class="td-muted">Contact : ' + esc(rec.contact) + '</span>' : '') +
              (rec && rec.email ? '<span class="td-muted">' + esc(rec.email) + '</span>' : '') + '</div>' +
              (rec && rec.address ? '<div class="card-subtitle" style="white-space:pre-line;">' + esc(rec.address) + '</div>' : '') +
              (rec && rec.notes ? '<div style="margin-top:8px;white-space:pre-line;">' + esc(rec.notes) + '</div>' : '') +
              (!rec ? '<div class="card-subtitle">Ce client apparaît dans tes commissions ou factures. Crée sa fiche pour y noter son contact et son adresse de facturation.</div>' : '') +
            '</div>' +
            '<div class="card mb-3"><div class="card-title" style="margin-bottom:8px;">Totaux</div>' + totalsHtml(sh.totals) + '</div>' +
            '<div class="grid-2"><div class="card"><div class="card-title" style="margin-bottom:6px;">Commissions (' + sh.commissions.length + ')</div>' +
              rows(sh.commissions, function (c) {
                return '<div class="dl-row"><div class="alert-body"><strong>' + esc(c.title) + '</strong><span>' + esc(c.status) + (c.dueDate ? ' · échéance ' + esc(frDate(c.dueDate)) : '') + '</span></div><strong>' + esc(fmtMoney(c.amount, c.currency)) + '</strong></div>';
              }, 'Aucune commission.') + '</div>' +
            '<div class="card"><div class="card-title" style="margin-bottom:6px;">Devis & factures (' + sh.invoices.length + ')</div>' +
              rows(sh.invoices, function (i) {
                return '<div class="dl-row"><div class="alert-body"><strong>' + esc(i.number) + '</strong><span>' + (i.kind === 'quote' ? 'Devis' : 'Facture') + ' · ' + esc(i.status) + (i.isLate ? ' · en retard' : '') + '</span></div><strong>' + esc(fmtMoney(i.total, i.currency)) + '</strong></div>';
              }, 'Aucun document.') + '</div></div>';
          var eb = modal.querySelector('#cs-edit');
          eb.style.display = '';
          eb.textContent = rec ? 'Modifier la fiche' : 'Créer la fiche';
          eb.addEventListener('click', function () { close(); A.openFormByName('adm_clients', rec || { name: name, status: 'active' }, refresh); });
        }).catch(function (e) { modal.querySelector('#cs-body').innerHTML = errorState(e); });
      }
    });
  }

  V.renderAdmClients = function (el) {
    var route = AG.state.route;
    var slot = null;
    var api = null;
    function load() {
      return AG.v2('adm_clients/overview').then(function (r) {
        if (!slot || !alive(el, route)) return;
        var list = r.clients;
        slot.innerHTML =
          (r.unregistered ? '<div class="callout callout-accent mb-3" style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">' + I('userPlus', 16) +
            '<div style="flex:1;min-width:220px;"><strong>' + r.unregistered + ' client(s) sans fiche.</strong> Ils apparaissent dans tes commissions ou factures.</div>' +
            '<button class="btn btn-primary btn-sm" id="cl-sync">Créer les fiches automatiquement</button></div>' : '') +
          (list.length ? '<div class="card mb-4"><div class="card-header"><div><div class="card-title">Vue d’ensemble des clients</div><div class="card-subtitle">Clique sur un client pour ouvrir sa fiche complète.</div></div></div>' +
            '<div class="table-wrap"><table><thead><tr><th>Client</th><th>Missions</th><th>Documents</th><th>Encaissé / à encaisser</th><th>Dernière activité</th></tr></thead><tbody>' +
            list.map(function (c) {
              return '<tr data-cl="' + esc(c.name) + '" style="cursor:pointer;"><td><strong>' + esc(c.name) + '</strong> ' + (c.id ? '' : badge('amber', 'sans fiche')) + '</td><td>' + c.commissions + (c.openCommissions ? ' <span class="td-muted">(' + c.openCommissions + ' en cours)</span>' : '') + '</td><td>' + c.invoices + '</td><td>' + totalsHtml(c.totals) + '</td><td>' + esc(c.lastActivity ? AG.fmtRelative(c.lastActivity) : '—') + '</td></tr>';
            }).join('') + '</tbody></table></div></div>' : '');
        slot.querySelectorAll('[data-cl]').forEach(function (tr) { tr.addEventListener('click', function () { openClientSheet(tr.getAttribute('data-cl'), function () { if (api) api.refresh(); load(); }); }); });
        var sync = slot.querySelector('#cl-sync');
        if (sync) sync.addEventListener('click', async function () {
          sync.disabled = true;
          try { var s = await AG.v2('adm_clients/sync', { method: 'POST', body: {} }); AG.toast(s.created + ' fiche(s) créée(s).', 'success'); if (api) await api.refresh(); load(); } catch (e) { AG.toast(e.message, 'error'); sync.disabled = false; }
        });
      }).catch(function (err) { if (slot && alive(el, route)) slot.innerHTML = errorState(err); });
    }
    return V.renderAdmCollection(el, 'adm_clients', {
      onMount: function (s) { slot = s; slot.innerHTML = spinner(); load(); },
      onChange: load,
      onReady: function (a) { api = a; },
      openItem: function (it, refresh) {
        if (it) openClientSheet(it.name, function () { refresh(); load(); });
        else A.openForm(api.def, null, function () { refresh(); load(); });
      }
    });
  };

  // ==================== DEVIS & FACTURES ====================

  function lineRow(l) {
    l = l || { description: '', qty: 1, unitPrice: 0 };
    return '<div class="inv-line"><input class="input" data-f="description" maxlength="200" placeholder="Description de la prestation" value="' + esc(l.description) + '" />' +
      '<input class="input" data-f="qty" type="number" min="0" step="0.01" value="' + esc(l.qty) + '" aria-label="Quantité" />' +
      '<input class="input" data-f="unitPrice" type="number" min="0" step="0.01" value="' + esc(l.unitPrice) + '" aria-label="Prix unitaire" />' +
      '<span class="inv-line-total mono">0</span>' +
      '<button type="button" class="btn-icon inv-rm" aria-label="Retirer la ligne">' + I('close', 14) + '</button></div>';
  }

  function openInvoiceEditor(item, done) {
    var isEdit = Boolean(item && item.id);
    Promise.all([getProfile().catch(function () { return {}; }), AG.adm.loadMeta(), AG.v2('adm_clients/overview').catch(function () { return { clients: [] }; })]).then(function (res) {
      var prof = res[0] || {};
      var def = res[1].collections.adm_invoices;
      var clients = (res[2].clients || []).map(function (c) { return c.name; });
      var today = A.todayStr();
      var it = isEdit ? item : {
        kind: 'invoice', number: '', client: '', clientAddress: '', status: 'draft', currency: prof.defaultCurrency || 'EUR',
        issueDate: today, dueDate: A.addDays(Number(prof.dueDays) || 30), paidDate: '', lines: [{ description: '', qty: 1, unitPrice: 0 }], taxRate: prof.defaultTaxRate || 0, notes: '', commissionId: ''
      };
      var opt = function (key, val) {
        var f = A.fieldOf(def, key);
        return (f.options || []).map(function (o) { return '<option value="' + esc(o[0]) + '"' + (val === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('');
      };
      AG.openModal({
        title: isEdit ? (it.kind === 'quote' ? 'Devis ' : 'Facture ') + it.number : 'Nouveau document',
        large: true,
        bodyHtml: '<form id="inv-form" novalidate>' +
          '<div class="form-row"><div class="field"><label class="field-label">Type</label><select class="select" id="iv-kind">' + opt('kind', it.kind) + '</select></div>' +
          '<div class="field"><label class="field-label">Numéro</label><input class="input mono" id="iv-number" maxlength="30" placeholder="Automatique (F-AAAA-001)" value="' + esc(it.number) + '" /></div></div>' +
          '<div class="form-row"><div class="field"><label class="field-label">Client <span style="color:var(--crimson);">*</span></label><input class="input" id="iv-client" list="iv-clients" maxlength="120" value="' + esc(it.client) + '" /><datalist id="iv-clients">' + clients.map(function (c) { return '<option value="' + esc(c) + '"></option>'; }).join('') + '</datalist></div>' +
          '<div class="field"><label class="field-label">Statut</label><select class="select" id="iv-status">' + opt('status', it.status) + '</select></div></div>' +
          '<div class="field"><label class="field-label">Adresse de facturation du client</label><textarea class="textarea" id="iv-addr" rows="2" maxlength="400">' + esc(it.clientAddress) + '</textarea></div>' +
          '<div class="form-row"><div class="field"><label class="field-label">Monnaie</label><select class="select" id="iv-cur">' + opt('currency', it.currency) + '</select></div>' +
          '<div class="field"><label class="field-label">Taxe (%)</label><input class="input" id="iv-tax" type="number" min="0" max="100" step="0.1" value="' + esc(it.taxRate) + '" /></div></div>' +
          '<div class="form-row"><div class="field"><label class="field-label">Date d’émission</label><input class="input" id="iv-issue" type="date" value="' + esc(it.issueDate) + '" /></div>' +
          '<div class="field"><label class="field-label" id="iv-due-l">Échéance</label><input class="input" id="iv-due" type="date" value="' + esc(it.dueDate) + '" /></div></div>' +
          '<div class="field" id="iv-paid-w"><label class="field-label">Date de paiement</label><input class="input" id="iv-paid" type="date" value="' + esc(it.paidDate) + '" /></div>' +
          '<div class="field"><label class="field-label">Lignes</label><div class="inv-head"><span>Description</span><span>Qté</span><span>Prix unitaire</span><span>Total</span><span></span></div><div id="iv-lines">' + (it.lines || []).map(lineRow).join('') + '</div>' +
          '<button type="button" class="btn btn-secondary btn-sm" id="iv-add" style="align-self:flex-start;">' + I('plus', 12) + ' Ajouter une ligne</button></div>' +
          '<div class="inv-totals" id="iv-totals"></div>' +
          '<div class="field"><label class="field-label">Notes visibles sur le document</label><textarea class="textarea" id="iv-notes" rows="3" maxlength="2000">' + esc(it.notes) + '</textarea></div>' +
          '<div id="iv-err" class="callout callout-amber" style="display:none;"></div></form>',
        footerHtml: (isEdit ? '<button class="btn btn-danger" id="iv-del" style="margin-right:auto;">' + I('trash', 14) + '</button>' : '') +
          (isEdit ? '<button class="btn btn-secondary" id="iv-print" title="Enregistre puis ouvre la version imprimable (PDF)">' + I('download', 13) + ' PDF / imprimer</button>' : '') +
          (isEdit && it.kind === 'invoice' && it.status !== 'paid' && it.status !== 'cancelled' ? '<button class="btn btn-secondary" id="iv-remind">' + I('chat', 13) + ' Relancer</button><button class="btn btn-secondary" id="iv-paid-btn">' + I('check', 13) + ' Marquer payée</button>' : '') +
          (isEdit && it.kind === 'quote' ? '<button class="btn btn-secondary" id="iv-convert">' + I('note', 13) + ' Transformer en facture</button>' : '') +
          '<button class="btn btn-secondary" data-close-modal>Annuler</button><button class="btn btn-primary" id="iv-save">' + (isEdit ? 'Enregistrer' : 'Créer') + '</button>',
        onMount: function (modal, close) {
          var form = modal.querySelector('#inv-form');
          var linesEl = modal.querySelector('#iv-lines');
          var q = function (id) { return modal.querySelector(id); };
          function readLines() {
            return Array.prototype.map.call(linesEl.querySelectorAll('.inv-line'), function (row) {
              return { description: row.querySelector('[data-f="description"]').value.trim(), qty: num(row.querySelector('[data-f="qty"]').value), unitPrice: num(row.querySelector('[data-f="unitPrice"]').value) };
            });
          }
          function recalc() {
            var cur = q('#iv-cur').value;
            var sub = 0;
            linesEl.querySelectorAll('.inv-line').forEach(function (row) {
              var t = r2(num(row.querySelector('[data-f="qty"]').value) * num(row.querySelector('[data-f="unitPrice"]').value));
              sub += t;
              row.querySelector('.inv-line-total').textContent = fmtMoney(t, cur);
            });
            sub = r2(sub);
            var tax = r2(sub * num(q('#iv-tax').value) / 100);
            q('#iv-totals').innerHTML = '<div><span>Sous-total</span><strong>' + esc(fmtMoney(sub, cur)) + '</strong></div>' +
              (tax ? '<div><span>Taxe</span><strong>' + esc(fmtMoney(tax, cur)) + '</strong></div>' : '') +
              '<div class="inv-grand"><span>Total</span><strong>' + esc(fmtMoney(r2(sub + tax), cur)) + '</strong></div>';
          }
          function wireRows() {
            linesEl.querySelectorAll('.inv-line').forEach(function (row) {
              row.querySelectorAll('input').forEach(function (i) { i.oninput = recalc; });
              row.querySelector('.inv-rm').onclick = function () { row.remove(); recalc(); };
            });
          }
          function syncKind() {
            var quote = q('#iv-kind').value === 'quote';
            q('#iv-due-l').textContent = quote ? 'Valable jusqu’au' : 'Échéance';
            q('#iv-paid-w').style.display = quote ? 'none' : '';
          }
          q('#iv-add').addEventListener('click', function () { linesEl.insertAdjacentHTML('beforeend', lineRow(null)); wireRows(); recalc(); linesEl.lastElementChild.querySelector('input').focus(); });
          q('#iv-kind').addEventListener('change', syncKind);
          q('#iv-cur').addEventListener('change', recalc);
          q('#iv-tax').addEventListener('input', recalc);
          q('#iv-status').addEventListener('change', function () { if (q('#iv-status').value === 'paid' && !q('#iv-paid').value) q('#iv-paid').value = today; });
          wireRows(); recalc(); syncKind();

          function body() {
            return { kind: q('#iv-kind').value, number: q('#iv-number').value.trim(), client: q('#iv-client').value.trim(), clientAddress: q('#iv-addr').value.trim(), status: q('#iv-status').value, currency: q('#iv-cur').value,
              issueDate: q('#iv-issue').value, dueDate: q('#iv-due').value, paidDate: q('#iv-paid').value, taxRate: num(q('#iv-tax').value), lines: readLines(), notes: q('#iv-notes').value.trim(), commissionId: it.commissionId || '' };
          }
          async function save(keepOpen) {
            var err = q('#iv-err'); err.style.display = 'none';
            var btn = q('#iv-save'); btn.disabled = true;
            try {
              var r = await AG.v2(isEdit ? 'adm_invoices/' + it.id : 'adm_invoices', { method: isEdit ? 'PATCH' : 'POST', body: body() });
              if (!keepOpen) { close(); AG.toast(isEdit ? 'Document enregistré.' : 'Document ' + r.item.number + ' créé.', 'success'); }
              if (done) await done();
              return r.item;
            } catch (e) { btn.disabled = false; err.textContent = e.message; err.style.display = 'flex'; return null; }
          }
          q('#iv-save').addEventListener('click', function () { save(false); });
          form.addEventListener('submit', function (e) { e.preventDefault(); save(false); });
          var del = q('#iv-del');
          if (del) del.addEventListener('click', function () {
            close();
            A.confirmModal('Supprimer ' + it.number + ' ?', 'Le document sera définitivement supprimé. Pour garder une trace, passe-le plutôt en « annulé ».', 'Supprimer', true, async function () {
              await AG.v2('adm_invoices/' + it.id, { method: 'DELETE' }); AG.toast('Supprimé.', 'success'); if (done) await done();
            });
          });
          var pr = q('#iv-print');
          if (pr) pr.addEventListener('click', async function () {
            var saved = await save(true);
            if (saved) window.open('/api/v2?route=adm_invoices/render&id=' + encodeURIComponent(it.id) + '&print=1', '_blank', 'noopener');
            q('#iv-save').disabled = false;
          });
          var rem = q('#iv-remind');
          if (rem) rem.addEventListener('click', function () {
            var curNow = q('#iv-cur').value;
            var amount = body().lines.reduce(function (s, l) { return s + l.qty * l.unitPrice; }, 0);
            amount = r2(amount + amount * num(q('#iv-tax').value) / 100);
            close();
            A.openReminder({ client: it.client, number: it.number, amount: amount, currency: curNow, dueDate: it.dueDate, invoiceId: it.id, done: done });
          });
          var pb = q('#iv-paid-btn');
          if (pb) pb.addEventListener('click', function () {
            close();
            A.confirmModal('Marquer ' + it.number + ' comme payée ?', 'La facture passe à « payée » avec la date du jour.' + (it.commissionId ? ' La commission liée sera aussi marquée comme payée.' : '') + ' Une alerte Discord est envoyée si elle est configurée.', 'Marquer payée', false, async function () {
              await AG.v2('adm_invoices/mark-paid', { method: 'POST', body: { id: it.id, syncCommission: Boolean(it.commissionId) } });
              AG.toast('Facture marquée payée.', 'success'); if (done) await done();
            });
          });
          var cv = q('#iv-convert');
          if (cv) cv.addEventListener('click', async function () {
            try {
              var r = await AG.v2('adm_invoices/convert', { method: 'POST', body: { id: it.id } });
              close(); AG.toast('Facture ' + r.item.number + ' créée à partir du devis.', 'success'); if (done) await done();
            } catch (e) { AG.toast(e.message, 'error'); }
          });
        }
      });
    }).catch(function (e) { AG.toast(e.message, 'error'); });
  }

  function openFromCommission(done) {
    AG.v2('adm_commissions', { params: { limit: 200 } }).then(function (r) {
      var list = (r.items || []).filter(function (c) { return c.status !== 'cancelled'; });
      AG.openModal({
        title: 'Créer un document depuis une commission',
        bodyHtml: list.length
          ? '<div class="field"><label class="field-label">Mission</label><select class="select" id="fc-com">' + list.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.client + ' — ' + c.title + ' (' + fmtMoney(c.amount, c.currency) + ')') + '</option>'; }).join('') + '</select></div>' +
            '<div class="field"><label class="field-label">Type de document</label><select class="select" id="fc-kind"><option value="invoice">Facture (solde après acompte)</option><option value="quote">Devis</option></select></div>'
          : '<div class="empty-state"><span>Aucune commission : ajoute d’abord une mission dans « Mes commissions ».</span></div>',
        footerHtml: '<button class="btn btn-secondary" data-close-modal>Annuler</button>' + (list.length ? '<button class="btn btn-primary" id="fc-go">Créer en brouillon</button>' : ''),
        onMount: function (modal, close) {
          var go = modal.querySelector('#fc-go');
          if (go) go.addEventListener('click', async function () {
            try {
              var r = await AG.v2('adm_invoices/from-commission', { method: 'POST', body: { commissionId: modal.querySelector('#fc-com').value, kind: modal.querySelector('#fc-kind').value } });
              close(); AG.toast('Document ' + r.item.number + ' créé en brouillon.', 'success'); done(r.item);
            } catch (e) { AG.toast(e.message, 'error'); }
          });
        }
      });
    }).catch(function (e) { AG.toast(e.message, 'error'); });
  }

  function drawInvoiceSummary(slot, r) {
    var cs = r.currencies;
    if (!cs.length) { slot.innerHTML = ''; return; }
    slot.innerHTML = '<div class="grid-4 mb-4">' + cs.map(function (c) {
      var b = r.summary[c];
      return kpi('À encaisser · ' + c, fmtMoney(b.outstanding, c), b.outstandingCount + ' facture(s) envoyée(s)' + (b.lateCount ? ' · <span style="color:var(--crimson);">' + b.lateCount + ' en retard (' + esc(fmtMoney(b.late, c)) + ')</span>' : ''), 'wallet', b.lateCount ? 'accent' : 'amber') +
        kpi('Payé ce mois · ' + c, fmtMoney(b.paidMonth, c), b.quotesPendingCount ? b.quotesPendingCount + ' devis en attente (' + esc(fmtMoney(b.quotesPending, c)) + ')' : 'Aucun devis en attente', 'check', 'sage');
    }).join('') + '</div>';
  }

  V.renderAdmInvoices = function (el) {
    var route = AG.state.route;
    var slot = null, api = null;
    function load() {
      return AG.v2('adm_invoices/summary').then(function (r) { if (slot && alive(el, route)) drawInvoiceSummary(slot, r); })
        .catch(function (err) { if (slot && alive(el, route)) slot.innerHTML = errorState(err); });
    }
    return V.renderAdmCollection(el, 'adm_invoices', {
      newLabel: 'Nouveau document',
      headerExtra: '<button class="btn btn-secondary btn-sm" id="inv-from">' + I('wallet', 13) + ' Depuis une commission</button>',
      onHeader: function (root) {
        root.querySelector('#inv-from').addEventListener('click', function () { openFromCommission(function (item) { if (api) api.refresh().then(function () { openInvoiceEditor(item, function () { api.refresh(); load(); }); }); }); });
      },
      onMount: function (s) { slot = s; load(); },
      onChange: load,
      onReady: function (a) {
        api = a;
        var pid = AG.state.pendingInvoice;
        if (pid) {
          AG.state.pendingInvoice = null;
          var found = a.find(pid);
          if (found) openInvoiceEditor(found, function () { a.refresh(); load(); });
        }
      },
      openItem: function (it, refresh) { openInvoiceEditor(it, function () { refresh(); load(); }); }
    });
  };

  // ==================== CALCUL DES PAIES ====================

  var PAY = { shares: null };

  V.renderAdmPayouts = function (el) {
    var route = AG.state.route;
    var slot = null, api = null, last = null;
    var games = (AG.state.games || []);

    function shareRow(s) {
      return '<div class="pay-share"><input class="input" data-f="person" maxlength="80" placeholder="Nom" value="' + esc(s.person) + '" list="dl-people" /><input class="input" data-f="pct" type="number" min="0" max="100" step="0.5" value="' + esc(s.pct) + '" aria-label="Part en %" /><span class="td-muted">%</span><button type="button" class="btn-icon pay-rm" aria-label="Retirer">' + I('close', 14) + '</button></div>';
    }

    function drawCalc(shares) {
      var d0 = new Date(); var first = new Date(d0.getFullYear(), d0.getMonth(), 1);
      var ymd = function (d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
      slot.innerHTML = '<div class="card mb-4"><div class="card-header"><div><div class="card-title">Calculer une répartition</div><div class="card-subtitle">Prend les revenus nets Robux enregistrés sur la période, retire la part du studio, puis répartit le reste. Les arrondis sont faits sans perdre un seul Robux.</div></div></div>' +
        '<div class="grid-2"><div>' +
          '<div class="form-row"><div class="field"><label class="field-label">Du</label><input class="input" type="date" id="pc-from" value="' + ymd(first) + '" /></div><div class="field"><label class="field-label">Au</label><input class="input" type="date" id="pc-to" value="' + ymd(d0) + '" /></div></div>' +
          '<div class="form-row"><div class="field"><label class="field-label">Jeu (facultatif)</label><select class="select" id="pc-game"><option value="">Tous les jeux</option>' + games.map(function (g) { return '<option value="' + esc(g.id) + '">' + esc(g.title) + '</option>'; }).join('') + '</select></div>' +
          '<div class="field"><label class="field-label">Part du studio (%)</label><input class="input" type="number" id="pc-studio" min="0" max="100" step="0.5" value="0" /></div></div>' +
          '<div class="field"><label class="field-label">Net à répartir (R$) — laisser vide = revenus enregistrés</label><input class="input" type="number" id="pc-net" min="0" step="1" placeholder="Automatique" /></div>' +
        '</div><div><div class="field"><label class="field-label">Parts des membres</label><div id="pc-shares">' + shares.map(shareRow).join('') + '</div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;"><button type="button" class="btn btn-secondary btn-sm" id="pc-add">' + I('plus', 12) + ' Ajouter une personne</button>' +
          '<label class="checkbox-row"><input type="checkbox" id="pc-norm" /> Ramener les parts à 100 %</label></div>' +
          '<span class="field-hint">Valeurs préremplies avec le champ « part » de chaque compte (Équipe & Rôles).</span></div></div></div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;"><button class="btn btn-primary" id="pc-go">' + I('activity', 14) + ' Calculer</button></div>' +
        '<div id="pc-out" style="margin-top:16px;"></div></div>';
      var box = slot.querySelector('#pc-shares');
      var wire = function () { box.querySelectorAll('.pay-rm').forEach(function (b) { b.onclick = function () { b.closest('.pay-share').remove(); }; }); };
      wire();
      slot.querySelector('#pc-add').addEventListener('click', function () { box.insertAdjacentHTML('beforeend', shareRow({ person: '', pct: 0 })); wire(); });
      slot.querySelector('#pc-go').addEventListener('click', calc);
    }

    function readShares() {
      return Array.prototype.map.call(slot.querySelectorAll('.pay-share'), function (r) { return { person: r.querySelector('[data-f="person"]').value.trim(), pct: num(r.querySelector('[data-f="pct"]').value) }; }).filter(function (s) { return s.person; });
    }

    async function calc() {
      var out = slot.querySelector('#pc-out'); out.innerHTML = spinner('Calcul…');
      try {
        var netRaw = slot.querySelector('#pc-net').value;
        var r = await AG.v2('payouts/preview', { method: 'POST', body: { from: slot.querySelector('#pc-from').value, to: slot.querySelector('#pc-to').value, gameId: slot.querySelector('#pc-game').value, studioPct: num(slot.querySelector('#pc-studio').value), netRobux: netRaw === '' ? undefined : num(netRaw), shares: readShares(), normalize: slot.querySelector('#pc-norm').checked } });
        var p = last = r.preview;
        out.innerHTML = (p.warnings.length ? p.warnings.map(function (w) { return '<div class="callout callout-amber mb-2" style="display:flex;">' + I('alert', 15) + '<div>' + esc(w) + '</div></div>'; }).join('') : '') +
          '<div class="grid-4 mb-3">' + kpi('Net sur la période', AG.fmtRobux(p.netTotal), p.entries + ' entrée(s) de revenus · brut ' + AG.fmtRobux(p.grossTotal), 'trending', 'accent') +
            kpi('Part du studio', AG.fmtRobux(p.studioAmount), p.studioPct + ' %', 'box', 'blue') + kpi('À répartir', AG.fmtRobux(p.distributable), p.sumPct + ' % attribués', 'users', 'sage') +
            kpi('Non attribué', AG.fmtRobux(p.unallocated), p.unallocated ? 'reste au studio' : 'tout est réparti', 'wallet', p.unallocated ? 'amber' : 'sage') + '</div>' +
          (p.lines.length ? '<div class="table-wrap"><table><thead><tr><th>Personne</th><th>Part</th><th class="td-right">Montant</th><th class="td-right">≈ valeur</th></tr></thead><tbody>' +
            p.lines.map(function (l) { return '<tr><td><strong>' + esc(l.person) + '</strong></td><td>' + esc(l.pct) + ' %</td><td class="td-right mono">' + esc(AG.fmtRobux(l.amount)) + '</td><td class="td-right td-muted">≈ ' + esc(AG.fmtFiat(l.amount)) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '') +
          (p.byGame.length ? '<div class="card-subtitle" style="margin-top:10px;">Par jeu : ' + p.byGame.map(function (g) { return esc(g.game) + ' ' + esc(AG.fmtRobux(g.net)); }).join(' · ') + '</div>' : '') +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px;"><button class="btn btn-primary" id="pc-save">' + I('check', 14) + ' Enregistrer ce calcul</button><button class="btn btn-secondary" id="pc-copy">' + I('copy', 14) + ' Copier le récapitulatif</button></div>';
        out.querySelector('#pc-copy').addEventListener('click', function () {
          var t = 'Répartition ' + frDate(p.from) + ' → ' + frDate(p.to) + '\nNet : ' + AG.fmtRobux(p.netTotal) + ' · studio ' + AG.fmtRobux(p.studioAmount) + ' (' + p.studioPct + ' %)\n' +
            p.lines.map(function (l) { return '- ' + l.person + ' : ' + AG.fmtRobux(l.amount) + ' (' + l.pct + ' %)'; }).join('\n');
          AG.copyText(t);
        });
        out.querySelector('#pc-save').addEventListener('click', async function () {
          try {
            await AG.v2('adm_payouts', { method: 'POST', body: { title: 'Paie ' + frDate(p.from) + ' → ' + frDate(p.to), periodFrom: p.from, periodTo: p.to, netRobux: p.netTotal, studioPct: p.studioPct, status: 'draft', shares: p.lines, notes: p.warnings.join(' ') } });
            AG.toast('Calcul enregistré dans l’historique ci-dessous.', 'success');
            if (api) api.refresh();
          } catch (e) { AG.toast(e.message, 'error'); }
        });
      } catch (e) { out.innerHTML = errorState(e); }
    }

    return V.renderAdmCollection(el, 'adm_payouts', {
      onMount: function (s) {
        slot = s; slot.innerHTML = spinner();
        var prev = PAY.shares;
        (prev ? Promise.resolve({ shares: prev }) : AG.v2('payouts/shares')).then(function (r) {
          PAY.shares = r.shares;
          if (alive(el, route)) drawCalc(r.shares.length ? r.shares : [{ person: '', pct: 0 }]);
        }).catch(function (e) { if (alive(el, route)) slot.innerHTML = errorState(e); });
      },
      onReady: function (a) { api = a; }
    });
  };

  // ==================== VITRINE ET CANDIDATURES ====================

  V.renderAdmPortfolio = function (el) {
    return V.renderAdmCollection(el, 'adm_portfolio', {
      newLabel: 'Ajouter',
      headerExtra: '<a class="btn btn-secondary btn-sm" href="/" target="_blank" rel="noopener">' + I('external', 13) + ' Voir le site public</a>',
      onMount: function (slot) {
        var html = function (enabled) {
          slot.innerHTML = '<div class="callout ' + (enabled ? 'callout-sage' : 'callout-amber') + ' mb-3" style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">' + I(enabled ? 'check' : 'eye', 16) +
            '<div style="flex:1;min-width:220px;">' + (enabled ? '<strong>La vitrine est affichée sur la page d’accueil du site.</strong> Seules les fiches cochées « visible » y apparaissent : jeux, logiciels, réalisations et services.' : '<strong>La vitrine est masquée.</strong> La page d’accueil n’affiche que le bandeau et le bouton « Se connecter ».') + '</div>' +
            (AG.isOwner() ? '<button class="btn btn-secondary btn-sm" data-go="adm-profile">Réglages de la vitrine</button>' : '') + '</div>';
          A.wireGo(slot);
        };
        if (AG.isOwner()) getProfile().then(function (p) { html(Boolean(p.pub && p.pub.showcase !== false)); }).catch(function () {});
        else slot.innerHTML = '';
      }
    });
  };

  V.renderAdmApplications = function (el) {
    return V.renderAdmCollection(el, 'adm_applications', {
      newLabel: 'Ajouter un candidat',
      onMount: function (slot) {
        slot.innerHTML = '<div class="callout mb-3" style="display:flex;">' + I('userPlus', 16) + '<div>Les candidatures envoyées depuis la <a class="link-inline" href="/" target="_blank" rel="noopener">page d’accueil publique</a> arrivent ici dans la colonne « Nouvelle ». Glisse les cartes pour faire avancer chaque candidat.</div></div>';
      }
    });
  };
})();
