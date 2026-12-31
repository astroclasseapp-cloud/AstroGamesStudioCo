'use strict';

// Registres de la console d'administration. Chaque collection est décrite une seule fois ici :
// l'API (api/v2.js) en tire la validation et le CRUD, et l'interface en tire les formulaires et les tableaux.

const { makeId, sanitizeText } = require('./http');

const PRIORITY = [['low', 'Basse', ''], ['normal', 'Normale', 'blue'], ['high', 'Haute', 'amber'], ['urgent', 'Urgente', 'crimson']];
const SEVERITY = [['low', 'Faible', 'sage'], ['medium', 'Moyenne', 'amber'], ['high', 'Élevée', 'crimson'], ['critical', 'Critique', 'crimson']];

function today() { return new Date().toISOString().slice(0, 10); }
function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function daysBetween(fromIso, toIso) {
  const a = Date.parse(fromIso + 'T00:00:00Z');
  const b = Date.parse(toIso + 'T00:00:00Z');
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / 86400000);
}

const COLLECTIONS = {
  adm_notes: {
    label: 'Notes administratives', singular: 'Note', icon: 'note', prefix: 'anote', layout: 'cards',
    titleField: 'title', bodyField: 'content', badgeFields: ['category'], metaFields: ['reviewDate'],
    search: ['title', 'content', 'tags'],
    fields: [
      { key: 'title', type: 'text', label: 'Titre', required: true, max: 140 },
      { key: 'category', type: 'select', label: 'Catégorie', default: 'general', options: [['general', 'Général', ''], ['legal', 'Juridique', 'blue'], ['finance', 'Finances', 'sage'], ['hr', 'RH & équipe', 'amber'], ['tech', 'Technique', 'accent'], ['security', 'Sécurité', 'crimson'], ['decision', 'Décision', 'blue'], ['other', 'Autre', '']] },
      { key: 'content', type: 'textarea', label: 'Contenu', max: 12000 },
      { key: 'confidential', type: 'bool', label: 'Confidentiel' },
      { key: 'pinned', type: 'bool', label: 'Épinglée' },
      { key: 'reviewDate', type: 'date', label: 'À relire le' },
      { key: 'tags', type: 'tags', label: 'Étiquettes' }
    ]
  },
  adm_journal: {
    label: 'Journal de bord', singular: 'Entrée', icon: 'calendar', prefix: 'jrn', layout: 'cards',
    titleField: 'title', bodyField: 'content', badgeFields: ['type'], metaFields: ['date'],
    search: ['title', 'content', 'tags'],
    fields: [
      { key: 'date', type: 'date', label: 'Date', default: 'today' },
      { key: 'title', type: 'text', label: 'Titre', required: true, max: 140 },
      { key: 'type', type: 'select', label: 'Type', default: 'info', options: [['info', 'Info', ''], ['incident', 'Incident', 'crimson'], ['decision', 'Décision', 'blue'], ['idea', 'Idée', 'accent'], ['milestone', 'Jalon', 'sage']] },
      { key: 'content', type: 'textarea', label: 'Détails', max: 8000 },
      { key: 'tags', type: 'tags', label: 'Étiquettes' }
    ]
  },
  adm_decisions: {
    label: 'Registre des décisions', singular: 'Décision', icon: 'check', prefix: 'dec', layout: 'table',
    titleField: 'title', statusField: 'status', columns: ['title', 'date', 'status', 'impact', 'decidedBy', 'reviewDate'],
    search: ['title', 'rationale', 'decidedBy'],
    fields: [
      { key: 'title', type: 'text', label: 'Décision', required: true, max: 160 },
      { key: 'date', type: 'date', label: 'Date', default: 'today' },
      { key: 'status', type: 'select', label: 'Statut', default: 'adopted', options: [['proposed', 'Proposée', 'blue'], ['adopted', 'Adoptée', 'sage'], ['postponed', 'Reportée', 'amber'], ['revoked', 'Révoquée', 'crimson']] },
      { key: 'impact', type: 'select', label: 'Impact', default: 'medium', options: SEVERITY.slice(0, 3) },
      { key: 'decidedBy', type: 'person', label: 'Décidée par' },
      { key: 'rationale', type: 'textarea', label: 'Justification', max: 4000 },
      { key: 'reviewDate', type: 'date', label: 'À revoir le' }
    ]
  },
  adm_tasks: {
    label: 'Tâches administratives', singular: 'Tâche', icon: 'tasks', prefix: 'atsk', layout: 'kanban',
    titleField: 'title', statusField: 'status', columns: ['title', 'status', 'priority', 'owner', 'dueDate', 'category'],
    search: ['title', 'notes', 'owner', 'category'],
    fields: [
      { key: 'title', type: 'text', label: 'Tâche', required: true, max: 160 },
      { key: 'status', type: 'select', label: 'Statut', default: 'todo', options: [['todo', 'À faire', ''], ['doing', 'En cours', 'blue'], ['waiting', 'En attente', 'amber'], ['done', 'Terminée', 'sage']] },
      { key: 'priority', type: 'select', label: 'Priorité', default: 'normal', options: PRIORITY },
      { key: 'owner', type: 'person', label: 'Responsable' },
      { key: 'dueDate', type: 'date', label: 'Échéance' },
      { key: 'category', type: 'text', label: 'Catégorie', max: 60 },
      { key: 'notes', type: 'textarea', label: 'Notes', max: 3000 }
    ],
    overdue: function (it) { return it.status !== 'done' && it.dueDate && it.dueDate < today(); }
  },
  adm_meetings: {
    label: 'Réunions de direction', singular: 'Réunion', icon: 'users', prefix: 'mtg', layout: 'cards',
    titleField: 'title', bodyField: 'decisions', badgeFields: [], metaFields: ['date', 'nextMeeting'],
    search: ['title', 'attendees', 'agenda', 'decisions', 'actions'],
    fields: [
      { key: 'title', type: 'text', label: 'Titre', required: true, max: 140 },
      { key: 'date', type: 'date', label: 'Date', default: 'today' },
      { key: 'attendees', type: 'text', label: 'Participants', max: 300 },
      { key: 'agenda', type: 'textarea', label: 'Ordre du jour', max: 4000 },
      { key: 'decisions', type: 'textarea', label: 'Décisions prises', max: 4000 },
      { key: 'actions', type: 'textarea', label: 'Actions à mener', max: 4000 },
      { key: 'nextMeeting', type: 'date', label: 'Prochaine réunion' }
    ]
  },
  adm_policies: {
    label: 'Politiques & procédures', singular: 'Politique', icon: 'shield', prefix: 'pol', layout: 'cards',
    titleField: 'title', bodyField: 'content', badgeFields: ['category', 'status'], metaFields: ['version', 'reviewDate'],
    search: ['title', 'content'],
    fields: [
      { key: 'title', type: 'text', label: 'Titre', required: true, max: 140 },
      { key: 'category', type: 'select', label: 'Catégorie', default: 'security', options: [['security', 'Sécurité', 'crimson'], ['access', 'Accès', 'amber'], ['data', 'Données', 'blue'], ['conduct', 'Conduite', 'sage'], ['incident', 'Incidents', 'crimson'], ['backup', 'Sauvegardes', 'accent'], ['other', 'Autre', '']] },
      { key: 'status', type: 'select', label: 'Statut', default: 'draft', options: [['draft', 'Brouillon', ''], ['active', 'En vigueur', 'sage'], ['archived', 'Archivée', 'amber']] },
      { key: 'version', type: 'text', label: 'Version', default: '1.0', max: 20 },
      { key: 'reviewDate', type: 'date', label: 'À réviser le' },
      { key: 'content', type: 'textarea', label: 'Contenu', max: 12000 }
    ]
  },
  adm_checklists: {
    label: 'Checklists', singular: 'Checklist', icon: 'tasks', prefix: 'chk', layout: 'cards',
    titleField: 'title', badgeFields: ['category'], metaFields: ['dueDate'], progressField: 'progressPct',
    search: ['title'],
    fields: [
      { key: 'title', type: 'text', label: 'Titre', required: true, max: 140 },
      { key: 'category', type: 'select', label: 'Catégorie', default: 'security', options: [['security', 'Sécurité', 'crimson'], ['onboarding', 'Arrivée membre', 'sage'], ['offboarding', 'Départ membre', 'amber'], ['launch', 'Lancement', 'accent'], ['audit', 'Audit', 'blue'], ['other', 'Autre', '']] },
      { key: 'dueDate', type: 'date', label: 'Échéance' },
      { key: 'items', type: 'checklist', label: 'Éléments' },
      { key: 'progressPct', type: 'progress', label: 'Avancement', virtual: true }
    ],
    compute: function (it) {
      const items = Array.isArray(it.items) ? it.items : [];
      const done = items.filter(function (x) { return x.done; }).length;
      return { progressPct: items.length ? Math.round(done / items.length * 100) : 0 };
    }
  },
  adm_contracts: {
    label: 'Contrats & documents légaux', singular: 'Document', icon: 'note', prefix: 'ctr', layout: 'table',
    titleField: 'title', statusField: 'status', columns: ['title', 'party', 'type', 'status', 'endDate', 'daysLeft'],
    search: ['title', 'party', 'notes'],
    fields: [
      { key: 'title', type: 'text', label: 'Intitulé', required: true, max: 160 },
      { key: 'party', type: 'text', label: 'Partie concernée', max: 120 },
      { key: 'type', type: 'select', label: 'Type', default: 'contract', options: [['contract', 'Contrat', 'blue'], ['nda', 'NDA', 'amber'], ['terms', 'CGU / règlement', 'sage'], ['license', 'Licence', 'accent'], ['invoice', 'Facture', ''], ['other', 'Autre', '']] },
      { key: 'status', type: 'select', label: 'Statut', default: 'active', options: [['draft', 'Brouillon', ''], ['active', 'En vigueur', 'sage'], ['expired', 'Expiré', 'crimson'], ['terminated', 'Résilié', 'amber']] },
      { key: 'startDate', type: 'date', label: 'Début' },
      { key: 'endDate', type: 'date', label: 'Fin / échéance' },
      { key: 'amountRobux', type: 'money', label: 'Montant (R$)' },
      { key: 'url', type: 'url', label: 'Lien du document' },
      { key: 'notes', type: 'textarea', label: 'Notes', max: 3000 },
      { key: 'daysLeft', type: 'daysLeft', label: 'Jours restants', virtual: true }
    ],
    compute: function (it) { return { daysLeft: it.endDate ? daysBetween(today(), it.endDate) : null }; }
  },
  adm_budget: {
    label: 'Budget & dépenses', singular: 'Dépense', icon: 'wallet', prefix: 'bud', layout: 'table',
    titleField: 'title', statusField: 'status', columns: ['title', 'category', 'amountRobux', 'date', 'recurring', 'status'],
    search: ['title', 'notes'],
    fields: [
      { key: 'title', type: 'text', label: 'Libellé', required: true, max: 140 },
      { key: 'category', type: 'select', label: 'Catégorie', default: 'tools', options: [['tools', 'Outils', 'blue'], ['ads', 'Publicité', 'accent'], ['payroll', 'Paies', 'sage'], ['freelance', 'Freelance', 'amber'], ['legal', 'Juridique', ''], ['hosting', 'Hébergement', 'blue'], ['other', 'Autre', '']] },
      { key: 'amountRobux', type: 'money', label: 'Montant (R$)' },
      { key: 'date', type: 'date', label: 'Date', default: 'today' },
      { key: 'recurring', type: 'select', label: 'Récurrence', default: 'none', options: [['none', 'Ponctuelle', ''], ['monthly', 'Mensuelle', 'blue'], ['yearly', 'Annuelle', 'amber']] },
      { key: 'status', type: 'select', label: 'Statut', default: 'planned', options: [['planned', 'Prévue', 'blue'], ['paid', 'Payée', 'sage'], ['cancelled', 'Annulée', '']] },
      { key: 'notes', type: 'textarea', label: 'Notes', max: 2000 }
    ]
  },
  adm_commissions: {
    label: 'Mes commissions', singular: 'Commission', icon: 'wallet', prefix: 'mcom', layout: 'kanban', ownerOnly: true,
    titleField: 'title', statusField: 'status',
    columns: ['title', 'client', 'kind', 'status', 'amount', 'balance', 'dueDate'],
    kanbanBadges: ['kind'], kanbanMeta: ['client', 'amount'],
    search: ['title', 'client', 'contact', 'channel', 'description', 'notes', 'tags'],
    fields: [
      { key: 'title', type: 'text', label: 'Mission / projet', required: true, max: 160 },
      { key: 'client', type: 'text', label: 'Client', required: true, max: 120 },
      { key: 'kind', type: 'select', label: 'Type de travail', default: 'script', options: [['script', 'Script / système', 'blue'], ['ui', 'Interface (UI)', 'accent'], ['map', 'Map / décor', 'sage'], ['model', 'Modèle 3D / animation', 'amber'], ['game', 'Jeu complet', 'crimson'], ['fix', 'Correction de bug', ''], ['other', 'Autre', '']] },
      { key: 'status', type: 'select', label: 'Statut', default: 'lead', options: [['lead', 'Prospect', ''], ['quote', 'Devis envoyé', 'blue'], ['doing', 'En cours', 'amber'], ['delivered', 'Livré · à encaisser', 'accent'], ['paid', 'Payé', 'sage'], ['cancelled', 'Annulé / refusé', 'crimson']] },
      { key: 'currency', type: 'select', label: 'Monnaie', default: 'ROBUX', options: [['ROBUX', 'Robux (R$)', 'accent'], ['EUR', 'Euro (€)', 'blue'], ['USD', 'Dollar ($)', 'sage']] },
      { key: 'amount', type: 'amount', label: 'Montant convenu', hint: 'Ce que le client te paie pour la mission.' },
      { key: 'paidAmount', type: 'amount', label: 'Déjà reçu (acompte)', hint: 'Laisse 0 tant que rien n’a été versé.' },
      { key: 'feePct', type: 'number', label: 'Frais / taxe (%)', min: 0, max: 100, default: 0, hint: 'Ex. 30 pour la taxe Roblox, ou les frais de ta plateforme de paiement.' },
      { key: 'startDate', type: 'date', label: 'Début' },
      { key: 'dueDate', type: 'date', label: 'Échéance (livraison ou paiement)' },
      { key: 'paidDate', type: 'date', label: 'Payé le', hint: 'Sert au graphique des encaissements par mois.' },
      { key: 'channel', type: 'text', label: 'Canal (Discord, Roblox…)', max: 60 },
      { key: 'contact', type: 'text', label: 'Contact du client', max: 160 },
      { key: 'url', type: 'url', label: 'Lien (brief, devis, jeu)' },
      { key: 'description', type: 'textarea', label: 'Détails de la mission', max: 3000 },
      { key: 'notes', type: 'textarea', label: 'Notes privées', max: 3000 },
      { key: 'tags', type: 'tags', label: 'Étiquettes' },
      { key: 'netAmount', type: 'amount', label: 'Net estimé', virtual: true },
      { key: 'balance', type: 'amount', label: 'Reste à encaisser', virtual: true }
    ],
    compute: function (it) {
      const amount = Number(it.amount) || 0;
      const paid = Number(it.paidAmount) || 0;
      const keep = 1 - (Number(it.feePct) || 0) / 100;
      const open = it.status === 'doing' || it.status === 'delivered';
      const received = it.status === 'paid' ? Math.max(amount, paid) : paid;
      return {
        netAmount: round2(amount * keep),
        balance: open ? round2(Math.max(0, amount - paid)) : 0,
        receivedAmount: round2(received),
        receivedNet: round2(received * keep),
        isLate: Boolean(open && it.dueDate && it.dueDate < today())
      };
    },
    overdue: function (it) { return (it.status === 'doing' || it.status === 'delivered') && Boolean(it.dueDate) && it.dueDate < today(); }
  },
  adm_contacts: {
    label: 'Contacts clés', singular: 'Contact', icon: 'userPlus', prefix: 'ctc', layout: 'table',
    titleField: 'name', columns: ['name', 'organization', 'type', 'email', 'url'],
    search: ['name', 'organization', 'email', 'notes'],
    fields: [
      { key: 'name', type: 'text', label: 'Nom', required: true, max: 120 },
      { key: 'organization', type: 'text', label: 'Organisation', max: 120 },
      { key: 'type', type: 'select', label: 'Type', default: 'partner', options: [['lawyer', 'Juriste', 'blue'], ['accountant', 'Comptable', 'sage'], ['platform', 'Plateforme', 'accent'], ['partner', 'Partenaire', 'amber'], ['freelancer', 'Freelance', ''], ['other', 'Autre', '']] },
      { key: 'email', type: 'text', label: 'E-mail', max: 160 },
      { key: 'url', type: 'url', label: 'Site / profil' },
      { key: 'notes', type: 'textarea', label: 'Notes', max: 2000 }
    ]
  },
  adm_members: {
    label: 'Suivi des membres', singular: 'Membre', icon: 'users', prefix: 'mbr', layout: 'table',
    titleField: 'member', statusField: 'status', columns: ['member', 'role', 'status', 'performance', 'joinDate', 'nextReview'],
    search: ['member', 'role', 'notes'],
    fields: [
      { key: 'member', type: 'person', label: 'Membre', required: true },
      { key: 'role', type: 'text', label: 'Rôle / poste', max: 100 },
      { key: 'status', type: 'select', label: 'Statut', default: 'active', options: [['trial', 'Période d’essai', 'amber'], ['active', 'Actif', 'sage'], ['leave', 'En congé', 'blue'], ['alumni', 'Parti', '']] },
      { key: 'performance', type: 'select', label: 'Évaluation', default: 'good', options: [['excellent', 'Excellent', 'sage'], ['good', 'Bon', 'blue'], ['average', 'Moyen', 'amber'], ['poor', 'À améliorer', 'crimson']] },
      { key: 'joinDate', type: 'date', label: 'Arrivée' },
      { key: 'nextReview', type: 'date', label: 'Prochain point' },
      { key: 'notes', type: 'textarea', label: 'Notes internes', max: 4000 }
    ]
  },
  adm_access: {
    label: 'Registre des accès', singular: 'Accès', icon: 'lock', prefix: 'acc', layout: 'table',
    titleField: 'service', columns: ['service', 'accountName', 'owner', 'level', 'mfa', 'nextReview', 'reviewStatus'],
    search: ['service', 'accountName', 'owner', 'holders', 'notes'],
    fields: [
      { key: 'service', type: 'text', label: 'Service (Roblox, GitHub, Vercel…)', required: true, max: 100 },
      { key: 'accountName', type: 'text', label: 'Compte / identifiant', max: 120 },
      { key: 'owner', type: 'person', label: 'Propriétaire' },
      { key: 'holders', type: 'text', label: 'Qui y a accès', max: 300 },
      { key: 'level', type: 'select', label: 'Niveau', default: 'admin', options: [['owner', 'Propriétaire', 'crimson'], ['admin', 'Admin', 'amber'], ['member', 'Membre', 'blue'], ['readonly', 'Lecture seule', 'sage']] },
      { key: 'mfa', type: 'bool', label: 'Double authentification activée' },
      { key: 'lastReview', type: 'date', label: 'Dernière revue' },
      { key: 'nextReview', type: 'date', label: 'Prochaine revue' },
      { key: 'notes', type: 'textarea', label: 'Notes (jamais de mot de passe ici)', max: 2000 },
      { key: 'reviewStatus', type: 'reviewStatus', label: 'Revue', virtual: true }
    ],
    compute: function (it) {
      if (!it.nextReview) return { reviewStatus: 'none' };
      const d = daysBetween(today(), it.nextReview);
      return { reviewStatus: d < 0 ? 'overdue' : d <= 14 ? 'soon' : 'ok' };
    }
  },
  adm_incidents: {
    label: 'Incidents', singular: 'Incident', icon: 'alert', prefix: 'inc', layout: 'kanban',
    titleField: 'title', statusField: 'status', columns: ['title', 'severity', 'status', 'category', 'date', 'detectedBy'],
    search: ['title', 'description', 'resolution', 'rootCause'],
    fields: [
      { key: 'title', type: 'text', label: 'Incident', required: true, max: 160 },
      { key: 'severity', type: 'select', label: 'Gravité', default: 'medium', options: SEVERITY },
      { key: 'status', type: 'select', label: 'Statut', default: 'open', options: [['open', 'Ouvert', 'crimson'], ['investigating', 'En analyse', 'amber'], ['contained', 'Contenu', 'blue'], ['resolved', 'Résolu', 'sage'], ['postmortem', 'Post-mortem fait', '']] },
      { key: 'category', type: 'select', label: 'Catégorie', default: 'security', options: [['security', 'Sécurité', 'crimson'], ['outage', 'Panne', 'amber'], ['data', 'Données', 'blue'], ['abuse', 'Abus / exploit', 'crimson'], ['other', 'Autre', '']] },
      { key: 'date', type: 'date', label: 'Date', default: 'today' },
      { key: 'detectedBy', type: 'person', label: 'Détecté par' },
      { key: 'description', type: 'textarea', label: 'Description', max: 5000 },
      { key: 'rootCause', type: 'text', label: 'Cause racine', max: 300 },
      { key: 'resolution', type: 'textarea', label: 'Résolution / actions', max: 5000 }
    ]
  },
  adm_risks: {
    label: 'Registre des risques', singular: 'Risque', icon: 'shield', prefix: 'rsk', layout: 'table',
    titleField: 'title', statusField: 'status', columns: ['title', 'category', 'likelihood', 'impact', 'score', 'status', 'owner'],
    search: ['title', 'mitigation', 'owner'],
    fields: [
      { key: 'title', type: 'text', label: 'Risque', required: true, max: 160 },
      { key: 'category', type: 'select', label: 'Catégorie', default: 'security', options: [['security', 'Sécurité', 'crimson'], ['legal', 'Juridique', 'blue'], ['finance', 'Finances', 'sage'], ['operations', 'Opérations', 'amber'], ['reputation', 'Réputation', 'accent'], ['people', 'Équipe', '']] },
      { key: 'likelihood', type: 'number', label: 'Probabilité (1-5)', min: 1, max: 5, default: 3 },
      { key: 'impact', type: 'number', label: 'Impact (1-5)', min: 1, max: 5, default: 3 },
      { key: 'status', type: 'select', label: 'Statut', default: 'open', options: [['open', 'Ouvert', 'crimson'], ['mitigating', 'En traitement', 'amber'], ['accepted', 'Accepté', 'blue'], ['closed', 'Clos', 'sage']] },
      { key: 'owner', type: 'person', label: 'Responsable' },
      { key: 'mitigation', type: 'textarea', label: 'Mesures de réduction', max: 4000 },
      { key: 'reviewDate', type: 'date', label: 'À revoir le' },
      { key: 'score', type: 'score', label: 'Score', virtual: true }
    ],
    compute: function (it) { return { score: Math.round(Number(it.likelihood || 0) * Number(it.impact || 0)) }; }
  }
};

