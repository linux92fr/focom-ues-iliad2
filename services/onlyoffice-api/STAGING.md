# Dossier de préparation au staging — API ONLYOFFICE

Ce document décrit l'architecture cible, la configuration, les contrôles de sécurité et les procédures de test et de retour arrière pour déployer l'API ONLYOFFICE durcie en **environnement de staging isolé** (sans impacter la production).

---

## 1. Architecture cible

```text
Navigateur (FO COM)
   │  1. POST /api/onlyoffice/config (JWT Supabase ou guestToken)
   ▼
Reverse Proxy (Nginx / Cloudflare) ──▶ onlyoffice-api (Node 22, port 3001)
   │                                       │
   │  2. config.document.url =             │  3. GET /api/onlyoffice/source?token=<sourceToken>
   │     ${PUBLIC_API_URL}/api/onlyoffice/ │     + Authorization: Bearer <DS_JWT>
   │     source?token=<sourceToken>        ▲
   ▼                                       │
ONLYOFFICE Document Server (docs) ─────────┘
   │
   │  4. POST /api/onlyoffice/callback (JWT Document Server + callback.url)
   ▼
onlyoffice-api ──(épinglage DNS + SSRF check)──▶ ONLYOFFICE Document Server
   │
   └──(Service Role + Storage API)──▶ Supabase (DB + Storage)
```

- **Principe clé** : le navigateur ne reçoit **jamais** d'URL signée Supabase Storage. Seul Document Server télécharge le fichier via `/api/onlyoffice/source` avec un `sourceToken` éphémère (`120s`) **et** son propre JWT signé (`ONLYOFFICE_REQUIRE_SOURCE_JWT=true`).

---

## 2. Variables d'environnement nécessaires (aucun secret réel)

```env
PORT=3001
TRUST_PROXY=1
PUBLIC_API_URL=https://api-staging.example.invalid
CORS_ORIGINS=https://staging.example.invalid

ONLYOFFICE_URL=https://docs-staging.example.invalid
ONLYOFFICE_JWT_SECRET=<SECRET_PARTAGE_API_ET_DOCUMENT_SERVER>
ONLYOFFICE_CALLBACK_ALLOWED_ORIGINS=https://docs-staging.example.invalid
ONLYOFFICE_INTERNAL_HOSTS=
ONLYOFFICE_SOURCE_TOKEN_TTL_SECONDS=120
ONLYOFFICE_REQUIRE_SOURCE_JWT=true

SUPABASE_URL=https://<PROJECT_REF_STAGING>.supabase.co
SUPABASE_ANON_KEY=<SUPABASE_ANON_KEY_STAGING>
SUPABASE_SERVICE_ROLE_KEY=<SUPABASE_SERVICE_ROLE_KEY_STAGING>
DOCUMENTS_BUCKET=documents

SUPABASE_TIMEOUT_MS=10000
CALLBACK_DOWNLOAD_TIMEOUT_MS=30000
GUEST_SESSION_RATE_LIMIT_WINDOW_MS=60000
GUEST_SESSION_RATE_LIMIT_MAX=10
RATE_LIMIT_MAX_ENTRIES=10000
```

> **Important** :
> - `TRUST_PROXY` doit correspondre au nombre exact de proxys de confiance (ex. `1` si Nginx est devant Node, ou `2` si Cloudflare + Nginx ; `false` en accès direct). Ne jamais utiliser `true` aveuglément.
> - Ne jamais définir `ONLYOFFICE_REQUIRE_SOURCE_JWT=false` hors diagnostic temporaire isolé.

---

## 3. Configuration JWT Document Server

