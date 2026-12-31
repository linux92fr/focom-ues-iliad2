# Plan opérationnel de staging ONLYOFFICE V3.1

Ce runbook décrit étape par étape la mise en œuvre d'un staging ONLYOFFICE V3.1 isolé, sans aucun impact sur la production (`127.0.0.1:3001`, `127.0.0.1:8080`, `onlyoffice_default`, Supabase `qinekdmyycyujsrcsfbe`).

---

## 1. Architecture cible et schéma réseau

```text
[Navigateur test]
   │ 1. POST /api/onlyoffice/config (JWT Supabase staging ou guestToken)
   ▼
[Cloudflare Edge + Tunnel] ──(api-staging.<domaine>)──▶ [VM Debian 192.168.1.118]
   │                                                       127.0.0.1:3002 -> onlyoffice-api-staging:3001
   │                                                       Réseau: onlyoffice_staging_net (isolé)
   │ 2. config.document.url =
   │    https://api-staging.<domaine>/api/onlyoffice/source?token=<sourceToken>
   ▼
[PC Windows Docker Desktop]
   │ onlyoffice-docs-staging (réseau isolé onlyoffice_docs_staging_net)
   │ exposé en HTTPS via Cloudflare Tunnel (docs-staging.<domaine> -> 127.0.0.1:18080)
   │
   ├─ 3. GET https://api-staging.<domaine>/api/onlyoffice/source?token=...
   │     + Authorization: Bearer <DS_JWT>
   │
   └─ 4. POST https://api-staging.<domaine>/api/onlyoffice/callback
         + callback.url = https://docs-staging.<domaine>/cache/...
   ▼
[onlyoffice-api-staging (Debian)]
   ├─ DNS pinning + SSRF check -> https://docs-staging.<domaine>
   └─ Service Role + Storage API -> Supabase Staging (yfcgocvapgfgehvdlqof, eu-west-3)
```

---

## 2. Ordre chronologique d'exécution

1. **Phase 1 (Windows)** : démarrer `onlyoffice-docs-staging` sur un réseau Docker isolé et l'exposer en HTTPS via un tunnel Cloudflare dédié (`docs-staging.<domaine>`).
2. **Phase 2 (Debian — documenté uniquement, non exécuté ici)** : vérifier les ressources, transférer l'image `linux/arm64` (ou construire sur place depuis le worktree), créer `onlyoffice_staging_net`, démarrer `onlyoffice-api-staging` sur `127.0.0.1:3002`, et ajouter l'ingress `api-staging.<domaine>` dans `cloudflared`.
3. **Phase 3 (Réseau & Sécurité)** : vérifier la préservation de `Authorization: Bearer`, `TRUST_PROXY=1`, `ONLYOFFICE_CALLBACK_ALLOWED_ORIGINS`, SSRF/DNS pinning et rate limiting.
4. **Phase 4 (Validation)** : exécuter la matrice complète des 12 tests fonctionnels et de sécurité.
5. **Phase 5 (Rollback si besoin)** : supprimer uniquement les conteneurs, réseaux et routes de staging.

---

## 3. Phase 1 — Préparation Windows (Document Server de test)

Commandes PowerShell locales (sans toucher aux conteneurs `supabase_*` existants) :

```powershell
# 1. Créer un réseau Docker dédié et isolé sur Windows
docker network create onlyoffice_docs_staging_net

# 2. Démarrer Document Server de test avec un secret JWT de staging dédié
docker run -d `
  --name onlyoffice-docs-staging `
  --network onlyoffice_docs_staging_net `
  -p 127.0.0.1:18080:80 `
  -e JWT_ENABLED=true `
  -e JWT_SECRET="<SECRET_STAGING_UNIQUE>" `
  -e JWT_HEADER=Authorization `
  -e JWT_IN_BODY=true `
  -e ALLOW_PRIVATE_IP_ADDRESS=false `
  -e ALLOW_META_IP_ADDRESS=false `
  onlyoffice/documentserver:latest

# 3. Vérifier la santé locale de Document Server
curl.exe -fsS http://127.0.0.1:18080/healthcheck
```