// Modèles de checklists prêts à l'emploi (POST adm_checklists/from-template).
const CHECKLIST_TEMPLATES = {
  'durcissement-securite': {
    title: 'Durcissement sécurité du studio', category: 'security',
    items: ['Activer la double authentification sur le compte Roblox du fondateur', 'Activer la double authentification sur GitHub', 'Activer la double authentification sur Vercel', 'Vérifier la liste des membres du groupe Roblox et leurs rangs', 'Retirer les accès des anciens membres', 'Contrôler le registre des accès (revue trimestrielle)', 'Exporter une sauvegarde complète du portail', 'Vérifier le journal des connexions et les échecs répétés', 'Vérifier qu’aucun secret n’est présent dans le dépôt GitHub', 'Renouveler les clés et jetons exposés']
  },
  'arrivee-membre': {
    title: 'Arrivée d’un nouveau membre', category: 'onboarding',
    items: ['Créer son compte sur le portail avec le bon rôle', 'Lui donner le rang adapté dans le groupe Roblox', 'Lui faire lire le règlement et les politiques', 'Signer le NDA si nécessaire', 'L’ajouter au Discord et aux bons salons', 'Planifier un point à 2 semaines']
  },
  'depart-membre': {
    title: 'Départ d’un membre', category: 'offboarding',
    items: ['Désactiver son compte sur le portail', 'Retirer son rang dans le groupe Roblox', 'Révoquer ses accès (GitHub, Vercel, Discord, outils)', 'Récupérer les fichiers et assets en cours', 'Solder les commissions et paies dues', 'Mettre à jour le registre des accès']
  },
  'lancement-jeu': {
    title: 'Lancement d’un jeu', category: 'launch',
    items: ['Tests de charge et correctifs bloquants', 'Page du jeu : miniature, description, tags', 'Monétisation et prix vérifiés', 'Annonce préparée (Discord, réseaux)', 'Plan de support et de modération', 'Sauvegarde du projet avant la sortie']
  },
  'audit-mensuel': {
    title: 'Audit administratif mensuel', category: 'audit',
    items: ['Relire les revenus et dépenses du mois', 'Vérifier les contrats qui arrivent à échéance', 'Faire le point sur les incidents ouverts', 'Mettre à jour le registre des risques', 'Relire le journal d’audit du portail', 'Planifier les actions du mois suivant']
  }
};

