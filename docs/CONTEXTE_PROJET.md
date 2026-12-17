# Contexte du projet — FOCOM UES ILIAD

Dernière vérification GitHub : 17 décembre 2026.

## 1. Identification

- Nom : portail web FOCOM UES ILIAD.
- Dépôt : https://github.com/linux92fr/focom-ues-iliad2
- Branche principale : `main`.
- Branche documentaire initiale : `docs/continuite-projet`.
- Domaine du site : https://focomues-iliad.fr
- Dépôt public, non archivé.
- Le dépôt ne doit pas être confondu avec `linux92fr/focom-iliad`, qui est un autre projet de portail groupe, ni avec `fd`, `le18` ou `Android_FOCOM`.

## 2. Objectif fonctionnel

Portail syndical FO pour les salariés du périmètre UES ILIAD : actualités, communications, droits, adhésion, espace adhérent, documents, permanences, agenda, sondages, réclamations, newsletter, outils et fonctions d'administration.

Les fonctions exactes et leur disponibilité en production doivent être vérifiées dans le code et sur le site au moment de chaque intervention.

## 3. Architecture confirmée dans le dépôt

- Frontend : React 19, TypeScript, Vite.
- UI : shadcn/ui, Radix UI, Tailwind CSS 4, composants maison.
- Navigation : React Router DOM 7.
- Données et authentification : Supabase JS 2.
- Graphiques : Recharts.
- Édition de contenu : Tiptap.
- PDF : pdfjs-dist et fonctions de génération PDF présentes dans le code.
- Tableurs : ExcelJS.
- Runtime Node attendu : 22 (fichier `.nvmrc`, contrainte `>=22 <23` dans `package.json`).
- Build : `npm run build` exécute `vite build`.
- Lint : `npm run lint` exécute ESLint.
- Backend : Supabase Edge Functions (Deno) et migrations SQL dans `supabase/`.

Ne pas déduire le fournisseur d'hébergement actuel uniquement à partir du dépôt. Sevalla a été utilisé/évoqué dans l'historique du projet, mais la configuration live doit être contrôlée.

## 4. Structure importante

- `src/pages/` : pages principales du site.
- `src/pages/admin/` : pages d'administration.
- `src/components/` : composants transverses et fonctionnels.
- `src/components/admin/` : composants d'administration.
- `src/hooks/` : hooks React.
- `src/integrations/supabase/` : client Supabase et types.
- `src/lib/` : utilitaires, validations, logique métier.
- `supabase/functions/` : fonctions Edge.
- `supabase/migrations/` : migrations SQL.
- `public/` : ressources statiques.
- `scripts/` : scripts du dépôt.
- `.github/workflows/` : workflows CodeQL et Deno repérés.
- `.agents/` et plusieurs dossiers d'outils IA : instructions et compétences d'assistants déjà présentes.

## 5. Supabase — éléments vérifiés

- Référence de projet intégrée au code et à `supabase/config.toml` : `qinekdmyycyujsrcsfbe`.
- Client : `src/integrations/supabase/client.ts`.
- Variables documentées dans `.env.example` : `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
- Le client contient aussi une URL de projet de repli codée en dur et exige une clé anon configurée.
- La configuration Edge Function `smart-users-admin` indique `verify_jwt = false` avec commentaire précisant que la fonction vérifie elle-même le JWT et le rôle administrateur. Toute modification de cette fonction doit préserver cette logique.
- Plusieurs dizaines de migrations et fonctions Edge sont présentes. Le dépôt ne prouve pas à lui seul quelles migrations ont été appliquées à la base de production.

## 6. Fonctions repérées dans le dépôt

Exemples de zones fonctionnelles visibles dans l'arborescence :
- Actualités et publication d'articles.
- Newsletter et désinscription.
- Agenda et permanences.
- Adhésion, espace adhérent et profils.
- Documents, PV, formulaires XLSX et intégration ONLYOFFICE.
- Sondages CSE et consultations.
- Réclamations et notifications.
- Assistant IA / assistant juridique et intégrations Légifrance/Judilibre.
- Gestion administrative des utilisateurs et des droits.
- Bannière, popup et annonce de l'application mobile.

Cette liste est une cartographie de code, pas une certification du fonctionnement en production.

## 7. Contraintes métier et de continuité

- Préserver les fonctionnalités existantes et la navigation desktop/mobile.
- Les contrôles d'accès doivent être appliqués côté serveur et par les politiques RLS, pas seulement masqués dans l'interface.
- Ne jamais exposer de secrets dans le frontend, Git ou la documentation.
- Ne pas toucher aux dépôts voisins sans demande explicite.
- Vérifier les effets d'une modification sur le site web et l'application mobile si un composant ou une API est partagé.

## 8. Informations historiques utilisateur à revalider

Les éléments suivants ont été rapportés au fil des conversations et sont utiles comme pistes, mais ne sont pas tous vérifiés dans l'état live :
- Domaine géré chez AMEN, DNS sur Cloudflare.
- Hébergement du site évoqué sur Sevalla avec déploiement depuis GitHub.
- Brevo utilisé pour l'envoi SMTP sur des sous-domaines du domaine.
- Plusieurs fonctionnalités Supabase, migrations et Edge Functions ajoutées au fil du projet.
- Une application Android FOCOM distincte existe dans le dépôt `linux92fr/Android_FOCOM`.
- Des problèmes d'interface mobile/desktop, de menus, de blocage intermittent des clics et d'upload mobile ont été signalés et ont fait l'objet de travaux/PR. Leur état actuel doit être retesté.

Ne pas recopier des identifiants, clés, mots de passe, tokens ou données personnelles dans cette documentation.
