# ResBev Pro ERP V3.0 — Phase 3, lot B : catalogue

## Ce qui change

- **Unités par entreprise.** Nouvelle table `units` (code, libellé, nature : comptage, volume ou poids). Chaque entreprise reçoit bouteille, canette, verre, unité, portion, repas, cl, l, ml, g, kg, plus les unités déjà utilisées par ses articles. L'unité de base d'un article se choisit dans cette liste : une faute de frappe (« bouteile ») est refusée. Produits → Unités permet d'en ajouter.
- **Conditionnements et conversions.** Nouvelle table `product_packagings` : un article peut avoir des conditionnements (casier 24, carton 12, fût 30 l…) avec leur facteur vers l'unité de base et leur propre code-barres. Le facteur est verrouillé dès qu'un bon de commande l'utilise, pour ne pas fausser l'historique.
- **Achat par conditionnement.** Une ligne de bon de commande se saisit en unité de base ou en conditionnement. L'écran affiche la conversion en direct (« 10 casiers = 240 bouteilles », « 12 $US par casier = 0,50 $US par bouteille »). La base enregistre la quantité saisie, le conditionnement et la quantité en unité de base. Le stock, le FEFO et le coût moyen restent calculés en unité de base, comme en 1.7.
- **Article enrichi.** Contenance (ml), degré d'alcool et « suivi de péremption obligatoire ». Pour un article suivi, la réception refuse un lot sans date de péremption.
- **Codes-barres uniques.** Un code-barres est unique dans l'entreprise, articles et conditionnements confondus. Le préfixe `RB-` reste réservé aux codes générés. Produits → Recherche par code retrouve l'article et le conditionnement à partir d'un code scanné, d'un code `RB-`, d'un SKU ou d'un code fournisseur.
- **Historique des tarifs.** Nouvelle table `offer_price_history`. Chaque changement de prix, de prix CDF, de TVA ou d'activation d'un format de vente est historisé avec son auteur. Les tarifs existants sont repris comme premier point d'historique.
- **Fournisseurs.** Téléphone, e-mail, adresse, NIF, RCCM, délai de paiement, devise (CDF ou USD) et actif/inactif. Nouvelle table `product_suppliers` : référence fournisseur, conditionnement habituel, fournisseur préféré et dernier coût reçu, mis à jour à chaque réception.
- **Import CSV avec détection des doublons.** Produits → Importer un fichier CSV. Le séparateur (`;` d'Excel français ou `,`) est détecté, les en-têtes français sont reconnus et un modèle est téléchargeable. L'aperçu classe chaque ligne : nouvelle, doublon (même code, même code-barres ou même nom + marque, au catalogue ou plus haut dans le fichier) ou invalide (unité inconnue, prix négatif…). Rien n'est écrit avant la confirmation, qui ne crée que les lignes nouvelles, 500 lignes au maximum par envoi. L'import est inscrit au journal d'audit.

## API

- `GET catalog/prices?offer_id=` : historique des tarifs d'un format.
- `GET catalog/lookup?code=` : recherche par code.
- `POST catalog/manage` : actions `unit`, `packaging`, `supplier_product`, `supplier_product_delete`.
- `POST catalog/import` : `rows` et `commit` (`0` pour l'aperçu, `1` pour créer).
- `POST purchase` : chaque ligne accepte `packaging_id` avec `packaging_qty` (nombre de conditionnements) ; `cost` est alors un coût par conditionnement.

`docs/openapi.json` et `docs/modele-donnees.md` sont à jour.

## Mettre à jour une installation (1.7 + lot A)

1. Sauvegarder la base. Faire la mise à jour hors service.
2. Appliquer `database/migrations/3.0-catalogue.sql`, après `3.0-socle.sql`. La migration ne s'applique qu'une fois.
3. Déployer `api`, `bin` et `public`.

Testé sur une base 1.7 peuplée : unités créées à partir des articles existants (y compris une unité non standard), historique des tarifs initialisé pour chaque format, fournisseurs existants passés en CDF et actifs.

## Tests

- `tests/catalogue.py` (nouveau, base de démonstration fraîche) : scénario « Conversions unitaires » (10 casiers de 24 reçus = 240 bouteilles, coût ramené à la bouteille), unités, codes-barres uniques, recherche par code, péremption obligatoire, dernier coût fournisseur, historique des tarifs, import CSV avec doublons et isolation entre entreprises.
- `frontend` : `npm test` couvre la lecture CSV (séparateurs, guillemets, BOM, en-têtes français).
- Recettes existantes inchangées et toutes vertes (chaîne `recette` → `pos_checkout`, puis `socle`, `articles`, `import_boissons`).

## Limites connues

- Pas encore de conditionnement à la vente : le POS vend toujours par format de vente (`offers`), comme en 1.7.
- L'import CSV crée des articles mais ne met pas à jour les articles existants : les doublons sont signalés, pas fusionnés.
- Le prix d'achat négocié par fournisseur se limite au dernier coût reçu ; les grilles tarifaires fournisseur arrivent avec le lot C.