// ---------- validation ----------

function sanitizeTags(raw) {
  const list = Array.isArray(raw) ? raw : String(raw || '').split(',');
  const out = [];
  list.forEach(function (t) {
    const s = String(t || '').trim().slice(0, 30);
    if (s && out.indexOf(s) === -1 && out.length < 12) out.push(s);
  });
  return out;
}

function sanitizeChecklist(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 80).map(function (x) {
    return { text: sanitizeText(x && x.text, 200), done: Boolean(x && x.done) };
  }).filter(function (x) { return x.text; });
}

function coerce(f, raw) {
  switch (f.type) {
    case 'text': case 'person': return sanitizeText(raw, f.max || 160);
    case 'textarea': return sanitizeText(raw, f.max || 4000);
    case 'url': {
      const s = sanitizeText(raw, 400);
      return /^https?:\/\//i.test(s) ? s : '';
    }
    case 'select': {
      const v = String(raw === undefined || raw === null ? '' : raw);
      return f.options.some(function (o) { return o[0] === v; }) ? v : (f.default || f.options[0][0]);
    }
    case 'number': case 'money': {
      let n = Number(raw);
      if (!Number.isFinite(n)) n = Number(f.default || 0);
      if (f.min !== undefined) n = Math.max(f.min, n);
      if (f.max !== undefined) n = Math.min(f.max, n);
      return f.type === 'money' ? Math.max(0, Math.round(n)) : n;
    }
    case 'amount': {
      const n = Number(raw);
      return Number.isFinite(n) ? Math.min(1e9, Math.max(0, round2(n))) : 0;
    }
    case 'date': {
      const s = String(raw || '').slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
    }
    case 'bool': return raw === true || raw === 'true' || raw === 1 || raw === '1';
    case 'tags': return sanitizeTags(raw);
    case 'checklist': return sanitizeChecklist(raw);
    default: return raw;
  }
}

