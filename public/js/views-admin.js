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
            '<div class="field"><label class="field-label">' + (isEdit ? 'Nouveau mot de passe (laisser vide pour garder)' : 'Mot de passe * (6 car. min.)') + '</label><input class="input" id="um-password" type="password" ' + (isEdit ? '' : 'required') + ' placeholder="••••••••" /></div>' +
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
          '<form id="pwd-change-form">' +
            '<h3 class="serif" style="font-size:18px;margin-bottom:10px;">Changer mon mot de passe</h3>' +
            '<div class="field"><label class="field-label">Mot de passe actuel</label><input class="input" id="pw-cur" type="password" required /></div>' +
            '<div class="field"><label class="field-label">Nouveau mot de passe (6 car. min.)</label><input class="input" id="pw-new" type="password" required /></div>' +
            '<button class="btn btn-secondary" type="submit">' + I('lock', 14) + ' Mettre à jour mon mot de passe</button>' +
          '</form>' +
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

      (isOwner
        ? '<div class="card mt-4">' +
            '<div class="card-header"><div><h2 class="card-title">Hébergement Vercel & Sauvegardes</h2><div class="card-subtitle">État de la base de données et des clés de sécurité</div></div></div>' +
            '<div class="grid-3 mb-3">' +
              '<div class="callout ' + (st.storageMode === 'kv' ? 'callout-sage' : 'callout-amber') + '"><div><strong>Stockage :</strong><br>' + (st.storageMode === 'kv' ? 'Upstash Redis / Vercel KV (Permanent)' : 'Temporaire /tmp (à connecter à Redis)') + '</div></div>' +
              '<div class="callout ' + (!st.usingDefaultSecret ? 'callout-sage' : 'callout-amber') + '"><div><strong>SESSION_SECRET :</strong><br>' + (!st.usingDefaultSecret ? 'Personnalisé (Sécurisé)' : 'Valeur par défaut (à définir sur Vercel)') + '</div></div>' +
              '<div class="callout ' + (st.robloxCookieConfigured ? 'callout-sage' : '') + '"><div><strong>ROBLOX_COOKIE :</strong><br>' + (st.robloxCookieConfigured ? 'Configuré (fonds groupe live)' : 'Optionnel (non défini)') + '</div></div>' +
            '</div>' +
            '<div style="display:flex;gap:10px;flex-wrap:wrap;">' +
              '<button class="btn btn-secondary" id="backup-export-btn">' + I('download', 14) + ' Exporter sauvegarde complète (.json)</button>' +
              '<label class="btn btn-secondary" style="cursor:pointer;">' + I('upload', 14) + ' Restaurer sauvegarde JSON<input type="file" id="backup-import-inp" accept=".json,application/json" style="display:none;" /></label>' +
            '</div>' +
          '</div>'
        : '');

    document.getElementById('set-theme-light').addEventListener('click', function () { AG.setTheme('light'); AG.views.renderSettings(el); });
    document.getElementById('set-theme-dark').addEventListener('click', function () { AG.setTheme('dark'); AG.views.renderSettings(el); });

    document.getElementById('pwd-change-form').addEventListener('submit', async function (e) {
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
