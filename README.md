<<<<<<< HEAD
# CloudOps Manager

Mini-projet CIM 2026–2027. Cette version couvre la connexion par rôle et la gestion des projets, des équipes et des environnements.

## Démarrer sous Windows

1. Ouvrir Docker Desktop et attendre le démarrage du moteur.
2. Ouvrir PowerShell dans le dossier `cloudops-manager`.
3. Exécuter la commande suivante.

```powershell
powershell -ExecutionPolicy Bypass -File .\demarrer.ps1
```

Ouvrir [CloudOps Manager sur localhost](http://localhost:3000). Lire `ADMIN_EMAIL` et `ADMIN_PASSWORD` dans le fichier `.env` généré au premier lancement. Ce fichier contient aussi les secrets JWT et PostgreSQL. Garder `.env` en local.

Si le port 3000 est déjà utilisé, ajouter `-Port 3005` au premier lancement ou modifier `WEB_PORT` dans un fichier `.env` existant.

### Démarrer sur une autre plateforme

Copier `.env.example` vers `.env`, puis renseigner `POSTGRES_PASSWORD`, `JWT_SECRET` (32 octets ou plus) et `ADMIN_PASSWORD` (12 à 128 caractères). Pour une installation sur VM, le port HTTP est lié à l’interface de bouclage. Un reverse proxy HTTPS peut l’exposer avec `COOKIE_SECURE=true` pour transmettre le cookie de session uniquement via HTTPS.

```sh
docker compose up --build -d --wait
docker compose ps
```

`docker compose down` arrête les services. Le volume PostgreSQL conserve les comptes, projets, équipes et environnements. Le premier démarrage crée le schéma et initialise le compte `Admin`. Le rôle de ce compte est protégé. Modifier `ADMIN_PASSWORD` dans `.env` après l’initialisation ne réinitialise pas le mot de passe enregistré.

## Parcours de démonstration

1. Se connecter avec le compte Admin issu de `.env`.
2. Dans **Comptes**, créer un compte DevOps et un compte Viewer en définissant un mot de passe pour chacun.
3. Dans **Équipes**, créer **Équipe Web** et cocher les comptes qui en font partie.
4. Dans **Projets**, créer **Site e-commerce**, affecter **Équipe Web** et cocher `dev`, `staging` et `prod`.
5. Filtrer les projets par nom, équipe et environnement. Modifier ensuite le projet pour vérifier que ses affectations sont mises à jour.
6. Se déconnecter depuis le menu du profil, puis ouvrir une session avec chacun des deux autres rôles. Les comptes peuvent consulter les projets et utiliser les filtres.

| Rôle | Autorisations dans cette version |
| --- | --- |
| Admin | Consulter et gérer les projets, les équipes, leurs membres et leurs environnements. Créer des comptes et modifier leurs rôles. |
| DevOps | Consulter et filtrer les projets et leurs affectations. |
| Viewer | Consulter et filtrer les projets et leurs affectations. |

Un projet accepte plusieurs équipes et doit avoir au moins un environnement. Les types `dev`, `staging` et `prod` sont disponibles pour chaque projet. La suppression d’une équipe retire ses affectations des projets. La suppression d’un projet retire ses environnements.

## Structure et API

- `frontend/` contient l’interface Next.js (App Router, TypeScript), ainsi que la transmission des requêtes `/api` à NestJS.
- `backend/` contient l’API NestJS, les entités TypeORM et la migration PostgreSQL.
- `compose.yaml` lance les deux services et PostgreSQL. Le navigateur accède à l’interface et à l’API par le même port.

| Méthode et chemin | Autorisation |
| --- | --- |
| `POST /api/auth/login`, `POST /api/auth/logout` | Connexion et déconnexion |
| `GET /api/auth/me` | Profil de la session |
| `GET /api/projects`, `GET /api/projects/:id`, `GET /api/teams` | Compte connecté |
| `POST /api/projects`, `PUT /api/projects/:id`, `DELETE /api/projects/:id` | Admin |
| `GET /api/teams/with-members`, `POST /api/teams`, `PUT /api/teams/:id`, `DELETE /api/teams/:id` | Admin |
| `GET /api/users`, `POST /api/users`, `PATCH /api/users/:id/role` | Admin |

L’API contrôle le rôle à chaque requête authentifiée. La connexion délivre un JWT de huit heures dans un cookie `HttpOnly` et `SameSite=Strict`. Les mots de passe sont hachés avec scrypt. Pour appeler l’API depuis un client HTTP, conserver le cookie de connexion et envoyer l’en-tête `X-CloudOps-Request: 1` sur les requêtes d’écriture.
=======
# cloudops-manager
cloudops manager project
>>>>>>> be26c989df59290d45b771157ea65df809c5d5da