function defaultFor(f) {
  if (f.default === 'today') return today();
  if (f.default !== undefined) return f.default;
  switch (f.type) {
    case 'bool': return false;
    case 'number': case 'money': case 'amount': return 0;
    case 'tags': case 'checklist': return [];
    case 'select': return f.options[0][0];
    default: return '';
  }
}

function editableFields(def) { return def.fields.filter(function (f) { return !f.virtual; }); }

// Valide un corps de requête. mode = 'create' | 'update'. Retourne { values } ou { error }.
function validate(def, body, mode) {
  const values = {};
  const fields = editableFields(def);
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i];
    const present = body && Object.prototype.hasOwnProperty.call(body, f.key);
    if (present) values[f.key] = coerce(f, body[f.key]);
    else if (mode === 'create') values[f.key] = defaultFor(f);
    if (f.required && (mode === 'create' || present) && !values[f.key]) {
      return { error: 'Le champ « ' + f.label + ' » est obligatoire.' };
    }
  }
  return { values: values };
}

function withVirtuals(def, item) {
  return def.compute ? Object.assign({}, item, def.compute(item)) : item;
}

// Registres visibles pour un utilisateur : ceux marqués ownerOnly sont réservés au fondateur.
function visibleNames(isOwner) {
  return Object.keys(COLLECTIONS).filter(function (n) { return isOwner || !COLLECTIONS[n].ownerOnly; });
}

// Description sérialisable (sans fonctions) envoyée à l'interface.
function publicMeta(isOwner) {
  const out = {};
  visibleNames(isOwner).forEach(function (name) {
    const d = COLLECTIONS[name];
    out[name] = {
      name: name, label: d.label, singular: d.singular, icon: d.icon, layout: d.layout, ownerOnly: Boolean(d.ownerOnly),
      titleField: d.titleField, statusField: d.statusField || null, bodyField: d.bodyField || null,
      badgeFields: d.badgeFields || [], metaFields: d.metaFields || [], columns: d.columns || null,
      kanbanBadges: d.kanbanBadges || null, kanbanMeta: d.kanbanMeta || null,
      progressField: d.progressField || null, fields: d.fields
    };
  });
  return out;
}

function newItem(def, values, actor) {
  const now = new Date().toISOString();
  return Object.assign({ id: makeId(def.prefix), createdAt: now, updatedAt: now, createdBy: actor || '' }, values);
}

module.exports = {
  COLLECTIONS, CHECKLIST_TEMPLATES, validate, withVirtuals, publicMeta, visibleNames, newItem, editableFields,
  today, daysBetween, round2
};