- **Exposition HTTPS accessible depuis Debian** :
  - Démarrer un tunnel Cloudflare dédié (ou `cloudflared tunnel --url http://127.0.0.1:18080` pour un test éphémère, ou un hostname permanent `docs-staging.<domaine>`).
  - Cette URL HTTPS devient `ONLYOFFICE_URL` et `ONLYOFFICE_CALLBACK_ALLOWED_ORIGINS`.

---

## 4. Phase 2 — Préparation Debian (commandes documentées uniquement — NE PAS EXÉCUTER ICI)

> **Rappel architecture** : la VM Debian est `linux/arm64` (`aarch64`). Construire l'image **sur la VM Debian** (ou via `docker buildx --platform linux/arm64`) pour éviter toute incompatibilité d'architecture avec Windows `x86_64`.

```bash
# 1. Vérifier que le port 3002 est libre et qu'au moins 300 Mo de RAM sont disponibles
ss -ltnp | grep ':3002' || echo "Port 3002 libre"
free -m

# 2. Créer le réseau Docker dédié (ne jamais utiliser onlyoffice_default)
docker network create onlyoffice_staging_net

# 3. Construire l'image ARM64 directement depuis le dossier services/onlyoffice-api
docker build -t onlyoffice-api-staging:v3.1 /chemin/vers/services/onlyoffice-api

# 4. Créer /etc/onlyoffice-staging.env (droits 600, aucun secret de production)
# 5. Démarrer uniquement le conteneur API staging sur 127.0.0.1:3002
docker run -d \
  --name onlyoffice-api-staging \
  --restart unless-stopped \
  --network onlyoffice_staging_net \
  -p 127.0.0.1:3002:3001 \
  --env-file /chemin/vers/.env.staging \
  onlyoffice-api-staging:v3.1

# 6. Vérifier la santé locale sur Debian
curl -fsS http://127.0.0.1:3002/api/onlyoffice/health
```

---

## 5. Variables d'environnement nécessaires (sans secrets)

```env
PORT=3001
TRUST_PROXY=1
PUBLIC_API_URL=https://api-staging.<domaine>
CORS_ORIGINS=https://<frontend-staging>

ONLYOFFICE_URL=https://docs-staging.<domaine>
ONLYOFFICE_JWT_SECRET=<SECRET_STAGING_UNIQUE>
ONLYOFFICE_CALLBACK_ALLOWED_ORIGINS=https://docs-staging.<domaine>
ONLYOFFICE_INTERNAL_HOSTS=
ONLYOFFICE_SOURCE_TOKEN_TTL_SECONDS=120
ONLYOFFICE_REQUIRE_SOURCE_JWT=true

SUPABASE_URL=https://yfcgocvapgfgehvdlqof.supabase.co
SUPABASE_ANON_KEY=<SUPABASE_STAGING_ANON_KEY>
SUPABASE_SERVICE_ROLE_KEY=<SUPABASE_STAGING_SERVICE_ROLE_KEY>
DOCUMENTS_BUCKET=documents

SUPABASE_TIMEOUT_MS=10000
CALLBACK_DOWNLOAD_TIMEOUT_MS=30000
GUEST_SESSION_RATE_LIMIT_WINDOW_MS=60000
GUEST_SESSION_RATE_LIMIT_MAX=10
RATE_LIMIT_MAX_ENTRIES=10000
```

---

## 6. Contrôles réseau et sécurité (Phase 3)