Dans le conteneur ONLYOFFICE Document Server de staging (`/etc/onlyoffice/documentserver/local.json` ou variables d'environnement Docker) :

```env
JWT_ENABLED=true
JWT_SECRET=<MEME_SECRET_QUE_ONLYOFFICE_JWT_SECRET>
JWT_HEADER=Authorization
JWT_IN_BODY=true
```

- `JWT_HEADER=Authorization` est requis car `verifyDocumentServerSourceAuth()` lit `Authorization: Bearer <JWT>`.
- Vérifier que `services.CoAuthoring.secret.inbox.string`, `outbox.string` et `session.string` utilisent le même secret que `ONLYOFFICE_JWT_SECRET`.

---

## 4. Configuration réseau

- Exposer `onlyoffice-api` uniquement derrière le reverse proxy HTTPS (`127.0.0.1:3001` ou réseau Docker interne).
- Vérifier la résolution DNS bidirectionnelle :
  - `onlyoffice-docs` doit pouvoir joindre `PUBLIC_API_URL/api/onlyoffice/source` et `PUBLIC_API_URL/api/onlyoffice/callback`.
  - `onlyoffice-api` doit pouvoir joindre `ONLYOFFICE_URL/healthcheck` ainsi que l'origine listée dans `ONLYOFFICE_CALLBACK_ALLOWED_ORIGINS`.
- Si `callback.url` utilise un nom d'hôte interne Docker (ex. `http://onlyoffice-docs`), ajouter explicitement ce nom d'hôte à `ONLYOFFICE_INTERNAL_HOSTS` et son origine à `ONLYOFFICE_CALLBACK_ALLOWED_ORIGINS`. Sinon, laisser `ONLYOFFICE_INTERNAL_HOSTS=` vide.

---

## 5. Configuration callback et stockage

- `ONLYOFFICE_CALLBACK_ALLOWED_ORIGINS` est **obligatoire** (aucun repli sur `ONLYOFFICE_URL`).
- Le callback rejette :
  - les redirections HTTP (`3xx`),
  - les IP privées/réservées/loopback/link-local/metadata/IPv4-mapped IPv6 (sauf plages RFC1918/ULA pour les hôtes explicitement autorisés dans `ONLYOFFICE_INTERNAL_HOSTS`),
  - les fichiers > `50 MiB`,
  - les documents archivés (`is_archived !== false`) ou hors fournisseur `supabase`.
- Les sauvegardes concurrentes sur un même `documentId` sont sérialisées en mémoire et protégées contre les doublons par un cache SHA-256 (1000 entrées max).

---

## 6. Points à vérifier — Nginx et Cloudflare

1. **Préservation de l'en-tête `Authorization`** :
   - Vérifier que Nginx transmet bien `proxy_set_header Authorization $http_authorization;` vers `onlyoffice-api`.
   - Vérifier qu'aucune règle WAF/Zero Trust/Transform Rule Cloudflare ne supprime ou ne bloque l'en-tête `Authorization: Bearer ...` sur `/api/onlyoffice/source` ni les requêtes `POST /api/onlyoffice/callback`.
2. **Taille maximale des requêtes** :
   - `client_max_body_size` Nginx et limites Cloudflare cohérentes avec `50 MiB` si des documents volumineux sont traités (le corps JSON du callback reste `< 256kb`, mais le document téléchargé par l'API peut atteindre `50 MiB`).
3. **Timeouts proxy** :
   - `proxy_read_timeout` >= `60s` sur `/api/onlyoffice/source` et `/api/onlyoffice/callback`.
4. **Rate limiting Cloudflare** :
   - Ajouter une règle Cloudflare dédiée sur `POST /api/onlyoffice/guest-session` en complément du rate limiter Express (`10 req/min/IP`).

---

## 7. Procédure de test en staging

1. Démarrer le staging isolé et vérifier `GET /api/onlyoffice/health` -> `{"ok": true, "onlyoffice": true}`.
2. **Tests unitaires** : `npm --prefix services/onlyoffice-api test` (`6/6` suites).
3. **Test navigateur (utilisateur `can_download=false`)** :
   - Ouvrir un DOCX, XLSX et PDF dans l'éditeur.
   - Vérifier dans l'onglet Réseau que `config.document.url` pointe vers `/api/onlyoffice/source?token=...` (aucune URL `supabase.co`).
   - Vérifier que l'appel direct à `/api/onlyoffice/source?token=...` depuis le navigateur retourne `401`.
4. **Test édition & sauvegarde** :
   - Éditer un DOCX en tant que rôle autorisé, déclencher `forcesave` (`status: 6`), fermer l'onglet (`status: 2`), rouvrir et vérifier que la modification est persistée et que `document.key` a changé.
5. **Test invité** :
   - Ouvrir `/api/onlyoffice/guest-session` avec un code de test, vérifier la lecture seule (`edit: false, download: false, print: false`) et le `403` sur un document non associé.
6. **Test mobile** :
   - Ouvrir un document avec un User-Agent mobile et vérifier le passage automatique en `mode: "view"` et `type: "mobile"`.

---

## 8. Procédure de retour arrière (Rollback)

1. Conserver une copie de l'image/version précédente du conteneur `onlyoffice-api` avant bascule.
2. En cas d'incident sur le staging (ou future bascule) :
   - Arrêter le nouveau conteneur `onlyoffice-api` et redémarrer la version précédente avec sa configuration antérieure.
   - Vérifier `GET /api/onlyoffice/health` (`200`).
   - Aucune migration SQL destructive n'étant liée au proxy `/api/onlyoffice/source`, le rollback applicatif est immédiat et sans perte de données.
