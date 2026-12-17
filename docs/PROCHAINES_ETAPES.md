# État et prochaines étapes — FOCOM UES ILIAD

Dernière vérification GitHub : 17 décembre 2026.

## 1. État de cette opération

**État :** documentation initiale créée et proposée en PR #329 (ouverte, non fusionnée).

- Branche de travail créée : `docs/continuite-projet`.
- PR de revue : https://github.com/linux92fr/focom-ues-iliad2/pull/329.
- Aucun changement applicatif prévu.
- Aucune migration Supabase exécutée.
- Aucun déploiement effectué.
- La création des documents doit être vérifiée par relecture des fichiers et comparaison de branche.

## 2. Points à faire en priorité

1. **Vérifier la documentation de continuité** : relire les documents créés, corriger toute information incorrecte et compléter les liens vers les pages/flux critiques.
2. **Confirmer l'environnement local** : vérifier que le dépôt est bien cloné sur le PC de travail, relever la branche locale et les éventuelles modifications non commitées. Ne jamais écraser de changements locaux.
3. **Vérifier l'environnement de production** : confirmer l'hébergeur, le projet de déploiement, la branche source, la commande de build, le dossier publié et les variables requises.
4. **Vérifier Supabase** : confirmer le projet cible, l'état réel des migrations, les Edge Functions déployées, les secrets et les politiques RLS.
5. **Faire l'inventaire des incidents encore ouverts** : tester notamment le gel intermittent des clics, les uploads mobiles, l'authentification, les envois newsletter et les parcours administrateur.
6. **Examiner les PR Dependabot ouvertes** :
   - #326 — dépendances de développement (dont TypeScript et Vite).
   - #327 — groupe de dépendances de production.
   - #328 — Vite.
   Ne pas fusionner sans analyse des changements, tests de build et validation des parcours critiques.
7. **Récupérer le contexte du dernier chat de développement** : ce dépôt ne contient pas l'historique complet des conversations. Ajouter les demandes en cours, choix récents et tests utilisateur dans ce journal.

## 3. PR ouvertes observées lors de l'audit

Liste non exhaustive et susceptible d'évoluer :
- #328 — chore(deps-dev): bump vite from 8.3.5 to 8.4.4.
- #327 — mise à jour groupée des dépendances de production.
- #326 — mise à jour groupée des dépendances de développement.
- #319 et #318 — mises à jour de dépendances.
- #306 — mise à jour cross-spawn.
- #266 — numéro de permanence FO sur la page d'accueil.
- #240 — prévisualisation accueil.
- #232 — délais lors de la création d'articles.
- #197 — retrait du compositeur d'affiches du panneau d'administration.

La liste des PR et leur état doivent être rechargés sur GitHub au début de chaque reprise. Une PR ouverte ne signifie pas nécessairement qu'elle est toujours pertinente ou qu'elle doit être fusionnée.

## 4. Incidents et régressions à revalider

Des conversations antérieures ont signalé :
- gel intermittent du site : les clics ne répondaient plus alors que le curseur continuait de bouger ;
- problèmes d'affichage mobile (menus, header, superpositions) ;
- difficultés d'upload depuis mobile ;
- difficultés de livraison d'e-mails / newsletter ;
- erreurs ponctuelles d'authentification et de redirection.

Certains sujets ont pu être corrigés depuis. Ne pas les traiter comme des bugs confirmés sans reproduire le problème sur la version actuelle.

## 5. Conditions pour clôturer la mise en place

- [ ] Les fichiers sont présents sur la branche GitHub.
- [ ] Les mêmes fichiers sont présents dans une copie locale du PC.
- [ ] Les contenus locaux et GitHub sont identiques.
- [ ] Le nouveau chat sait retrouver l'état réel du dépôt et les prochaines étapes.
- [ ] La branche documentaire est fusionnée seulement après validation de l'utilisateur.