| Contrôle | Vérification requise |
| --- | --- |
| **Cloudflare Tunnel (`cloudflared`)** | Ajouter l'ingress `api-staging.<domaine> -> http://127.0.0.1:3002` sans modifier `3001` ni `8080`. |
| **Préservation `Authorization: Bearer`** | Vérifier qu'aucune règle Cloudflare Access / WAF / Transform Rule ne supprime `Authorization` sur `/api/onlyoffice/source`. |
| **`TRUST_PROXY=1`** | Exiger `1` (un seul proxy : Cloudflare -> `cloudflared` -> Express ; Nginx est inactif). |
| **SSRF & `ONLYOFFICE_CALLBACK_ALLOWED_ORIGINS`** | Origine HTTPS exacte de `docs-staging.<domaine>` ; `ONLYOFFICE_INTERNAL_HOSTS=` vide (DNS public Cloudflare, IP privées/loopback/metadata bloquées). |
| **Rate limiting** | Limiteur Express actif (`10 req/min/IP` sur `/guest-session`) + règle WAF Cloudflare recommandée sur `POST /api/onlyoffice/guest-session`. |

---

## 7. Matrice des tests de validation (Phase 4)

| # | Scénario | Attendu |
| --- | --- | --- |
| 1 | `GET /api/onlyoffice/health` | `200`, `{"ok": true, "onlyoffice": true}` |
| 2 | Ouverture DOCX, XLSX, PDF (`/config` + éditeur) | `200`, `config.document.url` pointe vers `/api/onlyoffice/source?token=...` (aucune URL Supabase) |
| 3 | Lecture seule (`can_edit=false`) | `permissions.edit=false`, mode `view` |
| 4 | Édition (`can_edit=true`) | `permissions.edit=true`, mode `edit` |
| 5 | Téléchargement autorisé vs refusé | `permissions.download` respecté ; avec `can_download=false`, aucun bouton/URL Supabase dans le navigateur |
| 6 | Accès direct navigateur à `/api/onlyoffice/source?token=...` | **`401`** (rejeté sans JWT Document Server) |
| 7 | Jetons invalides / expirés / rejoués | **`401`** ou **`403`** selon le cas |
| 8 | Sessions invitées (`guest-session`, `guest-documents`) | Lecture seule stricte, `403` sur document non associé ou code révoqué, `429` au-delà de 10 req/min |
| 9 | Permissions multi-rôles + admin | Union des rôles ; `admin` prioritaire sur toute surcharge restrictive |
| 10 | Forcesave (`status: 6`) | `200`, `{"error": 0}`, sauvegarde sur `yfcgocvapgfgehvdlqof` |
| 11 | Sauvegarde finale (`status: 2`) | `200`, `{"error": 0}`, taille et `updated_at` mis à jour |
| 12 | Réouverture après sauvegarde | Nouveau `config.document.key` généré et contenu modifié visible |

---

## 8. Procédure de retour arrière — Rollback (Phase 5)

1. **Sur Debian** (sans toucher à `3001`, `8080`, `onlyoffice_default`, ni redémarrer la prod) :
   ```bash
   docker rm -f onlyoffice-api-staging
   docker network rm onlyoffice_staging_net
   ```
2. **Sur Cloudflare** : retirer l'ingress `api-staging.<domaine>` et `docs-staging.<domaine>` (sans toucher aux hostnames de production).
3. **Sur Windows** :
   ```powershell
   docker rm -f onlyoffice-docs-staging
   docker network rm onlyoffice_docs_staging_net
   ```
4. **Sur Supabase** : `qinekdmyycyujsrcsfbe` (prod) n'a jamais été contacté ; `yfcgocvapgfgehvdlqof` (staging) peut être laissé en l'état ou nettoyé indépendamment.

---

## 9. Prérequis nécessitant une autorisation humaine

1. Autorisation de modifier la configuration `cloudflared` / DNS Cloudflare pour ajouter les deux sous-domaines de staging.
2. Fourniture des secrets de staging (`ONLYOFFICE_JWT_SECRET` de staging, `SUPABASE_ANON_KEY` et `SUPABASE_SERVICE_ROLE_KEY` de `yfcgocvapgfgehvdlqof`).
3. Autorisation d'exécuter les commandes Docker sur la VM Debian (`192.168.1.118`) pour démarrer `onlyoffice-api-staging` sur `127.0.0.1:3002`.
