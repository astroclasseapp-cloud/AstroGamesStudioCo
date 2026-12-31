# Déploiement d’AstroGames Studio sur Vercel

Ce projet est une application web full-stack **sans étape de build** (Vercel installe seul la dépendance `@vercel/blob` au déploiement, 6 fonctions serverless dans `api/` — bien en dessous de la limite de 12 du plan gratuit Vercel Hobby).

## 1. Connexion par défaut (Super-Admin)

- **Identifiant** : `Astroclasse`
- **Mot de passe** : `Robin2012!` — fixe, il ne peut pas être remplacé *(hashé avec `scrypt` + sel aléatoire dans le stockage)*. Le compte est resynchronisé automatiquement avec ce mot de passe, même s'il existait déjà avec un ancien. Aucune variable d'environnement n'est nécessaire.
- Seul le compte `Astroclasse` peut :
  - Ajouter / modifier / supprimer des comptes utilisateurs et leurs mots de passe
  - Attribuer des rôles (`Admin`, `Lead Dev`, `Développeur`, `Designer`, `Builder`, `Recruteur`, `Modérateur`, `Observateur`)
  - Gérer les permissions d’accès par onglet
  - Modifier les paramètres globaux du studio et exporter/importer les sauvegardes JSON
  - Créer des salons dans le chat et consulter le journal d’audit
  - Accéder à l’onglet privé **Logiciels** (invisible et bloqué en `403` pour tous les autres comptes)

Les listes de tâches, notes, jeux, revenus, commissions, logiciels et messages démarrent **vides** : aucune donnée d’exemple n’est injectée.

## 2. Déployer en 2 minutes sur Vercel

