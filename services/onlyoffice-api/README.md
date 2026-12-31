# API ONLYOFFICE

Ce service Node.js fournit les routes nécessaires à l'éditeur ONLYOFFICE et à la sécurisation des accès documentaires :

- `GET /health`
- `POST /api/onlyoffice/guest-session`
- `GET /api/onlyoffice/guest-documents`
- `POST /api/onlyoffice/config`
- `GET /api/onlyoffice/source` (proxy authentifié destiné exclusivement à ONLYOFFICE Document Server)
- `POST /api/onlyoffice/callback`

## Architecture de sécurité

- **Proxy documentaire (`GET /api/onlyoffice/source`)** : `POST /api/onlyoffice/config` ne transmet jamais d'URL signée Supabase au navigateur. `config.document.url` pointe vers `/api/onlyoffice/source?token=...` avec un jeton éphémère (`ONLYOFFICE_SOURCE_TOKEN_TTL_SECONDS`, 120s par défaut). Le proxy exige également un JWT Document Server valide (`Authorization: Bearer ...` ou `token` dans l'en-tête ONLYOFFICE, lorsque `ONLYOFFICE_REQUIRE_SOURCE_JWT=true`) et rejette les jetons rejoués (`config`, `guest`, `source`).
- **Permissions strictes** :
  - Union des rôles pour les utilisateurs multi-rôles, avec priorité `admin` sur les surcharges individuelles restrictives.
  - Les invités (`guest`) sont strictement en lecture seule (`can_edit: false`, `can_download: false`, `can_print: false`), limités aux documents explicitement associés via `document_access_code_documents` et soumis au rate limiting sur `/api/onlyoffice/guest-session`.
- **Protection SSRF sur le callback** : validation stricte de `ONLYOFFICE_CALLBACK_ALLOWED_ORIGINS`, résolution DNS et blocage des IP privées/réservées (sauf hôtes explicitement listés dans `ONLYOFFICE_INTERNAL_HOSTS`), épinglage DNS sur le socket (`agent: false`), blocage des redirections, limite de 50 Mio et timeout configurable (`CALLBACK_DOWNLOAD_TIMEOUT_MS`).
- **Intégrité des sauvegardes** : sérialisation par document et cache d'idempotence SHA-256 en mémoire, rejet des documents archivés (`is_archived !== false`) ou hors fournisseur `supabase`.

## Configuration

Créer un fichier `.env` à partir de `.env.example`, puis renseigner les secrets. Les origines CORS et `ONLYOFFICE_CALLBACK_ALLOWED_ORIGINS` sont séparées par des virgules.

## Lancement et tests

```bash
npm ci
npm test
npm start
```

Le reverse proxy doit exposer ce service en HTTPS sur `PUBLIC_API_URL`. Le Document Server (`ONLYOFFICE_URL`) doit pouvoir joindre `PUBLIC_API_URL/api/onlyoffice/source` et `PUBLIC_API_URL/api/onlyoffice/callback`.
