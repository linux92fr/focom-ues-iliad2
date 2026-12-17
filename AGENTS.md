# Consignes pour les assistants IA

Avant toute intervention sur ce dépôt :

1. Lire `docs/README_CONTINUITE.md`, puis `docs/CONTEXTE_PROJET.md`, `docs/CONFIGURATION_SECURITE.md` et `docs/PROCHAINES_ETAPES.md`.
2. Vérifier l'état réel du dépôt : branche, dernier commit, changements locaux, PR ouvertes et fichiers concernés. La documentation peut être dépassée.
3. Ne jamais supposer qu'un déploiement, une migration Supabase ou une configuration externe a été exécuté parce qu'un fichier existe dans le dépôt.
4. Ne jamais afficher, demander de coller ou enregistrer de secrets : clés privées, service_role, mots de passe, tokens, clés SSH, secrets Cloudflare, SMTP ou variables privées.
5. Ne pas modifier les dépôts voisins (notamment `fd`, `le18`, `Android_FOCOM`) dans le cadre de ce projet sans demande explicite.
6. Préserver les fonctionnalités existantes, les règles RLS, les autorisations côté serveur et les flux d'authentification.
7. Avant toute modification : identifier les fichiers et impacts, proposer une approche limitée, puis effectuer les tests adaptés.
8. Ne pas appliquer de migration en production, modifier DNS, secrets, paramètres Cloudflare/Supabase/Sevalla ou fusionner une PR sans autorisation explicite.
9. Après chaque étape importante, mettre à jour les documents de continuité avec les faits vérifiés, les commits, les tests et les éléments restant à confirmer.
10. Distinguer explicitement : confirmé par le code, confirmé par GitHub, rapporté par l'utilisateur, et à vérifier.

## Règles de travail

- Branche de référence : `main`. Utiliser une branche de travail dédiée pour les changements.
- Version Node attendue : 22 (voir `.nvmrc` et `package.json`).
- Commandes disponibles : `npm run build`, `npm run lint`, `npm run dev`, `npm run preview`.
- Ne pas réécrire les fichiers générés ni les types Supabase sans comprendre leur mode de génération.
- Ne pas committer `.env.local`, `.env`, fichiers de clés, exports de données personnelles ou secrets.
- Pour toute migration Supabase, vérifier l'ordre, l'environnement cible, les dépendances, les politiques RLS et le statut réel d'application avant d'agir.
- Pour les PR Dependabot, examiner les changelogs et lancer les vérifications avant fusion ; ne pas fusionner automatiquement.