1. Poussez ce dépôt sur GitHub.
2. Allez sur [vercel.com/new](https://vercel.com/new) et importez `AstroGamesStudioCo`.
3. Laissez **Framework Preset** sur **Other**, **Build Command** vide, et **Output Directory** sur `public` (ou par défaut).
4. Cliquez sur **Deploy** : le site fonctionne immédiatement !

## 3. Variables d’environnement recommandées (Settings → Environment Variables)

| Variable | Utilité | Obligatoire ? |
| --- | --- | --- |
| `SESSION_SECRET` | Chaîne aléatoire (32+ caractères) pour signer les cookies de session. Facultatif : sans elle, un secret stable est dérivé du projet, la connexion marche quand même | Optionnel |
| `BLOB_READ_WRITE_TOKEN` ou `BLOB_STORE_ID` | Connexion au Store Vercel Blob. Lier le Store au projet crée l'une ou l'autre (`BLOB_STORE_ID` = authentification OIDC, sans token) | **Recommandé** |
| `BLOB_ACCESS` | `private` (défaut) ou `public`. Le site détecte et corrige tout seul une erreur de type, mais définissez-la pour supprimer l'avertissement dans les logs | Optionnel |
| `UPSTASH_REDIS_REST_URL` | URL REST d’Upstash Redis (fallback permanent après Blob) | Optionnel |
| `UPSTASH_REDIS_REST_TOKEN` | Token REST d’Upstash Redis (fallback permanent après Blob) | Optionnel |
| `IP_BLOCKLIST_DISABLED` | Mettez `1` pour ignorer la liste de blocage d’IP à la connexion (déblocage d’urgence si vous vous êtes enfermé dehors) | Optionnel |
| `ROBLOX_COOKIE` | Cookie `.ROBLOSECURITY` d’un compte lecture seule pour afficher les fonds Robux privés du groupe | Optionnel |

> Ajoutez un Store **Blob** dans l’onglet **Storage** de Vercel puis liez-le au projet : les comptes, messages, tâches, notes et revenus sont enregistrés dans `astrogames/studio-v2.json`. Sans Blob, Redis/KV reste pris en charge comme repli. Sans stockage permanent, l’application utilise `/tmp` (temporaire lors des cold starts).
>
> **Store Blob privé recommandé** : ce fichier contient les comptes (hash des mots de passe), les messages et les revenus. Créez le Store en mode **Private**. Si vous avez créé un Store **Public**, ajoutez `BLOB_ACCESS=public` (les données seront alors lisibles par quiconque connaît l’URL du fichier).

## 4. API Roblox intégrées (18 endpoints via `/api/roblox`)

Toutes les requêtes passent par le proxy serverless sécurisé (protégé par session, anti-CORS, validation stricte des IDs, cache TTL intelligent) :

- **Utilisateurs** : profil complet par pseudo ou ID, recherche, amis & compteurs, abonnés/abonnements, historique des pseudos, présence en ligne, avatars headshot/full, groupes, jeux créés, badges.
- **Jeux & Univers** : résolution `Place ID → Universe ID`, fiche jeu complète (CCU, visites, favoris, votes likes/dislikes, icône, miniatures), gamepasses, badges d’univers, serveurs publics actifs (joueurs/ping/FPS), rafraîchissement en lot.
- **Groupes & Économie** : fiche groupe complète, hiérarchie des rôles, membres paginés filtrables par rôle avec avatars, jeux du groupe importables en 1 clic, détails d’assets/catalogue, fonds Robux du groupe (si `ROBLOX_COOKIE` défini).
- **Santé API** : ping parallèle de latence sur 8 hôtes officiels Roblox.


## 5. Console d’administration (réservée au fondateur et aux administrateurs)

Une fois connecté avec un compte **Fondateur** ou **Administrateur**, la barre latérale affiche six sections supplémentaires (repliables) :

- **Console admin** : tableau de bord (score de sécurité, alertes, matrice des risques, échéances, activité), agenda et recherche globale.
- **Mes commissions** (fondateur uniquement) : suivi de tes missions de développeur **payées par tes clients** (distinct de l’onglet « Commissions » du studio, qui concerne les commissions de recrutement versées). Kanban Prospect → Devis → En cours → Livré → Payé, montant convenu, acompte, frais/taxe (ex. 30 % Roblox), échéance, et synthèse par monnaie (Robux, euro, dollar — jamais additionnées) : reste à encaisser, encaissé net, graphique sur 12 mois, meilleurs clients. Les échéances alimentent l’agenda et les alertes. Les autres administrateurs ne voient ni l’onglet, ni les données (liste, recherche, agenda, compteurs, API) : l’API répond 403, et le journal d’audit n’enregistre jamais le titre ni le client.
- **Notes & registres** : notes administratives, journal de bord, décisions, tâches admin (kanban), réunions, politiques, checklists (avec modèles).
- **Juridique & finances** : contrats et documents légaux (alerte avant échéance), budget et dépenses, contacts clés.
- **Équipe & accès** : suivi des membres, registre des accès (double authentification, revues périodiques).
- **Cybersécurité** : centre de sécurité (score + plan d’action), surveillance des connexions (force brute), comptes et sessions (désactivation, déconnexion générale), pare-feu IP, incidents, risques, journal d’audit (filtres, export, empreinte SHA-256), configuration, et une **boîte à outils** (générateur et testeur de mots de passe, vérification de fuite, hash/HMAC, encodeurs, décodeur JWT, générateurs de secrets, TOTP, analyseur d’en-têtes, scanner de secrets, inspecteur de lien).
- **Système** : sauvegarde complète en JSON (fondateur), exports CSV/JSON par registre, explorateur de l’API.

Toutes ces pages s’appuient sur **une seule fonction serverless** : `api/v2.js` (le plan Hobby de Vercel est limité à 12 fonctions). Elle expose plus de 140 routes, appelables par `/api/v2?route=<chemin>` ou `/api/v2/<chemin>` ; la liste complète est dans `GET /api/v2?route=system/endpoints` et dans l’onglet **Système → API v2**. Seule `system/ping` est publique : tout le reste exige une session fondateur/administrateur (HTTP 401 sinon, 403 pour les autres rôles).

Notes de fonctionnement :

- Les actions sensibles (blocage d’IP, désactivation de compte, déconnexion générale, sauvegarde) sont **réservées au fondateur** et inscrites au journal d’audit avec l’adresse IP et le navigateur.
- La liste de blocage d’IP s’applique à la **page de connexion** (filtre applicatif, pas un pare-feu réseau).
- Le mot de passe du compte `Astroclasse` est fixe (`Robin2012!`) et n’est pas modifiable depuis le site. Il est écrit dans le code du dépôt : toute personne qui peut lire le dépôt le connaît. Le centre de sécurité l’indique comme point à améliorer.
- Seul outil qui contacte un service externe : la vérification de fuite de mot de passe (api.pwnedpasswords.com, méthode k-anonymat : seuls 5 caractères d’une empreinte SHA-1 sont envoyés).

## 6. Dépannage Blob

Ouvrez `/api/health` sur votre site :

- `storageMode: "tmp"` → ni `BLOB_READ_WRITE_TOKEN` ni `BLOB_STORE_ID` n'est vu (les deux modes d'authentification sont acceptés) : liez le Store au projet (Storage → Connect Project), vérifiez `BLOB_READ_WRITE_TOKEN` pour Production/Preview/Development, puis **redéployez**.
- `blob.ok: false` → le champ `blob.error` donne la cause exacte (token invalide, Store supprimé, etc.).
- `blob.ok: true` → Blob fonctionne.
