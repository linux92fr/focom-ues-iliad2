# Dossier de préparation au staging — API ONLYOFFICE

Ce document décrit l'architecture de staging **réellement applicable** compte tenu des contraintes matérielles et réseau de la VM Debian (`192.168.1.118`, Debian 12 ARM64, 2 vCPU, ~3 Go RAM, Nginx inactif, Cloudflare Tunnel actif) et du projet Supabase `ONLYOFFICE V31 STAGING` (`yfcgocvapgfgehvdlqof`, `eu-west-3`).

---

## 1. Contrainte matérielle majeure et architecture recommandée

- **Pourquoi un second ONLYOFFICE Document Server est exclu sur la VM Debian** :
  - Un conteneur Document Server consomme ~1,2 à 2,0 Go de RAM au repos et dépasse 2,5 Go lors des pics de conversion/édition.
  - La VM Debian (~3 Go RAM, 2 vCPU) héberge déjà la production (`focom-onlyoffice-api` sur `127.0.0.1:3001`, `onlyoffice-docs` sur `127.0.0.1:8080`, `cloudflared`). Un second Document Server provoquerait un risque élevé de saturation mémoire (OOM killer) affectant la production.
- **Architecture recommandée (séparation API / Document Server)** :
  - **Sur la VM Debian (`192.168.1.118`)** : uniquement `onlyoffice-api-staging` (Node 22 Alpine, ~40–80 Mio RAM, port hôte `127.0.0.1:3002`), sur un réseau Docker dédié `onlyoffice_staging_net` (**totalement isolé** de `onlyoffice_default`).
  - **Sur une machine séparée** (PC de test Docker Desktop ou VM dédiée >= 4 Go RAM) : le conteneur `onlyoffice-docs-staging` avec son propre `JWT_SECRET` de staging.
  - **Ne jamais partager** le Document Server de production (`127.0.0.1:8080`) ni son `ONLYOFFICE_JWT_SECRET` avec le staging.

```text
Navigateur de test
   │  1. POST /api/onlyoffice/config (JWT Supabase staging ou guestToken)
   ▼
Cloudflare Tunnel (cloudflared) ──▶ VM Debian 127.0.0.1:3002 (onlyoffice-api-staging)
   │                                    │  réseau Docker: onlyoffice_staging_net
   │  2. config.document.url =          │
   │     ${PUBLIC_API_URL}/api/onlyoffice/source?token=<sourceToken>
   ▼                                    ▲
ONLYOFFICE Document Server (machine séparée)
   │  3. GET /api/onlyoffice/source?token=<sourceToken> + Authorization: Bearer <DS_JWT>
   │  4. POST /api/onlyoffice/callback (JWT Document Server + callback.url)
   ▼
onlyoffice-api-staging ──(DNS pinning + SSRF check)──▶ Document Server staging
   │
   └──(Service Role + Storage API)──▶ Supabase Staging (yfcgocvapgfgehvdlqof, eu-west-3)
```

---

## 2. Inventaire des ports et réseaux

| Composant | Environnement | Hôte / Réseau | Port |
| --- | --- | --- | --- |
| API ONLYOFFICE Prod (intouchée) | Production (Debian) | `127.0.0.1` / `onlyoffice_default` | `3001` |
| Document Server Prod (intouché) | Production (Debian) | `127.0.0.1` / `onlyoffice_default` | `8080` |
| **API ONLYOFFICE Staging** | **Staging (Debian)** | **`127.0.0.1` / `onlyoffice_staging_net`** | **`3002` -> `3001`** |
| **Document Server Staging** | **Machine séparée** | **Hôte dédié / Docker isolé** | **`18080` (ou `80`/`443` via tunnel)** |

---

## 3. Variables d'environnement de `onlyoffice-api-staging` (aucun secret réel)

```env
# Obligatoires (l'API refuse de démarrer si manquantes)
PORT=3001
PUBLIC_API_URL=https://api-staging.example.invalid
ONLYOFFICE_URL=https://docs-staging.example.invalid
ONLYOFFICE_JWT_SECRET=<SECRET_STAGING_UNIQUE_API_ET_DOCS>
SUPABASE_URL=https://yfcgocvapgfgehvdlqof.supabase.co
SUPABASE_ANON_KEY=<SUPABASE_STAGING_ANON_KEY>
SUPABASE_SERVICE_ROLE_KEY=<SUPABASE_STAGING_SERVICE_ROLE_KEY>

# Obligatoire pour les sauvegardes callback (sinon callback rejeté en 403)
ONLYOFFICE_CALLBACK_ALLOWED_ORIGINS=https://docs-staging.example.invalid

# Proxy et sécurité (Cloudflare Tunnel uniquement, Nginx inactif)
TRUST_PROXY=1
CORS_ORIGINS=https://staging.example.invalid
ONLYOFFICE_INTERNAL_HOSTS=
ONLYOFFICE_SOURCE_TOKEN_TTL_SECONDS=120
ONLYOFFICE_REQUIRE_SOURCE_JWT=true

# Stockage, timeouts et rate limiting (valeurs par défaut sûres)
DOCUMENTS_BUCKET=documents
SUPABASE_TIMEOUT_MS=10000
CALLBACK_DOWNLOAD_TIMEOUT_MS=30000
GUEST_SESSION_RATE_LIMIT_WINDOW_MS=60000
GUEST_SESSION_RATE_LIMIT_MAX=10
RATE_LIMIT_MAX_ENTRIES=10000
```

