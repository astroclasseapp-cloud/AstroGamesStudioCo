(function () {
  'use strict';

  var AG = window.AG;
  var I = window.AGIcon;

  var PERM_LABELS = {
    dashboard: 'Vue d’ensemble',
    chat: 'Chat d’équipe',
    tasks: 'Tâches',
    notes: 'Notes',
    commissions: 'Commissions',
    revenues: 'Revenus studio',
    games: 'Jeux & Stats',
    group: 'Groupe Roblox',
    api_explorer: 'Explorateur API'
  };

  // ==================== LOGICIELS (FONDATEUR UNIQUEMENT) ====================
  var SW_STATUS = {
    dev: { label: 'En développement', cls: 'badge badge-blue' },
    beta: { label: 'Alpha / Beta', cls: 'badge badge-amber' },
    published: { label: 'Publié', cls: 'badge badge-sage' },
    private: { label: 'Privé', cls: 'badge badge-accent' },
    archived: { label: 'Archivé', cls: 'badge' }
  };

  var SW_ACCESS = {
    private: 'Privé (Fondateur)',
    studio: 'Studio interne',
    public: 'Public'
  };

  var SW_CATS = [
    'Plugin Roblox',
    'Outil Dev',
    'Application Desktop',
    'Utilitaire Web',
    'Bot Discord',
    'Script / Module',
    'Autre'
  ];

  AG.views.openSoftwareModal = function (existing) {
    if (!AG.isOwner()) {
      return AG.toast('Accès réservé au fondateur Astroclasse.', 'error');
    }
    var sw = existing && existing.id ? existing : {
      name: '', description: '', category: 'Outil Dev', status: 'dev',
      version: '1.0.0', platform: '', access: 'private', price: 'Gratuit',
      downloadUrl: '', repoUrl: '', docsUrl: '', notes: ''
    };
    var isEdit = Boolean(sw.id);

    AG.openModal({
      title: isEdit ? ('Modifier : ' + sw.name) : 'Ajouter un logiciel',
      large: true,
      bodyHtml:
        '<form id="sw-form">' +
          '<div class="form-row">' +
            '<div class="field"><label class="field-label">Nom du logiciel *</label><input class="input" id="sw-name" value="' + AG.esc(sw.name) + '" placeholder="Ex : AstroSync Plugin" required /></div>' +
            '<div class="field"><label class="field-label">Version</label><input class="input mono" id="sw-version" value="' + AG.esc(sw.version) + '" placeholder="1.0.0" /></div>' +
          '</div>' +
          '<div class="field"><label class="field-label">Description</label><textarea class="textarea" id="sw-desc" placeholder="À quoi sert ce logiciel, ses fonctionnalités principales…">' + AG.esc(sw.description) + '</textarea></div>' +
          '<div class="form-row-3">' +
            '<div class="field"><label class="field-label">Catégorie</label><select class="select" id="sw-cat">' +
              SW_CATS.map(function (c) { return '<option value="' + c + '"' + (sw.category === c ? ' selected' : '') + '>' + c + '</option>'; }).join('') +
            '</select></div>' +
            '<div class="field"><label class="field-label">Statut</label><select class="select" id="sw-status">' +
              Object.keys(SW_STATUS).map(function (k) { return '<option value="' + k + '"' + (sw.status === k ? ' selected' : '') + '>' + SW_STATUS[k].label + '</option>'; }).join('') +
            '</select></div>' +
            '<div class="field"><label class="field-label">Visibilité / Accès</label><select class="select" id="sw-access">' +
              Object.keys(SW_ACCESS).map(function (k) { return '<option value="' + k + '"' + (sw.access === k ? ' selected' : '') + '>' + SW_ACCESS[k] + '</option>'; }).join('') +
            '</select></div>' +
          '</div>' +
          '<div class="form-row">' +
            '<div class="field"><label class="field-label">Technologies / Plateforme</label><input class="input" id="sw-platform" value="' + AG.esc(sw.platform) + '" placeholder="Ex : Luau, Windows, Python, Web…" /></div>' +
            '<div class="field"><label class="field-label">Prix / Licence</label><input class="input" id="sw-price" value="' + AG.esc(sw.price) + '" placeholder="Gratuit, 15 €, 1 500 R$…" /></div>' +
          '</div>' +
          '<div class="form-row">' +
            '<div class="field"><label class="field-label">Lien de téléchargement / site (https://…)</label><input class="input mono" id="sw-dl" type="url" value="' + AG.esc(sw.downloadUrl) + '" placeholder="https://…" /></div>' +
            '<div class="field"><label class="field-label">Lien dépôt / code source (https://…)</label><input class="input mono" id="sw-repo" type="url" value="' + AG.esc(sw.repoUrl) + '" placeholder="https://github.com/…" /></div>' +
          '</div>' +
          '<div class="field"><label class="field-label">Lien documentation (optionnel)</label><input class="input mono" id="sw-docs" type="url" value="' + AG.esc(sw.docsUrl) + '" placeholder="https://…" /></div>' +
          '<div class="field"><label class="field-label">Notes privées / Changelog</label><textarea class="textarea" id="sw-notes" placeholder="Notes techniques, idées de mise à jour, clés de licence… (visible uniquement par Astroclasse)">' + AG.esc(sw.notes) + '</textarea></div>' +
        '</form>',
      footerHtml:
        (isEdit ? '<button class="btn btn-danger" id="sw-del" style="margin-right:auto;">' + I('trash', 14) + ' Supprimer</button>' : '') +
        '<button class="btn btn-secondary" data-close-modal>Annuler</button>' +
        '<button class="btn btn-primary" id="sw-save">' + (isEdit ? 'Enregistrer' : 'Ajouter le logiciel') + '</button>',
      onMount: function (modal, close) {
        modal.querySelector('#sw-save').addEventListener('click', async function () {
          var payload = {
            id: sw.id,
            name: modal.querySelector('#sw-name').value.trim(),
            version: modal.querySelector('#sw-version').value.trim() || '1.0.0',
            description: modal.querySelector('#sw-desc').value.trim(),
            category: modal.querySelector('#sw-cat').value,
            status: modal.querySelector('#sw-status').value,
            access: modal.querySelector('#sw-access').value,
            platform: modal.querySelector('#sw-platform').value.trim(),
            price: modal.querySelector('#sw-price').value.trim() || 'Gratuit',
            downloadUrl: modal.querySelector('#sw-dl').value.trim(),
            repoUrl: modal.querySelector('#sw-repo').value.trim(),
            docsUrl: modal.querySelector('#sw-docs').value.trim(),
            notes: modal.querySelector('#sw-notes').value.trim()
          };
          if (!payload.name) return AG.toast('Le nom du logiciel est requis.', 'error');
          try {
            if (isEdit) {
              var r = await AG.api('/api/studio?resource=software', { method: 'PATCH', body: payload });
              var idx = AG.state.software.findIndex(function (x) { return x.id === sw.id; });
              if (idx !== -1) AG.state.software[idx] = r.item;
              AG.toast('Logiciel mis à jour.', 'success');
            } else {
              var cr = await AG.api('/api/studio?resource=software', { method: 'POST', body: payload });
              AG.state.software.unshift(cr.item);
              AG.toast('Logiciel ajouté à votre coffre privé.', 'success');
            }
            close();
            AG.app.renderCurrentView();
          } catch (err) { AG.toast(err.message, 'error'); }
        });

        var del = modal.querySelector('#sw-del');
        if (del) {
          del.addEventListener('click', async function () {
            try {
              await AG.api('/api/studio?resource=software&id=' + encodeURIComponent(sw.id), { method: 'DELETE' });
              AG.state.software = AG.state.software.filter(function (x) { return x.id !== sw.id; });
              close();
              AG.toast('Logiciel supprimé.', 'success');
              AG.app.renderCurrentView();
            } catch (err) { AG.toast(err.message, 'error'); }
          });
        }
      }
    });
  };

  AG.views.renderSoftware = function (el) {
    if (!AG.isOwner()) {
      el.innerHTML =
        '<div class="card" style="max-width:560px;margin:40px auto;text-align:center;padding:40px 28px;">' +
          '<div class="empty-icon" style="margin:0 auto 14px;color:var(--crimson);">' + I('lock', 22) + '</div>' +
          '<h1 class="serif" style="font-size:26px;margin-bottom:8px;">Accès refusé</h1>' +
          '<p style="color:var(--text-secondary);font-size:14px;">La section <strong>Logiciels</strong> est strictement réservée au fondateur <strong>Astroclasse</strong>.</p>' +
        '</div>';
      return;
    }

    var st = AG.state;
    var items = st.software || [];
    var publishedCount = items.filter(function (s) { return s.status === 'published'; }).length;
    var devCount = items.filter(function (s) { return s.status === 'dev' || s.status === 'beta'; }).length;
    var privateCount = items.filter(function (s) { return s.access === 'private'; }).length;

    var filtered = items.filter(function (s) {
      if (st.softwareCategoryFilter !== 'all' && s.category !== st.softwareCategoryFilter) return false;
      if (st.softwareStatusFilter !== 'all' && s.status !== st.softwareStatusFilter) return false;
      if (st.softwareSearch) {
        var q = st.softwareSearch.toLowerCase();
        if ((s.name + ' ' + s.description + ' ' + s.platform + ' ' + s.category + ' ' + s.notes).toLowerCase().indexOf(q) === -1) return false;
      }
      return true;
    });

    el.innerHTML =
      '<div class="page-header">' +
        '<div>' +
          '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">' +
            '<h1 class="page-heading">Mes Logiciels</h1>' +
            '<span class="badge badge-accent">' + I('lock', 11) + ' Fondateur uniquement</span>' +
          '</div>' +
          '<p class="page-sub">Votre espace privé pour recenser tous les logiciels, plugins Roblox, bots et outils que vous créez.</p>' +
        '</div>' +
        '<div class="page-actions">' +
          '<button class="btn btn-primary" id="new-sw-btn">' + I('plus', 15) + ' Ajouter un logiciel</button>' +
        '</div>' +
      '</div>' +

      '<div class="grid-4 mb-4">' +
        '<div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Total logiciels</span><span class="kpi-icon accent">' + I('box', 16) + '</span></div><div class="kpi-value">' + items.length + '</div><div class="kpi-sub">Catalogue personnel</div></div>' +
        '<div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Publiés</span><span class="kpi-icon sage">' + I('check', 16) + '</span></div><div class="kpi-value">' + publishedCount + '</div><div class="kpi-sub">Disponibles</div></div>' +
        '<div class="kpi-card"><div class="kpi-top"><span class="kpi-label">En dev / beta</span><span class="kpi-icon blue">' + I('code', 16) + '</span></div><div class="kpi-value">' + devCount + '</div><div class="kpi-sub">Projets actifs</div></div>' +
        '<div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Privés</span><span class="kpi-icon amber">' + I('lock', 16) + '</span></div><div class="kpi-value">' + privateCount + '</div><div class="kpi-sub">Usage fondateur</div></div>' +
      '</div>' +

      '<div class="filter-bar">' +
        '<select class="select" id="sw-cat-filter" style="width:auto;min-width:170px;">' +
          '<option value="all">Toutes les catégories</option>' +
          SW_CATS.map(function (c) { return '<option value="' + c + '"' + (st.softwareCategoryFilter === c ? ' selected' : '') + '>' + c + '</option>'; }).join('') +
        '</select>' +
        '<select class="select" id="sw-status-filter" style="width:auto;min-width:160px;">' +
          '<option value="all">Tous les statuts</option>' +
          Object.keys(SW_STATUS).map(function (k) { return '<option value="' + k + '"' + (st.softwareStatusFilter === k ? ' selected' : '') + '>' + SW_STATUS[k].label + '</option>'; }).join('') +
        '</select>' +
        '<input class="input" id="sw-search-inp" style="max-width:260px;" placeholder="Rechercher un logiciel…" value="' + AG.esc(st.softwareSearch) + '" />' +
      '</div>' +

      (filtered.length
        ? '<div class="grid-3">' + filtered.map(function (s) {
            var sm = SW_STATUS[s.status] || SW_STATUS.dev;
            return '<article class="card" style="display:flex;flex-direction:column;gap:12px;">' +
              '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">' +
                '<div style="min-width:0;">' +
                  '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
                    '<strong style="font-family:var(--font-serif);font-size:20px;font-weight:500;">' + AG.esc(s.name) + '</strong>' +
                    '<span class="badge mono" style="font-size:10.5px;">v' + AG.esc(s.version || '1.0.0') + '</span>' +
                  '</div>' +
                  '<div style="font-size:12px;color:var(--text-muted);margin-top:2px;">' + AG.esc(s.category) + (s.platform ? ' • ' + AG.esc(s.platform) : '') + '</div>' +
                '</div>' +
                '<span class="' + sm.cls + '">' + sm.label + '</span>' +
              '</div>' +
              (s.description ? '<p style="font-size:13px;color:var(--text-secondary);line-height:1.5;white-space:pre-line;">' + AG.esc(s.description) + '</p>' : '') +
              '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
                '<span class="badge">' + AG.esc(SW_ACCESS[s.access] || s.access) + '</span>' +
                '<span class="badge">' + AG.esc(s.price || 'Gratuit') + '</span>' +
              '</div>' +
              (s.notes ? '<div style="font-size:12px;color:var(--text-muted);background:var(--bg-elevated);padding:9px 11px;border-radius:8px;border:1px solid var(--border);white-space:pre-line;">' + AG.esc(s.notes.slice(0, 180)) + (s.notes.length > 180 ? '…' : '') + '</div>' : '') +
              '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:auto;padding-top:8px;border-top:1px solid var(--border);align-items:center;">' +
                (s.downloadUrl ? '<a class="btn btn-secondary btn-sm" href="' + AG.esc(s.downloadUrl) + '" target="_blank" rel="noopener noreferrer">' + I('download', 13) + ' Ouvrir</a>' : '') +
                (s.repoUrl ? '<a class="btn btn-secondary btn-sm" href="' + AG.esc(s.repoUrl) + '" target="_blank" rel="noopener noreferrer">' + I('code', 13) + ' Source</a>' : '') +
                (s.docsUrl ? '<a class="btn btn-secondary btn-sm" href="' + AG.esc(s.docsUrl) + '" target="_blank" rel="noopener noreferrer">' + I('external', 13) + ' Docs</a>' : '') +
                '<button class="btn btn-ghost btn-sm" style="margin-left:auto;" data-edit-sw="' + AG.esc(s.id) + '">' + I('edit', 13) + ' Modifier</button>' +
              '</div>' +
            '</article>';
          }).join('') + '</div>'
        : '<div class="card"><div class="empty-state"><div class="empty-icon">' + I('box', 22) + '</div><strong>Aucun logiciel enregistré</strong><span>Ajoutez vos plugins Roblox, bots, outils ou applications créés — cette page est invisible pour les autres membres.</span><button class="btn btn-primary btn-sm" id="empty-add-sw">' + I('plus', 13) + ' Ajouter mon premier logiciel</button></div></div>');

    document.getElementById('new-sw-btn').addEventListener('click', function () { AG.views.openSoftwareModal(); });
    var emptyBtn = document.getElementById('empty-add-sw');
    if (emptyBtn) emptyBtn.addEventListener('click', function () { AG.views.openSoftwareModal(); });
    document.getElementById('sw-cat-filter').addEventListener('change', function (e) { st.softwareCategoryFilter = e.target.value; AG.views.renderSoftware(el); });
    document.getElementById('sw-status-filter').addEventListener('change', function (e) { st.softwareStatusFilter = e.target.value; AG.views.renderSoftware(el); });
    document.getElementById('sw-search-inp').addEventListener('input', function (e) { st.softwareSearch = e.target.value; AG.views.renderSoftware(el); });
    el.querySelectorAll('[data-edit-sw]').forEach(function (b) {
      b.addEventListener('click', function () {
        var found = st.software.find(function (x) { return x.id === b.getAttribute('data-edit-sw'); });
        if (found) AG.views.openSoftwareModal(found);
      });
    });
  };

  // ==================== ÉQUIPE & RÔLES (ADMIN ASTROCLASSE) ====================
  AG.views.openUserModal = function (existing) {
    var u = existing && existing.id ? existing : {
      username: '', displayName: '', role: 'developer', title: 'Développeur Roblox',
      robloxUsername: '', email: '', splitPercent: 0, active: true,
      permissions: ['dashboard', 'chat', 'tasks', 'notes', 'commissions', 'games', 'group']
    };
    var isEdit = Boolean(u.id);
    var isPrimary = Boolean(u.isPrimaryOwner);
    var roleLabels = AG.state.roleLabels || {
      owner: 'Fondateur', admin: 'Administrateur', lead_dev: 'Lead Dev',
      developer: 'Développeur', designer: 'Designer / UI', builder: 'Builder / Map',
      recruiter: 'Recruteur', moderator: 'Modérateur', viewer: 'Observateur'
    };

    AG.openModal({
      title: isEdit ? ('Modifier : ' + u.username) : 'Ajouter un compte membre',
      large: true,
      bodyHtml:
        '<form id="usr-modal-form">' +
          '<div class="form-row">' +
            '<div class="field"><label class="field-label">Identifiant de connexion *</label><input class="input" id="um-username" value="' + AG.esc(u.username) + '" ' + (isEdit ? 'disabled' : 'required') + ' placeholder="ex: LucasDev" /></div>' +
            '<div class="field"><label class="field-label">Nom affiché</label><input class="input" id="um-display" value="' + AG.esc(u.displayName) + '" placeholder="ex: Lucas" /></div>' +
          '</div>' +
          '<div class="form-row">' +
            (isPrimary
              ? '<div class="field"><label class="field-label">Mot de passe</label><input class="input" id="um-password" type="password" disabled placeholder="Fixe — non modifiable" /></div>'
              : '<div class="field"><label class="field-label">' + (isEdit ? 'Nouveau mot de passe (laisser vide pour garder)' : 'Mot de passe * (6 car. min.)') + '</label><input class="input" id="um-password" type="password" ' + (isEdit ? '' : 'required') + ' placeholder="••••••••" /></div>') +
            '<div class="field"><label class="field-label">Pseudo Roblox (pour avatar auto)</label><input class="input" id="um-roblox" value="' + AG.esc(u.robloxUsername) + '" placeholder="Pseudo exact Roblox" /></div>' +
          '</div>' +
          '<div class="form-row-3">' +
            '<div class="field"><label class="field-label">Rôle studio</label><select class="select" id="um-role" ' + (isPrimary ? 'disabled' : '') + '>' +
              Object.keys(roleLabels).filter(function (k) { return isPrimary ? true : k !== 'owner'; }).map(function (k) {
                return '<option value="' + k + '"' + (u.role === k ? ' selected' : '') + '>' + roleLabels[k] + '</option>';
              }).join('') +
            '</select></div>' +
            '<div class="field"><label class="field-label">Titre / Poste</label><input class="input" id="um-title" value="' + AG.esc(u.title) + '" placeholder="Scripter Luau, Builder…" /></div>' +
            '<div class="field"><label class="field-label">Part / Split (%)</label><input class="input" id="um-split" type="number" min="0" max="100" step="0.5" value="' + AG.esc(u.splitPercent || 0) + '" /></div>' +
          '</div>' +
          (!isPrimary
            ? '<div class="field"><label class="field-label">Permissions d’accès aux onglets</label>' +
                '<div class="perm-grid">' +
                  Object.keys(PERM_LABELS).map(function (p) {
                    var checked = (u.permissions || []).indexOf(p) !== -1;
                    return '<label class="perm-item"><input type="checkbox" class="um-perm-cb" value="' + p + '"' + (checked ? ' checked' : '') + ' /><span>' + PERM_LABELS[p] + '</span></label>';
                  }).join('') +
                '</div>' +
              '</div>' +
              '<label class="checkbox-row"><input type="checkbox" id="um-active"' + (u.active !== false ? ' checked' : '') + ' /> Compte actif (autorisé à se connecter)</label>'
            : '<div class="callout callout-accent">' + I('shield', 15) + '<span>Le compte fondateur <strong>Astroclasse</strong> dispose de tous les droits et ne peut être ni rétrogradé ni supprimé.</span></div>') +
        '</form>',
      footerHtml:
        (isEdit && !isPrimary ? '<button class="btn btn-danger" id="um-del" style="margin-right:auto;">' + I('trash', 14) + ' Supprimer</button>' : '') +
        '<button class="btn btn-secondary" data-close-modal>Annuler</button>' +
        '<button class="btn btn-primary" id="um-save">' + (isEdit ? 'Enregistrer' : 'Créer le compte') + '</button>',
      onMount: function (modal, close) {
        modal.querySelector('#um-save').addEventListener('click', async function () {
          var perms = [];
          modal.querySelectorAll('.um-perm-cb:checked').forEach(function (cb) { perms.push(cb.value); });
          var payload = {
            id: u.id,
            username: modal.querySelector('#um-username').value.trim(),
            displayName: modal.querySelector('#um-display').value.trim(),
            robloxUsername: modal.querySelector('#um-roblox').value.trim(),
            title: modal.querySelector('#um-title').value.trim(),
            splitPercent: Number(modal.querySelector('#um-split').value || 0)
          };
          var pwd = modal.querySelector('#um-password').value;
          if (!isPrimary) {
            payload.role = modal.querySelector('#um-role').value;
            payload.permissions = perms;
            payload.active = modal.querySelector('#um-active').checked;
          }
          if (isEdit) {
            if (pwd) payload.newPassword = pwd;
          } else {
            payload.password = pwd;
            if (!payload.username || !payload.password) return AG.toast('Identifiant et mot de passe requis.', 'error');
          }
          try {
            if (isEdit) {
              var r = await AG.api('/api/admin?action=users', { method: 'PATCH', body: payload });
              var idx = AG.state.users.findIndex(function (x) { return x.id === u.id; });
              if (idx !== -1) AG.state.users[idx] = r.user;
              if (AG.state.user && AG.state.user.id === r.user.id) AG.state.user = r.user;
              AG.toast('Compte mis à jour.', 'success');
            } else {
              var cr = await AG.api('/api/admin?action=users', { method: 'POST', body: payload });
              AG.state.users.push(cr.user);
              AG.toast('Compte « ' + cr.user.username + ' » créé !', 'success');
            }
            close();
            AG.app.renderCurrentView();
          } catch (err) { AG.toast(err.message, 'error'); }
        });

        var del = modal.querySelector('#um-del');
        if (del) {
          del.addEventListener('click', async function () {
            try {
              await AG.api('/api/admin?action=users&id=' + encodeURIComponent(u.id), { method: 'DELETE' });
              AG.state.users = AG.state.users.filter(function (x) { return x.id !== u.id; });
              close();
              AG.toast('Compte supprimé.', 'success');
              AG.app.renderCurrentView();
            } catch (err) { AG.toast(err.message, 'error'); }
          });
        }
      }
    });
  };

  AG.views.renderTeam = function (el) {
    var st = AG.state;
    var isOwner = AG.isOwner();
    var users = st.users || [];

    el.innerHTML =
      '<div class="page-header">' +
        '<div><h1 class="page-heading">Équipe & Rôles</h1><p class="page-sub">Gestion des comptes, mots de passe, rôles et permissions du studio.</p></div>' +
        '<div class="page-actions">' +
          (isOwner
            ? '<button class="btn btn-primary" id="new-user-btn">' + I('userPlus', 15) + ' Ajouter un compte</button>'
            : '<span class="badge">' + I('lock', 12) + ' Gestion réservée à Astroclasse</span>') +
        '</div>' +
      '</div>' +
      (!isOwner
        ? '<div class="callout callout-amber mb-4">' + I('lock', 16) + '<span>Seul le compte fondateur <strong>Astroclasse</strong> est autorisé à créer des comptes, modifier les mots de passe ou changer les rôles et permissions.</span></div>'
        : '') +
      '<div class="table-wrap mb-4"><table><thead><tr>' +
        '<th>Membre</th><th>Rôle & Poste</th><th>Roblox</th><th class="td-right">Split %</th><th>Permissions</th><th>Statut</th><th>Dernière connexion</th>' +
        (isOwner ? '<th></th>' : '') +
      '</tr></thead><tbody>' +
      users.map(function (u) {
        return '<tr>' +
          '<td><div style="display:flex;align-items:center;gap:10px;">' + AG.avatarHtml(u.displayName || u.username, u.avatarUrl) +
            '<div><strong>' + AG.esc(u.displayName || u.username) + '</strong><div class="td-muted" style="font-size:11.5px;">@' + AG.esc(u.username) + '</div></div></div></td>' +
          '<td><span class="badge ' + (u.isPrimaryOwner ? 'badge-accent' : 'badge-blue') + '">' + AG.esc(u.roleLabel || u.role) + '</span>' +
            (u.title ? '<div class="td-muted" style="font-size:11.5px;margin-top:2px;">' + AG.esc(u.title) + '</div>' : '') + '</td>' +
          '<td>' + (u.robloxUsername ? '<span class="mono" style="font-size:12px;">' + AG.esc(u.robloxUsername) + '</span>' : '<span class="td-muted">—</span>') + '</td>' +
          '<td class="td-right mono">' + (u.splitPercent || 0) + '%</td>' +
          '<td><span class="badge">' + (u.isPrimaryOwner ? 'Accès total' : (u.permissions || []).length + ' onglets') + '</span></td>' +
          '<td><span class="badge ' + (u.active !== false ? 'badge-sage' : 'badge-crimson') + '">' + (u.active !== false ? 'Actif' : 'Désactivé') + '</span></td>' +
          '<td class="td-muted" style="font-size:12px;">' + (u.lastLoginAt ? AG.fmtRelative(u.lastLoginAt) : 'Jamais') + '</td>' +
          (isOwner ? '<td class="td-right"><button class="btn-icon" data-edit-user="' + AG.esc(u.id) + '">' + I('edit', 14) + '</button></td>' : '') +
        '</tr>';
      }).join('') +
      '</tbody></table></div>' +

      (isOwner
        ? '<div class="card"><div class="card-header"><div><h2 class="card-title">Journal d’audit (sécurité)</h2><div class="card-subtitle">Dernières actions effectuées sur le studio</div></div><button class="btn btn-secondary btn-sm" id="load-audit-btn">' + I('refresh', 13) + ' Actualiser</button></div>' +
          '<div id="audit-list-box">' + renderAuditList(st.auditLogs.length ? st.auditLogs : st.auditPreview) + '</div></div>'
        : '');

    var newBtn = document.getElementById('new-user-btn');
    if (newBtn) newBtn.addEventListener('click', function () { AG.views.openUserModal(); });
    el.querySelectorAll('[data-edit-user]').forEach(function (b) {
      b.addEventListener('click', function () {
        var found = st.users.find(function (x) { return x.id === b.getAttribute('data-edit-user'); });
        if (found) AG.views.openUserModal(found);
      });
    });
    var audBtn = document.getElementById('load-audit-btn');
    if (audBtn) {
      audBtn.addEventListener('click', async function () {
        try {
          var r = await AG.api('/api/admin?action=audit');
          st.auditLogs = r.auditLogs || [];
          document.getElementById('audit-list-box').innerHTML = renderAuditList(st.auditLogs);
        } catch (err) { AG.toast(err.message, 'error'); }
      });
    }
  };

  function renderAuditList(logs) {
    if (!logs || !logs.length) return '<div class="empty-state" style="padding:18px;">Aucune entrée.</div>';
    return '<div style="display:flex;flex-direction:column;gap:6px;max-height:260px;overflow-y:auto;">' +
      logs.slice(0, 30).map(function (l) {
        return '<div style="display:flex;justify-content:space-between;gap:10px;padding:7px 10px;background:var(--bg-elevated);border-radius:8px;font-size:12.5px;">' +
          '<span><span class="badge mono" style="font-size:10.5px;margin-right:6px;">' + AG.esc(l.action) + '</span><strong>' + AG.esc(l.actor) + '</strong> — ' + AG.esc(l.details) + '</span>' +
          '<span class="td-muted" style="white-space:nowrap;">' + AG.fmtTime(l.createdAt) + '</span>' +
        '</div>';
      }).join('') +
    '</div>';
  }

  // ==================== PARAMÈTRES ====================
  AG.views.renderSettings = function (el) {
    var st = AG.state;
    var s = st.settings || {};
    var isOwner = AG.isOwner();
    var dark = AG.getTheme() === 'dark';

    el.innerHTML =
      '<div class="page-header">' +
        '<div><h1 class="page-heading">Paramètres</h1><p class="page-sub">Apparence, taux de conversion DevEx, sécurité et persistance Vercel.</p></div>' +
      '</div>' +
      '<div class="grid-2">' +
        '<div class="card">' +
          '<div class="card-header"><h2 class="card-title">Apparence & Devise</h2></div>' +
          '<div class="field"><label class="field-label">Thème de l’interface</label>' +
            '<div class="theme-bar" style="max-width:260px;">' +
              '<button type="button" class="theme-btn' + (!dark ? ' active' : '') + '" id="set-theme-light">' + I('sun', 14) + ' Mode clair</button>' +
              '<button type="button" class="theme-btn' + (dark ? ' active' : '') + '" id="set-theme-dark">' + I('moon', 14) + ' Mode sombre</button>' +
            '</div>' +
          '</div>' +
          '<hr style="border:0;border-top:1px solid var(--border);margin:16px 0;" />' +
          (isOwner
            ? '<div class="callout callout-sage">' + I('lock', 16) + '<div><strong>Mot de passe fixe :</strong> le mot de passe du compte Astroclasse est fixé et ne peut pas être modifié.</div></div>'
            : '<form id="pwd-change-form">' +
                '<h3 class="serif" style="font-size:18px;margin-bottom:10px;">Changer mon mot de passe</h3>' +
                '<div class="field"><label class="field-label">Mot de passe actuel</label><input class="input" id="pw-cur" type="password" required /></div>' +
                '<div class="field"><label class="field-label">Nouveau mot de passe (6 car. min.)</label><input class="input" id="pw-new" type="password" required /></div>' +
                '<button class="btn btn-secondary" type="submit">' + I('lock', 14) + ' Mettre à jour mon mot de passe</button>' +
              '</form>') +
        '</div>' +

        '<div class="card">' +
          '<div class="card-header"><h2 class="card-title">Configuration Studio</h2>' + (!isOwner ? '<span class="badge">' + I('lock', 11) + ' Lecture seule</span>' : '') + '</div>' +
          '<form id="studio-settings-form">' +
            '<div class="field"><label class="field-label">Nom du studio</label><input class="input" id="st-name" value="' + AG.esc(s.studioName) + '" ' + (isOwner ? '' : 'disabled') + ' /></div>' +
            '<div class="field"><label class="field-label">Roblox Group ID par défaut</label><input class="input mono" id="st-gid" value="' + AG.esc(s.defaultGroupId) + '" placeholder="Ex : 12345678" ' + (isOwner ? '' : 'disabled') + ' /></div>' +
            '<div class="form-row">' +
              '<div class="field"><label class="field-label">Devise affichée</label><select class="select" id="st-curr" ' + (isOwner ? '' : 'disabled') + '>' +
                '<option value="EUR"' + (s.currency === 'EUR' ? ' selected' : '') + '>Euro (EUR €)</option>' +
                '<option value="USD"' + (s.currency === 'USD' ? ' selected' : '') + '>Dollar (USD $)</option>' +
              '</select></div>' +
              '<div class="field"><label class="field-label">Taux DevEx ($ / R$)</label><input class="input mono" id="st-devex" type="number" step="0.0001" value="' + AG.esc(s.devexUsdPerRobux || 0.0035) + '" ' + (isOwner ? '' : 'disabled') + ' /></div>' +
            '</div>' +
            '<div class="form-row">' +
              '<div class="field"><label class="field-label">Taux EUR / USD</label><input class="input mono" id="st-eur" type="number" step="0.01" value="' + AG.esc(s.eurPerUsd || 0.92) + '" ' + (isOwner ? '' : 'disabled') + ' /></div>' +
              '<div class="field"><label class="field-label">Taxe Marketplace (%)</label><input class="input mono" id="st-fee" type="number" min="0" max="90" value="' + Math.round(((s.marketplaceFeeRate !== undefined ? s.marketplaceFeeRate : 0.30)) * 100) + '" ' + (isOwner ? '' : 'disabled') + ' /></div>' +
            '</div>' +
            (isOwner ? '<button class="btn btn-primary" type="submit">' + I('check', 14) + ' Enregistrer les paramètres</button>' : '') +
          '</form>' +
        '</div>' +
      '</div>' +

      '<div id="tfa-host"></div>' +
      (isOwner
        ? '<div class="card mt-4">' +
            '<div class="card-header"><div><h2 class="card-title">Hébergement Vercel & Sauvegardes</h2><div class="card-subtitle">État de la base de données et des clés de sécurité</div></div></div>' +
            '<div class="grid-3 mb-3">' +
              '<div class="callout ' + (st.storageMode === 'blob' || st.storageMode === 'kv' ? 'callout-sage' : 'callout-amber') + '"><div><strong>Stockage :</strong><br>' + (st.storageMode === 'blob' ? 'Vercel Blob (Permanent)' : (st.storageMode === 'kv' ? 'Upstash Redis / Vercel KV (Permanent)' : 'Temporaire /tmp (à connecter à Blob)')) + '</div></div>' +
              '<div class="callout ' + (!st.usingDefaultSecret ? 'callout-sage' : 'callout-amber') + '"><div><strong>SESSION_SECRET :</strong><br>' + (!st.usingDefaultSecret ? 'Personnalisé (Sécurisé)' : 'Valeur par défaut (à définir sur Vercel)') + '</div></div>' +
              '<div class="callout ' + (st.robloxCookieConfigured ? 'callout-sage' : '') + '"><div><strong>ROBLOX_COOKIE :</strong><br>' + (st.robloxCookieConfigured ? 'Configuré (fonds groupe live)' : 'Optionnel (non défini)') + '</div></div>' +
            '</div>' +
            '<div style="display:flex;gap:10px;flex-wrap:wrap;">' +
              '<button class="btn btn-secondary" id="backup-export-btn">' + I('download', 14) + ' Exporter sauvegarde complète (.json)</button>' +
              '<label class="btn btn-secondary" style="cursor:pointer;">' + I('upload', 14) + ' Restaurer sauvegarde JSON<input type="file" id="backup-import-inp" accept=".json,application/json" style="display:none;" /></label>' +
            '</div>' +
          '</div>'
        : '');

    if (AG.views.render2faCard) AG.views.render2faCard(document.getElementById('tfa-host'));
    document.getElementById('set-theme-light').addEventListener('click', function () { AG.setTheme('light'); AG.views.renderSettings(el); });
    document.getElementById('set-theme-dark').addEventListener('click', function () { AG.setTheme('dark'); AG.views.renderSettings(el); });

    var pwdForm = document.getElementById('pwd-change-form');
    if (pwdForm) {
      pwdForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        try {
          await AG.api('/api/auth?action=change-password', {
            method: 'POST',
            body: {
              currentPassword: document.getElementById('pw-cur').value,
              newPassword: document.getElementById('pw-new').value
            }
          });
          document.getElementById('pw-cur').value = '';
          document.getElementById('pw-new').value = '';
          AG.toast('Mot de passe mis à jour avec succès !', 'success');
        } catch (err) { AG.toast(err.message, 'error'); }
      });
    }

    var sf = document.getElementById('studio-settings-form');
    if (sf && isOwner) {
      sf.addEventListener('submit', async function (e) {
        e.preventDefault();
        try {
          var r = await AG.api('/api/studio?resource=settings', {
            method: 'PATCH',
            body: {
              studioName: document.getElementById('st-name').value.trim(),
              defaultGroupId: document.getElementById('st-gid').value.trim(),
              currency: document.getElementById('st-curr').value,
              devexUsdPerRobux: Number(document.getElementById('st-devex').value || 0.0035),
              eurPerUsd: Number(document.getElementById('st-eur').value || 0.92),
              marketplaceFeeRate: Number(document.getElementById('st-fee').value || 30) / 100
            }
          });
          st.settings = r.settings;
          AG.toast('Paramètres enregistrés.', 'success');
          AG.app.renderShell();
        } catch (err) { AG.toast(err.message, 'error'); }
      });
    }

    var expBtn = document.getElementById('backup-export-btn');
    if (expBtn) {
      expBtn.addEventListener('click', async function () {
        try {
          var r = await AG.api('/api/admin?action=export');
          var blob = new Blob([JSON.stringify(r.backup, null, 2)], { type: 'application/json' });
          var url = URL.createObjectURL(blob);
          var a = document.createElement('a');
          a.href = url;
          a.download = 'astrogames-backup-' + new Date().toISOString().slice(0, 10) + '.json';
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
          AG.toast('Sauvegarde JSON exportée.', 'success');
        } catch (err) { AG.toast(err.message, 'error'); }
      });
    }

    var impInp = document.getElementById('backup-import-inp');
    if (impInp) {
      impInp.addEventListener('change', function () {
        var file = impInp.files && impInp.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = async function () {
          try {
            var parsed = JSON.parse(String(reader.result || '{}'));
            await AG.api('/api/admin?action=import', { method: 'POST', body: { backup: parsed } });
            await AG.app.loadSnapshot();
            AG.toast('Sauvegarde restaurée !', 'success');
            AG.app.renderCurrentView();
          } catch (err) { AG.toast('Import impossible : ' + err.message, 'error'); }
        };
        reader.readAsText(file);
      });
    }
  };
})();
