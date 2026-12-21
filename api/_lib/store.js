'use strict';

const fs = require('fs');
const path = require('path');
const { hashPassword, ALL_PERMISSIONS } = require('./auth');
const { makeId } = require('./http');

const STORE_KEY = 'astrogames:studio:v1';
const TMP_PATH = path.join(process.env.TMPDIR || process.env.TEMP || '/tmp', 'astrogames_studio_v1.json');

let memoryStore = null;

function getKvConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
  if (url && token) {
    return { url: url.replace(/\/+$/, ''), token: token };
  }
  return null;
}

function getStorageMode() {
  return getKvConfig() ? 'kv' : 'tmp';
}

function buildSeedData() {
  const now = new Date();
  const iso = function (daysAgo, hour) {
    const d = new Date(now.getTime() - daysAgo * 86400000);
    if (hour !== undefined) d.setHours(hour, 15, 0, 0);
    return d.toISOString();
  };
  const dateOnly = function (daysOffset) {
    const d = new Date(now.getTime() + daysOffset * 86400000);
    return d.toISOString().slice(0, 10);
  };
  const monthKey = function (monthsAgo) {
    const d = new Date(now.getFullYear(), now.getMonth() - monthsAgo, 1);
    return d.toISOString().slice(0, 7);
  };

  const initialPassword = process.env.ADMIN_INITIAL_PASSWORD || 'Robin2012!';

  const owner = {
    id: 'usr_astroclasse',
    username: 'Astroclasse',
    displayName: 'Astroclasse',
    passwordHash: hashPassword(initialPassword),
    role: 'owner',
    title: 'Fondateur & Directeur Studio',
    robloxUsername: 'Astroclasse',
    robloxUserId: null,
    avatarUrl: '',
    email: '',
    splitPercent: 40,
    permissions: ALL_PERMISSIONS.slice(),
    active: true,
    isPrimaryOwner: true,
    createdAt: iso(90, 10),
    lastLoginAt: null
  };

  const games = [
    {
      id: 'game_brookhaven_demo',
      title: 'Astro RP (Exemple live)',
      subtitle: 'Jeu vitrine connecté à l’API Roblox pour tester les stats temps réel',
      placeId: '4924922222',
      universeId: '1686885941',
      status: 'live',
      genre: 'Roleplay',
      targetCcu: 500,
      notes: 'Exemple pré-configuré — remplacez par le Place ID de votre jeu AstroGames Studio.',
      createdAt: iso(45),
      liveCache: null
    },
    {
      id: 'game_doors_demo',
      title: 'Doors — Démo API',
      subtitle: 'Modèle de suivi CCU, votes, gamepasses et serveurs publics',
      placeId: '6516141723',
      universeId: '2440500124',
      status: 'live',
      genre: 'Horror',
      targetCcu: 250,
      notes: 'Cliquez sur « Actualiser via Roblox » pour charger les données en direct.',
      createdAt: iso(30),
      liveCache: null
    },
    {
      id: 'game_studio_wip',
      title: 'Projet Nova (En dev)',
      subtitle: 'Prochain simulateur spatial d’AstroGamesStudioCo',
      placeId: '',
      universeId: '',
      status: 'development',
      genre: 'Simulator',
      targetCcu: 1000,
      notes: 'Ajoutez son Place ID dès que l’expérience Roblox est publiée.',
      createdAt: iso(12),
      liveCache: null
    }
  ];

  const revenues = [
    {
      id: makeId('rev'),
      gameId: 'game_studio_wip',
      gameTitle: 'Astro Obby v2',
      source: 'gamepasses',
      grossRobux: 84000,
      marketplaceFee: true,
      netRobux: 58800,
      date: monthKey(5) + '-18',
      notes: 'Pack VIP & Gravité cosmique',
      createdBy: 'Astroclasse',
      createdAt: iso(150)
    },
    {
      id: makeId('rev'),
      gameId: 'game_studio_wip',
      gameTitle: 'Astro Obby v2',
      source: 'dev_products',
      grossRobux: 112000,
      marketplaceFee: true,
      netRobux: 78400,
      date: monthKey(4) + '-21',
      notes: 'Skips de stage & boosts x2',
      createdBy: 'Astroclasse',
      createdAt: iso(120)
    },
    {
      id: makeId('rev'),
      gameId: 'game_brookhaven_demo',
      gameTitle: 'Astro RP',
      source: 'premium',
      grossRobux: 145000,
      marketplaceFee: false,
      netRobux: 145000,
      date: monthKey(3) + '-15',
      notes: 'Engagement Premium Payouts',
      createdBy: 'Astroclasse',
      createdAt: iso(90)
    },
    {
      id: makeId('rev'),
      gameId: 'game_brookhaven_demo',
      gameTitle: 'Astro RP',
      source: 'gamepasses',
      grossRobux: 198000,
      marketplaceFee: true,
      netRobux: 138600,
      date: monthKey(2) + '-19',
      notes: 'Lancement mise à jour Hiver',
      createdBy: 'Astroclasse',
      createdAt: iso(60)
    },
    {
      id: makeId('rev'),
      gameId: 'game_brookhaven_demo',
      gameTitle: 'Astro RP',
      source: 'dev_products',
      grossRobux: 242000,
      marketplaceFee: true,
      netRobux: 169400,
      date: monthKey(1) + '-22',
      notes: 'Boutique événementielle',
      createdBy: 'Astroclasse',
      createdAt: iso(30)
    },
    {
      id: makeId('rev'),
      gameId: 'game_brookhaven_demo',
      gameTitle: 'Astro RP',
      source: 'gamepasses',
      grossRobux: 165000,
      marketplaceFee: true,
      netRobux: 115500,
      date: dateOnly(-4),
      notes: 'Mois en cours (exemple éditable)',
      createdBy: 'Astroclasse',
      createdAt: iso(4)
    }
  ];

  const commissions = [
    {
      id: makeId('com'),
      title: 'Recrutement Scripter Luau — DataStore',
      category: 'recruitment',
      developerName: 'Scripter Externe',
      recruiterName: 'Astroclasse',
      gameTitle: 'Projet Nova',
      grossRobux: 45000,
      commissionPercent: 15,
      commissionRobux: 6750,
      status: 'pending',
      dueDate: dateOnly(7),
      paidDate: '',
      notes: 'Commission de recrutement de 15 % versée après livraison du système de sauvegarde.',
      createdBy: 'Astroclasse',
      createdAt: iso(5)
    },
    {
      id: makeId('com'),
      title: 'Pack UI Boutique & HUD',
      category: 'freelance',
      developerName: 'UI Artist',
      recruiterName: 'Astroclasse',
      gameTitle: 'Astro RP',
      grossRobux: 28000,
      commissionPercent: 10,
      commissionRobux: 2800,
      status: 'approved',
      dueDate: dateOnly(3),
      paidDate: '',
      notes: 'Maquettes validées, en attente de versement group payout.',
      createdBy: 'Astroclasse',
      createdAt: iso(9)
    },
    {
      id: makeId('com'),
      title: 'Map Lobby Spatial — Recrutement Builder',
      category: 'recruitment',
      developerName: 'Builder Pro',
      recruiterName: 'Astroclasse',
      gameTitle: 'Projet Nova',
      grossRobux: 60000,
      commissionPercent: 12,
      commissionRobux: 7200,
      status: 'paid',
      dueDate: dateOnly(-10),
      paidDate: dateOnly(-8),
      notes: 'Payé via payout de groupe Roblox.',
      createdBy: 'Astroclasse',
      createdAt: iso(20)
    }
  ];

  const tasks = [
    {
      id: makeId('tsk'),
      title: 'Connecter le Group ID Roblox d’AstroGames',
      description: 'Allez dans Paramètres ou Groupe Roblox pour renseigner votre Group ID et synchroniser les rôles et jeux.',
      assignee: 'Astroclasse',
      status: 'todo',
      priority: 'high',
      category: 'Management',
      dueDate: dateOnly(2),
      createdBy: 'Astroclasse',
      createdAt: iso(2)
    },
    {
      id: makeId('tsk'),
      title: 'Créer les comptes développeurs & attribuer les rôles',
      description: 'Depuis l’onglet Équipe & Rôles, ajoutez vos membres avec leurs identifiants et permissions.',
      assignee: 'Astroclasse',
      status: 'in_progress',
      priority: 'high',
      category: 'Admin',
      dueDate: dateOnly(4),
      createdBy: 'Astroclasse',
      createdAt: iso(1)
    },
    {
      id: makeId('tsk'),
      title: 'Optimiser la boutique de Gamepasses (Projet Nova)',
      description: 'Vérifier les prix des passes, les icônes GFX et le taux de conversion.',
      assignee: 'Équipe Dev',
      status: 'review',
      priority: 'normal',
      category: 'UI/UX',
      dueDate: dateOnly(6),
      createdBy: 'Astroclasse',
      createdAt: iso(6)
    },
    {
      id: makeId('tsk'),
      title: 'Mettre en place Upstash Redis sur Vercel',
      description: 'Optionnel mais recommandé pour sauvegarder durablement les messages, notes, tâches et comptes.',
      assignee: 'Astroclasse',
      status: 'todo',
      priority: 'normal',
      category: 'Infra',
      dueDate: dateOnly(10),
      createdBy: 'Astroclasse',
      createdAt: iso(1)
    },
    {
      id: makeId('tsk'),
      title: 'Publier le cahier des charges du prochain event',
      description: 'Préparer les annonces et le planning QA avant le déploiement.',
      assignee: 'Équipe Marketing',
      status: 'done',
      priority: 'low',
      category: 'Marketing',
      dueDate: dateOnly(-2),
      createdBy: 'Astroclasse',
      createdAt: iso(14)
    }
  ];

  const notes = [
    {
      id: makeId('note'),
      title: 'Bienvenue dans le portail AstroGames',
      content: 'Seul le compte Astroclasse peut gérer les rôles, permissions et créer/supprimer des comptes utilisateurs.\n\nN’oubliez pas de configurer les variables SESSION_SECRET et Upstash Redis sur Vercel pour une persistance définitive.',
      targetPerson: 'Astroclasse',
      color: 'terracotta',
      tags: ['admin', 'important'],
      pinned: true,
      author: 'Astroclasse',
      createdAt: iso(1, 11),
      updatedAt: iso(1, 11)
    },
    {
      id: makeId('note'),
      title: 'Grille de commissions recrutement',
      content: 'Standard studio :\n• Recrutement Scripter / Lead : 12–15 %\n• Recrutement Builder / 3D : 10–12 %\n• Recrutement UI / GFX : 8–10 %\n\nValidation obligatoire avant paiement Group Payout.',
      targetPerson: 'Équipe',
      color: 'sage',
      tags: ['commissions', 'rh'],
      pinned: true,
      author: 'Astroclasse',
      createdAt: iso(3, 15),
      updatedAt: iso(3, 15)
    },
    {
      id: makeId('note'),
      title: 'Idées d’API Roblox à tester',
      content: 'Dans l’Explorateur API : testez le profil utilisateur, la présence en ligne, les gamepasses d’un univers, les serveurs publics et la santé des hôtes Roblox.',
      targetPerson: 'Équipe Dev',
      color: 'blue',
      tags: ['roblox', 'api'],
      pinned: false,
      author: 'Astroclasse',
      createdAt: iso(2, 16),
      updatedAt: iso(2, 16)
    }
  ];

  const channels = [
    { id: 'general', name: 'général', description: 'Discussions générales d’AstroGamesStudioCo' },
    { id: 'dev-roblox', name: 'dev-roblox', description: 'Luau, builds, bugs, APIs et mises à jour' },
    { id: 'commissions', name: 'commissions', description: 'Suivi des paiements, recrutements et splits' },
    { id: 'recrutement', name: 'recrutement', description: 'Profils repérés, tests et intégrations' },
    { id: 'annonces', name: 'annonces', description: 'Communications officielles du studio' }
  ];

  const messages = [
    {
      id: makeId('msg'),
      channelId: 'general',
      authorId: 'usr_astroclasse',
      authorName: 'Astroclasse',
      authorRole: 'Fondateur',
      content: 'Bienvenue sur le nouvel espace de gestion **AstroGamesStudioCo** ! Utilisez les onglets à gauche pour suivre vos jeux Roblox, gérer les commissions, partager des notes et organiser les tâches.',
      replyTo: null,
      pinned: true,
      reactions: { '🚀': ['Astroclasse'], '🔥': ['Astroclasse'] },
      createdAt: iso(0, 9)
    },
    {
      id: makeId('msg'),
      channelId: 'dev-roblox',
      authorId: 'usr_astroclasse',
      authorName: 'Astroclasse',
      authorRole: 'Fondateur',
      content: 'L’Explorateur API Roblox est prêt : on peut vérifier les CCU, les gamepasses, les badges, la présence des joueurs et la liste complète des membres du groupe.',
      replyTo: null,
      pinned: false,
      reactions: { '👍': ['Astroclasse'] },
      createdAt: iso(0, 10)
    },
    {
      id: makeId('msg'),
      channelId: 'commissions',
      authorId: 'usr_astroclasse',
      authorName: 'Astroclasse',
      authorRole: 'Fondateur',
      content: 'Pensez à passer chaque commission au statut « Validé » avant de déclencher le Group Payout.',
      replyTo: null,
      pinned: false,
      reactions: {},
      createdAt: iso(1, 14)
    }
  ];

  const auditLogs = [
    {
      id: makeId('aud'),
      actor: 'Système',
      action: 'INIT',
      details: 'Initialisation du portail AstroGamesStudioCo avec le compte fondateur Astroclasse.',
      createdAt: iso(0, 9)
    }
  ];

  return {
    version: 1,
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
    users: [owner],
    games: games,
    revenues: revenues,
    commissions: commissions,
    tasks: tasks,
    notes: notes,
    channels: channels,
    messages: messages,
    auditLogs: auditLogs
  };
}