> **Règles critiques** :
> - `TRUST_PROXY=1` car `cloudflared` est le seul reverse proxy devant Express (Nginx est inactif).
> - Laisser `ONLYOFFICE_INTERNAL_HOSTS=` vide si `ONLYOFFICE_CALLBACK_ALLOWED_ORIGINS` pointe vers un domaine HTTPS public Cloudflare. N'ajouter un hôte dans `ONLYOFFICE_INTERNAL_HOSTS` que si `callback.url` pointe explicitement vers une IP/nom LAN privé (ex. `192.168.1.x`), sachant que loopback (`127.0.0.1`), link-local (`169.254.0.0/16`) et metadata restent toujours bloqués.

---

## 4. Configuration JWT du Document Server de staging

Sur la machine séparée hébergeant `onlyoffice-docs-staging` :

```env
JWT_ENABLED=true
JWT_SECRET=<MEME_SECRET_STAGING_QUE_ONLYOFFICE_JWT_SECRET>
JWT_HEADER=Authorization
JWT_IN_BODY=true
```

---

## 5. Règles de sécurité et vérifications Cloudflare Tunnel

1. **Ingress `cloudflared`** : ajouter une route dédiée pointant `api-staging.<domaine>` vers `http://127.0.0.1:3002` (sans modifier les routes de production `3001`/`8080`).
2. **Préservation de l'en-tête `Authorization`** : vérifier qu'aucune règle Cloudflare Access / WAF / Transform Rule ne bloque ou ne retire l'en-tête `Authorization: Bearer ...` sur `/api/onlyoffice/source` ni les requêtes `POST /api/onlyoffice/callback`.
3. **Taille des requêtes** : la limite Cloudflare standard (100 Mo en offre Free) couvre le plafond API de `50 MiB`.
4. **Rate limiting** : activer une règle Cloudflare complémentaire sur `POST /api/onlyoffice/guest-session` en plus du rate limiter Express (`10 req/min/IP`).
5. **Interdiction de partage avec la production** :
   - Réseau Docker distinct (`onlyoffice_staging_net`, jamais `onlyoffice_default`).
   - Projet Supabase distinct (`yfcgocvapgfgehvdlqof`, jamais `qinekdmyycyujsrcsfbe`).
   - `ONLYOFFICE_JWT_SECRET` distinct de la production.

---

## 6. Procédure de déploiement futur du staging (avec autorisation humaine)

1. Vérifier sur la VM Debian que `127.0.0.1:3002` est libre et que `free -m` dispose d'au moins `300 Mo` de RAM disponible (aucun Document Server supplémentaire sur la VM).
2. Créer le réseau isolé `docker network create onlyoffice_staging_net`.
3. Construire et démarrer uniquement `onlyoffice-api-staging` mappé sur `127.0.0.1:3002:3001` avec le fichier `.env.staging` dédié (sans toucher à `onlyoffice_default` ni aux conteneurs `3001`/`8080`).
4. Démarrer `onlyoffice-docs-staging` sur la machine séparée et configurer les deux routes Cloudflare Tunnel de staging.
5. Vérifier `GET https://api-staging.<domaine>/api/onlyoffice/health` -> `{"ok": true, "onlyoffice": true}`.

---

## 7. Tests à effectuer avant validation du staging

1. **Santé & isolation** : `/api/onlyoffice/health` OK, production `3001`/`8080` inchangée.
2. **Proxy `/api/onlyoffice/source`** : ouvrir DOCX, XLSX, PDF (`can_download=false`) ; vérifier l'absence d'URL `supabase.co` dans le navigateur et le rejet `401` sur accès direct `/source`.
3. **JWT Document Server via Cloudflare Tunnel** : vérifier que Document Server staging télécharge le fichier via `https://api-staging.<domaine>/api/onlyoffice/source` avec `Authorization: Bearer <DS_JWT>` (`200`).
4. **Édition & callback** : tester `forcesave` (`status: 6`), sauvegarde (`status: 2`) et réouverture avec rotation de `document.key` sur `yfcgocvapgfgehvdlqof`.
5. **Permissions & invités** : tester admin, multi-rôles, surcharge restrictive, invité lecture seule (`403` hors liste), code révoqué et mode mobile.

---

## 8. Procédure de retour arrière (Rollback)

1. Arrêter et supprimer uniquement le conteneur et le réseau de staging (`docker rm -f onlyoffice-api-staging` et `docker network rm onlyoffice_staging_net`), puis retirer la route staging dans Cloudflare Tunnel.
2. Arrêter `onlyoffice-docs-staging` sur la machine séparée.
3. Aucun conteneur, secret, réseau ou donnée de production n'ayant été modifié, la production (`127.0.0.1:3001` / `127.0.0.1:8080` / `onlyoffice_default`) reste 100 % intacte sans redémarrage requis.
