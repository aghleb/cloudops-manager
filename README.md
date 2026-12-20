# CloudOps Manager

Mini-projet CIM 2026–2027 : une mini-console cloud pour suivre les projets, les serveurs et les applications d’une entreprise, superviser leur charge (CPU, RAM) et traiter les alertes.

| Couche | Technologies |
| --- | --- |
| Frontend | Next.js 15 (App Router), React 19, TypeScript. Graphiques en SVG, sans bibliothèque externe. |
| Backend | NestJS 11, API REST, TypeScript, `@nestjs/schedule` pour le simulateur de mesures. |
| Données | PostgreSQL 16, TypeORM, migrations versionnées. |
| Sécurité | JWT (cookie `HttpOnly`), Guards NestJS, contrôle d’accès par rôle, mots de passe hachés avec scrypt. |
| Infrastructure | Docker, Docker Compose (frontend, backend, PostgreSQL), volume persistant. |

## Modules fonctionnels

| Module | Contenu |
| --- | --- |
| Authentification | Connexion, compte Admin initial créé au premier démarrage, création de comptes par l’Admin, rôles Admin / DevOps / Viewer, profil (nom, mot de passe). |
| Projets | CRUD, équipes, affectations, environnements `dev` / `staging` / `prod`, filtres par nom, équipe et environnement. |
| Serveurs | CRUD de fiches VPS/VM : fournisseur, région, CPU, RAM, stockage, IP, statut, projet. Filtres par nom/IP, fournisseur, statut et projet. |
| Applications | Applications déclarées sur un serveur : version, environnement du projet, statut. Filtres par nom, serveur, statut et environnement. |
| Monitoring | Une carte par serveur (CPU, RAM, disponibilité 24 h), historique sur 15 min, 1 h, 6 h ou 24 h, courbes CPU / RAM / disponibilité avec les seuils, rafraîchissement automatique toutes les 10 s. |
| Alertes | Seuils configurables par serveur (CPU ou RAM, gravité, activation), déclenchement automatique, historique des incidents, acquittement et résolution. |
| Dashboard | Compteurs (projets, serveurs, applications, alertes actives), indicateurs (CPU/RAM moyens, disponibilité, serveurs injoignables), graphiques et filtres par projet et fournisseur. |
| Déploiement | Dockerfiles, `compose.yaml`, variables d’environnement, base persistante. |

## Rôles

| Rôle | Autorisations |
| --- | --- |
| Admin | Tout : comptes et rôles, équipes, projets, serveurs, applications, seuils, alertes, mesures manuelles. |
| DevOps | Gère serveurs, applications, seuils et alertes (acquitter, résoudre), saisit des mesures manuelles. Consulte tout le reste. |
| Viewer | Lecture seule : dashboard, monitoring, projets, serveurs, applications, alertes et seuils. |

L’API vérifie le rôle à chaque requête. Le frontend masque en plus les actions non autorisées.

## Démarrer

### Windows

1. Ouvrir Docker Desktop et attendre le démarrage du moteur.
2. Ouvrir PowerShell dans le dossier `cloudops-manager` puis exécuter :

```powershell
powershell -ExecutionPolicy Bypass -File .\demarrer.ps1
```

Le script génère un fichier `.env` (secrets aléatoires) au premier lancement, puis lance `docker compose`. Ouvrir <http://localhost:3000>. Si le port 3000 est occupé, ajouter `-Port 3005` au premier lancement ou modifier `WEB_PORT` dans `.env`.

### Linux, macOS ou VM

```sh
cp .env.example .env
# Renseigner POSTGRES_PASSWORD, JWT_SECRET (32 octets ou plus), ADMIN_PASSWORD et DEMO_PASSWORD (12 à 128 caractères)
docker compose up --build -d --wait
docker compose ps
```

Générer un secret : `openssl rand -hex 32`.

`docker compose down` arrête les services. Le volume PostgreSQL conserve toutes les données. Pour repartir de zéro : `docker compose down -v`.

### Comptes

- **Admin** : `ADMIN_EMAIL` et `ADMIN_PASSWORD` du fichier `.env` (`admin@cloudops.local` par défaut). Le rôle de ce compte est protégé. Modifier `ADMIN_PASSWORD` après l’initialisation ne change pas le mot de passe enregistré : utiliser « Mon profil ».
- **Démonstration** (si `SEED_DEMO=true`) : `devops@cloudops.local` et `viewer@cloudops.local`, mot de passe `DEMO_PASSWORD`.

### Variables d’environnement

| Variable | Rôle | Défaut |
| --- | --- | --- |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Base PostgreSQL (mot de passe obligatoire) | `cloudops`, `cloudops` |
| `JWT_SECRET` | Signature des sessions, 32 octets minimum (obligatoire) | |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Compte Admin initial (mot de passe obligatoire) | `admin@cloudops.local` |
| `SEED_DEMO`, `DEMO_PASSWORD` | Jeu de données de démonstration, créé une seule fois sur une base sans serveur | `false` (`true` dans `.env.example`) |
| `METRICS_SIMULATOR` | `false` désactive le job de génération de mesures | `true` |
| `METRICS_INTERVAL_SECONDS` | Période du simulateur (1 à 3600) | `10` |
| `METRICS_RETENTION_HOURS` | Durée de conservation des mesures | `48` |
| `WEB_PORT`, `WEB_BIND` | Port et interface d’écoute HTTP | `3000`, `127.0.0.1` |
| `COOKIE_SECURE` | `true` derrière HTTPS : le cookie de session ne circule qu’en HTTPS | `false` |