async function kvCommand(cmdArray) {
  const cfg = getKvConfig();
  if (!cfg) return null;
  const res = await fetch(cfg.url, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + cfg.token,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(cmdArray)
  });
  if (!res.ok) {
    throw new Error('Erreur KV HTTP ' + res.status);
  }
  const data = await res.json();
  if (data && data.error) throw new Error(String(data.error));
  return data ? data.result : null;
}

async function loadStore() {
  const cfg = getKvConfig();
  if (cfg) {
    try {
      const raw = await kvCommand(['GET', STORE_KEY]);
      if (raw && typeof raw === 'string') {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.users) && parsed.users.length > 0) {
          ensureOwnerExists(parsed);
          memoryStore = parsed;
          return parsed;
        }
      }
    } catch (err) {
      console.error('KV load error, falling back:', err.message);
    }
    const seed = buildSeedData();
    try {
      await kvCommand(['SET', STORE_KEY, JSON.stringify(seed)]);
    } catch (err) {
      console.error('KV seed error:', err.message);
    }
    memoryStore = seed;
    return seed;
  }

  if (memoryStore && Array.isArray(memoryStore.users) && memoryStore.users.length > 0) {
    ensureOwnerExists(memoryStore);
    return memoryStore;
  }

  try {
    if (fs.existsSync(TMP_PATH)) {
      const raw = fs.readFileSync(TMP_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.users) && parsed.users.length > 0) {
        ensureOwnerExists(parsed);
        memoryStore = parsed;
        return parsed;
      }
    }
  } catch (_) {}

  const seed = buildSeedData();
  memoryStore = seed;
  try {
    fs.writeFileSync(TMP_PATH, JSON.stringify(seed), 'utf8');
  } catch (_) {}
  return seed;
}

