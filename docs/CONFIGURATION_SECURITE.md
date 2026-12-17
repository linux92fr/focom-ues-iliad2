# Configuration, services externes et sécurité

Dernière vérification du dépôt : 17 décembre 2026.

## 1. Variables d'environnement frontend

Le fichier `.env.example` documente les noms suivants :

| Variable | Rôle | Sensibilité |
|---|---|---|
| `VITE_SUPABASE_URL` | URL publique du projet Supabase | publique |
| `VITE_SUPABASE_ANON_KEY` | clé anon/public Supabase | publique, mais soumise aux règles RLS |
| `VITE_ONLYOFFICE_API_URL` | URL publique du service de signature de configuration | publique |
| `VITE_ONLYOFFICE_DOCUMENT_SERVER_URL` | URL publique ONLYOFFICE Docs | publique |
| `VITE_ADMIN_PREFIX` | préfixe des routes d'administration | configuration non secrète |

Valeurs d'exemple présentes dans le dépôt :
- API ONLYOFFICE : `https://api.focomues-iliad.fr`
- ONLYOFFICE Docs : `https://docs.focomues-iliad.fr`
- Préfixe admin par défaut : `admin`

Le dépôt ne confirme pas que ces valeurs sont encore celles de la production. Vérifier les variables dans le panneau d'hébergement sans copier leur valeur secrète dans le chat.

## 2. Secrets à ne jamais enregistrer ici

Ne jamais committer ou partager dans un chat :
- Supabase `service_role`, clés secrètes et mots de passe de base.
- Tokens GitHub, Cloudflare API tokens, clés SSH.
- Secrets de signature, mots de passe de protection du site.
- Identifiants SMTP/Brevo et mots de passe de messagerie.
- Variables d'environnement privées des fonctions Edge ou services ONLYOFFICE.
- Données personnelles exportées de la base.

La clé anon Supabase est destinée au client public, mais la sécurité dépend impérativement des politiques RLS et des contrôles côté serveur. Ne pas confondre clé anon et service_role.

## 3. Services externes identifiés

| Service | Usage connu | Vérification nécessaire |
|---|---|---|
| Supabase | Auth, base, stockage, Edge Functions | projet cible, secrets, statut des migrations, RLS |
| Cloudflare | DNS et Workers évoqués dans l'historique | zones, règles, redirections, workers et secrets live |
| Sevalla | hébergement/déploiement évoqué | projet, branche connectée, build, sortie, variables |
| Brevo | SMTP / envoi d'e-mails évoqué | domaine authentifié, expéditeur, limites, journaux |
| ONLYOFFICE | édition de documents | URL Docs, API de signature, jetons et callbacks |
| Google Play | application Android liée au site | URL du badge, version et état de publication |

Ne pas modifier les paramètres de ces services sans demande explicite et vérification de l'environnement cible.

## 4. Sécurité applicative

- Vérifier les politiques RLS avant toute modification des tables.
- Les rôles et permissions doivent être contrôlés côté serveur.
- Les fonctions Edge doivent valider l'identité, les rôles et les entrées.
- Les fonctions configurées avec `verify_jwt = false` doivent impérativement réaliser elles-mêmes les vérifications JWT et d'autorisation prévues.
- Valider les fichiers envoyés (taille, type, nom, droits d'accès).
- Protéger les liens de désinscription, codes d'accès et documents privés.
- Éviter les journaux contenant tokens, codes, adresses e-mail ou contenu personnel.
- Toute migration SQL doit être revue avant application en production.

## 5. Vérifications avant déploiement

1. Confirmer la branche et le commit qui seront déployés.
2. Vérifier les variables attendues sans révéler leurs valeurs privées.
3. Lancer `npm run build` et `npm run lint` si l'environnement le permet.
4. Vérifier les migrations et Edge Functions concernées.
5. Tester les parcours public, connecté et administrateur concernés.
6. Vérifier mobile et desktop.
7. Déployer uniquement après validation explicite.
8. Contrôler le site et les journaux après déploiement.

## 6. Limites de l'audit actuel

La vérification de ce document porte sur les fichiers publics du dépôt GitHub. Elle ne constitue pas un audit des secrets d'hébergement, de la base Supabase de production, des règles Cloudflare ou de la configuration Brevo/ONLYOFFICE.