### Déployer sur une VM ou un VPS

1. Installer Docker et Docker Compose, cloner le dépôt, créer `.env` comme ci-dessus.
2. Par défaut, le port HTTP est lié à `127.0.0.1`. Placer un reverse proxy HTTPS (Caddy, Nginx, Traefik) devant `http://127.0.0.1:3000` et mettre `COOKIE_SECURE=true`.
3. Pour une démonstration en HTTP simple, `WEB_BIND=0.0.0.0` expose directement le port. `COOKIE_SECURE` doit alors rester à `false`, sinon la connexion échoue.
4. `docker compose up --build -d --wait`.

## Parcours de démonstration

1. Se connecter en Admin. Le **Tableau de bord** affiche compteurs, indicateurs et courbes qui se mettent à jour seuls.
2. **Serveurs** : créer un serveur (fournisseur, région, CPU, RAM, stockage, IP) et le rattacher à un projet.
3. **Applications** : déclarer une application sur ce serveur et choisir l’environnement du projet.
4. **Alertes → Seuils** : créer `CPU > 80 %` avec la gravité « Critique ».
5. **Monitoring** : ouvrir le serveur, cliquer sur **Mesure manuelle** (CPU 95 %). Une alerte est créée. Le simulateur peut aussi en déclencher seul : il génère des pics de charge et quelques pannes.
6. **Alertes → Incidents** : acquitter puis résoudre l’alerte. Le filtre « Historique complet » conserve tous les incidents.
7. Se connecter avec le compte Viewer : aucune action d’écriture n’est proposée.

## Structure

- `frontend/` : interface Next.js. `app/page.tsx` (navigation et session), `ops.tsx` (dashboard, monitoring, alertes), `infra.tsx` (serveurs, applications), `catalog.tsx` (projets, équipes, comptes), `forms.tsx` (formulaires), `charts.tsx` (graphiques SVG), `hooks.ts` (chargement et rafraîchissement). Le dossier `app/api/[...path]` relaie `/api` vers NestJS : le navigateur ne parle qu’à un seul port.
- `backend/` : API NestJS, entités TypeORM, migrations PostgreSQL, simulateur de mesures, jeu de démonstration.
- `compose.yaml` : trois services (`database`, `backend`, `frontend`) et le volume `cloudops-data`.

## API REST

Toutes les routes sont sous `/api` et exigent une session, sauf la connexion.

| Méthode et chemin | Autorisation |
| --- | --- |
| `POST /auth/login`, `POST /auth/logout` | Public / session |
| `GET /auth/me`, `PATCH /auth/me` | Compte connecté |
| `GET /users`, `POST /users`, `PATCH /users/:id/role` | Admin |
| `GET /teams`, `GET /projects`, `GET /projects/:id` | Compte connecté |
| `GET /teams/with-members`, `POST/PUT/DELETE /teams`, `POST/PUT/DELETE /projects` | Admin |
| `GET /servers`, `GET /servers/:id`, `GET /applications`, `GET /servers/:id/applications` | Compte connecté |
| `POST /servers`, `PUT/DELETE /servers/:id` | Admin, DevOps |
| `POST /servers/:id/applications`, `PUT/DELETE /applications/:id` | Admin, DevOps |
| `GET /monitoring/overview`, `GET /servers/:id/metrics?range=15m\|1h\|6h\|24h` | Compte connecté |
| `POST /servers/:id/metrics` (mesure manuelle) | Admin, DevOps |
| `GET /alert-rules`, `GET /alerts`, `GET /alerts/:id`, `GET /dashboard` | Compte connecté |
| `POST /alert-rules`, `PUT/DELETE /alert-rules/:id` | Admin, DevOps |
| `PATCH /alerts/:id/acknowledge`, `PATCH /alerts/:id/resolve` | Admin, DevOps |

La connexion délivre un JWT de huit heures dans un cookie `HttpOnly` et `SameSite=Strict`. Pour appeler l’API depuis un client HTTP, conserver le cookie et envoyer l’en-tête `X-CloudOps-Request: 1` sur les requêtes d’écriture. Une alerte n’est créée qu’une fois par seuil tant qu’elle n’est pas résolue.

## Développement local

```sh
# Base : un PostgreSQL local, ou docker compose up -d database avec un mapping de port 5432
cd backend && npm ci && npm run build && npm start                         # API sur :3001
cd frontend && npm ci && BACKEND_URL=http://127.0.0.1:3001 npm run dev    # interface sur :3000
```

Variables nécessaires au backend : `DB_HOST`, `POSTGRES_PASSWORD`, `JWT_SECRET`, `ADMIN_PASSWORD` (voir le tableau ci-dessus).