function ensureOwnerExists(store) {
  const found = store.users.find(function (u) {
    return u.isPrimaryOwner === true || String(u.username || '').toLowerCase() === 'astroclasse';
  });
  if (!found) {
    const initialPassword = process.env.ADMIN_INITIAL_PASSWORD || 'Robin2012!';
    store.users.unshift({
      id: 'usr_astroclasse',
      username: 'Astroclasse',
      displayName: 'Astroclasse',
      passwordHash: hashPassword(initialPassword),
      role: 'owner',
      title: 'Fondateur & Directeur Studio',
      robloxUsername: 'Astroclasse',
      robloxUserId: null,
      avatarUrl: '',
      email: '',
      splitPercent: 40,
      permissions: ALL_PERMISSIONS.slice(),
      active: true,
      isPrimaryOwner: true,
      createdAt: new Date().toISOString(),
      lastLoginAt: null
    });
  } else {
    found.isPrimaryOwner = true;
    found.role = 'owner';
    found.active = true;
    found.permissions = ALL_PERMISSIONS.slice();
  }
}

async function saveStore(store) {
  memoryStore = store;
  const cfg = getKvConfig();
  if (cfg) {
    await kvCommand(['SET', STORE_KEY, JSON.stringify(store)]);
    return true;
  }
  try {
    fs.writeFileSync(TMP_PATH, JSON.stringify(store), 'utf8');
  } catch (_) {}
  return true;
}

function pushAudit(store, actor, action, details) {
  if (!Array.isArray(store.auditLogs)) store.auditLogs = [];
  store.auditLogs.unshift({
    id: makeId('aud'),
    actor: actor || 'Système',
    action: action || 'INFO',
    details: String(details || '').slice(0, 500),
    createdAt: new Date().toISOString()
  });
  if (store.auditLogs.length > 200) {
    store.auditLogs = store.auditLogs.slice(0, 200);
  }
}

async function getAuthenticatedUser(req, store) {
  const { getSessionPayload } = require('./auth');
  const payload = getSessionPayload(req);
  if (!payload) return null;
  const db = store || await loadStore();
  const user = db.users.find(function (u) { return u.id === payload.uid; });
  if (!user || user.active === false) return null;
  return user;
}

module.exports = {
  getStorageMode,
  getKvConfig,
  loadStore,
  saveStore,
  pushAudit,
  getAuthenticatedUser,
  buildSeedData
};
