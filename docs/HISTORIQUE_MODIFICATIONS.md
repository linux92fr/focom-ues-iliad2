# Historique de continuité — FOCOM UES ILIAD

Ce journal démarre avec la mise en place du système de continuité. Il ne remplace pas l'historique Git, les PR ni les historiques des services externes.

## 2026-12-17 — Mise en place de la documentation de continuité

- Inspection du dépôt GitHub `linux92fr/focom-ues-iliad2`.
- Confirmation de la branche par défaut `main`.
- Confirmation de la stack à partir de `package.json`, `.nvmrc`, `.env.example`, `src/integrations/supabase/client.ts` et `supabase/config.toml`.
- Repérage des répertoires applicatifs, migrations et fonctions Edge.
- Repérage des PR ouvertes #326, #327 et #328 relatives aux dépendances ; elles doivent être examinées séparément avant fusion.
- Création de la branche documentaire `docs/continuite-projet` depuis `main`.
- Création initiale des documents de continuité. Aucun code applicatif, schéma SQL, secret ou paramètre de service externe n'a été modifié.
- Ouverture de la PR #329 vers `main` : https://github.com/linux92fr/focom-ues-iliad2/pull/329. PR ouverte, non fusionnée.

## Règle pour les prochaines entrées

Pour chaque entrée, consigner :
- date ;
- objectif et décision ;
- fichiers modifiés ;
- commit ou PR ;
- tests exécutés et résultat ;
- déploiement effectué ou non ;
- points restant à vérifier.

Ne déclarer un déploiement ou une migration comme effectué que sur preuve explicite.
