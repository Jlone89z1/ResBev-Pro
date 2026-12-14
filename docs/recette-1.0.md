# ResBev Pro ERP V3.0 — Release 1.0 : recette et tableau de pilotage

Ce document trace la recette de la Release 1.0 (Phase 3, lots A à F). Il se régénère avec
`RESBEV_TEST_PASSWORD=... tests/recette-1.0.sh docs/recette-1.0-resultats.md` sur un poste de test.

## Scénarios du dossier Phase 1

| Scénario | Attendu | Recette | Résultat |
|---|---|---|---|
| 1 | Achat de 10 casiers de 24 → 240 unités | stock_achats, catalogue | OK |
| 2 | Vente de 5 → 235, ticket numéroté, paiement lié | caisse | OK |
| 3 | Transfert de 2 casiers : dépôt −48, transit 48, bar +48 | stock_achats | OK |
| 6 | Annulation autorisée, mouvement inverse, approbateur et motif audités | caisse | OK |
| 7 | Paiement mixte CDF et USD, taux figé, monnaie rendue | caisse | OK |
| 10 | Clôture avec écart par mode, justification obligatoire, caisse verrouillée | caisse | OK |
| 11 | Ajustement d'inventaire approuvé par un second utilisateur | inventaires | OK |
| 15 | Isolation entre entreprises | socle | OK |
| 16 | Deux caisses, dernière unité vendue une seule fois | caisse | OK |
| 18 | Vente après minuit rattachée à la journée de la veille | caisse | OK |
| — | Idempotence : même clé, une seule vente | caisse, recette, pos_checkout | OK |
| — | Facture vérifiable, numérotation contrôlée | documents | OK |

## Résultat de la dernière exécution (14/12/2026)

17 recettes sur 17 sont vertes. La recette de maintenance (`tests/maintenance.py`, purge et restauration en base
jetable) est verte aussi ; elle se lance à part avec une configuration SuperAdmin.

| Recette | Périmètre | Résultat | Durée | Dernière ligne |
|---|---|---|---|---|
| recette | 1.7 (chaîne) | OK | 1 s | OK : catalogue, achats partiels, FEFO, inventaire, idempotence, annulation, KDS, paiements mixtes, crédit, clôture, rapports, RBAC, isolation des sites. |
| avance | 1.7 (chaîne) | OK | 1 s | OK : TOTP et codes de secours, révocation de sessions, rôles, campagne aveugle et conflits, comptabilité équilibrée, clôture, contrepassation, règlement et dépenses. |
| exploitation | 1.7 (chaîne) | OK | 0 s | OK : prix et encaissements CDF exacts, ticket, transfert multi-lots atomique, stock bar, matériel et isolation. |
| parametres | 1.7 (chaîne) | OK | 1 s | OK : paramètres par site, permissions, validation des emplacements, conflit de version, QR et historique des tickets. |
| salle | 1.7 (chaîne) | OK | 0 s | OK : fiches de salle, comptes liés, affectation automatique, relève auditée, ticket historique, ventes par serveur et isolation. |
| historique | 1.7 (chaîne) | OK | 1 s | OK : suivi par produit, stock réconcilié, ventes CDF par bar et accès distincts. |
| suite | 1.7 (chaîne) | OK | 0 s | OK : modules console, historique client, accès et cloisonnement par site. |
| user_profile | 1.7 (chaîne) | OK | 1 s | OK : profil, accès des cinq rôles, préférences et activité cloisonnées. |
| pos_checkout | 1.7 (chaîne) | OK | 0 s | OK : encaissement POS atomique, monnaie CDF, ticket, relance idempotente. |
| socle | lot A | OK | 33 s | OK : entreprises isolées (scénario 15), catalogue et rôles par entreprise, rôle par établissement, PIN et verrouillage serveur, blocage après 5 erreurs, fiche entreprise, MFA obligatoire, audit filtré. |
| articles | lot B | OK | 0 s | OK : création atomique avec tarif, code généré, doublon refusé, archivage et codes existants. |
| catalogue | lot B | OK | 1 s | OK : unités, article enrichi, conditionnements et codes-barres uniques, recherche par code, fournisseur enrichi, 10 casiers = 240 bouteilles, péremption obligatoire, dernier coût, historique des tarifs, import CSV avec doublons, isolation. |
| import_boissons | lot B | OK | 0 s | OK : 53 références, relance sans doublon, PRIMUS préservé et passage du POS à configurer au format tarifé. |
| stock_achats | lot C | OK | 0 s | OK : 10 casiers = 240 bouteilles en deux réceptions, bon annulé et bon soldé, transfert demandé → en transit → reçu (dépôt −48, transit 48, bar +48), écart de réception motivé, annulation d'un envoi, transfert direct conservé, registre filtré et non modifiable, emplacement hors ser |
| inventaires | lot D | OK | 1 s | OK : scénario 11 (écart valorisé, ajustement après approbation d'un second utilisateur), comptage à l'aveugle, double comptage avec arbitrage, auto-approbation refusée, rapport, comptage rapide et paramètre par établissement. |
| caisse | lot E | OK | 1 s | OK : scénarios 2 (vente, ticket, paiement lié), 18 (journée commerciale), 7 (CDF + USD, taux figé, monnaie), 6 (remboursement approuvé par PIN, avoir, stock rétabli), 16 (dernière unité), 10 (clôture par coupure, écart par mode, justification, Z numéroté, caisse verrouillée), idempotenc |
| documents | lot F | OK | 0 s | OK : facture A4 (numéro, mentions légales, TVA ventilée), vérification publique par QR sans donnée client, client facturé figé, facture remboursée signalée avec son avoir, factures et avoirs non modifiables en base, contrôle de numérotation (trou détecté), tableau de pilotage. |
