# ResBev Pro ERP V3.0 — Phase 3, lot C : stock et achats

## Ce qui change

- **Transferts en trois étapes.** Un bon de transfert est d'abord *demandé* : le stock ne bouge pas. À l'*expédition*, la marchandise sort de l'emplacement source et devient « en transit ». Les lots, les dates de péremption et le coût sortis sont conservés. À la *réception*, la marchandise entre dans l'emplacement destinataire avec les mêmes lots et le même coût. On peut expédier moins que demandé. Pour un écart à la réception (casse, manquant), le motif est obligatoire : l'écart est passé en perte « Écart de transfert » au registre et en comptabilité (compte 658). Une demande s'annule librement. Un envoi en transit s'annule avec la permission de validation du stock, et la marchandise revient alors dans l'emplacement source. Le transfert immédiat de la 1.7 reste disponible (« Transférer immédiatement »).
- **Transferts entre tous les emplacements.** Les transferts ne sont plus limités au sens dépôt → bar ni aux boissons. Tout emplacement en service de l'établissement peut être source ou destinataire. L'écran s'appelle désormais « Transferts ».
- **En transit.** L'écran Transferts affiche les quantités et la valeur en transit, bon par bon.
- **Registre des mouvements.** Chaque mouvement garde son auteur et une note facultative (motif d'écart, d'annulation…). Le registre a des filtres côté serveur (emplacement, article, motif, période, référence ou note) et une pagination. Il ne se modifie pas : deux déclencheurs MySQL refusent toute modification et toute suppression, même directement en base. Seules la purge et la restauration du SuperAdmin peuvent vider la table, en mode maintenance.
- **Emplacements hors service.** Un emplacement peut être mis hors service s'il est vide, sans transfert en cours et sans bon de commande ouvert. Il disparaît alors des choix et refuse tout nouveau mouvement, mais son historique reste consultable.
- **Bons de commande.** Nouveaux champs : date de livraison prévue et note. Le créateur et l'approbateur sont enregistrés. Un bon sans aucune réception peut être *annulé*. Un bon partiellement reçu peut être *soldé* : le reliquat ne sera pas livré, et la réception est ensuite refusée. Ces deux actions demandent un motif et la permission de validation du stock. Un fournisseur inactif ne peut plus recevoir de commande.
- **Réceptions partielles et scénario 1.** Rien ne change par rapport aux lots précédents : 10 casiers de 24 reçus en deux fois donnent 240 bouteilles, avec un coût moyen recalculé et un mouvement lié à chaque réception (référence `BC-n`).

## API

- `GET stock/ledger` : registre filtré et paginé (`warehouse_id`, `product_id`, `reason`, `from`, `to`, `q`, `page`, `size`).
- `POST depot` : `action` = `direct` (par défaut, comportement 1.7), `request`, `ship`, `receive` (lignes reçues et `note` en cas d'écart) ou `cancel` (`reason`).
- `GET depot` : ajoute `in_transit` et le statut et les auteurs de chaque bon.
- `POST purchase` : ajoute `expected_on` et `note` à la création, et les actions `cancel` et `close` (`reason`).
- `master` `warehouses` : ajoute le champ `active`.

## Mettre à jour une installation (lots A et B appliqués)

1. Sauvegarder la base. Faire la mise à jour hors service.
2. Appliquer `database/migrations/3.0-stock.sql`, avec le client `mysql` (le fichier utilise `DELIMITER` pour les déclencheurs). Le compte qui applique la migration doit avoir le droit `TRIGGER`. Si le journal binaire est actif, il faut aussi `SUPER` ou `log_bin_trust_function_creators=1`.
3. Déployer `api`, `bin` et `public`.

Les transferts existants passent au statut « Réceptionné » et les bons de commande gardent leur statut. Testé sur une base 1.7 peuplée.

## Tests

- `tests/stock_achats.py` (nouveau, base de démonstration fraîche) couvre :
  - le scénario 1, en deux réceptions partielles ;
  - l'annulation et le solde d'un bon de commande ;
  - le scénario 3 : demande, puis expédition (dépôt −48, transit 48), puis réception (bar +48) ;
  - un écart de réception motivé ;
  - l'annulation d'un envoi en transit ;
  - le transfert direct ;
  - les filtres du registre ;
  - le refus d'une modification ou d'une suppression directe en base ;
  - les emplacements hors service.
- `tests/maintenance.py`, en base jetable : la purge et la restauration passent avec les déclencheurs.
- Les recettes existantes sont inchangées et toutes vertes.

## Limites connues

- Les transferts restent internes à un établissement. Un transfert entre deux établissements d'une même entreprise n'est pas encore possible.
- Le stock en transit n'apparaît pas dans « Stocks par dépôt ». Il est visible dans l'écran Transferts.
