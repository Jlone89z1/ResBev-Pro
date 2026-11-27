# Suivi par produit

Dans **Suivi par produit**, choisissez une référence par nom ou SKU, tous les emplacements ou un emplacement, puis une période. Les produits archivés restent consultables.

- **Stock** — Le solde initial, les entrées, les sorties et le solde de clôture sont calculés au niveau de chaque emplacement dans l’unité de base du produit. La colonne Stock actuel montre le dernier solde disponible. Le journal indique la date, le motif, la référence et le solde après chaque mouvement, avec 50 mouvements par page.
- **Lots** — La liste présente les lots encore en stock au moment de la consultation et indique ceux dont la date de péremption est dépassée.
- **Ventes** — Le filtre utilise la date d’émission du ticket. Le détail montre le numéro de ticket, la commande, le serveur ou la serveuse si renseigné, l’emplacement et le prix historique de chaque format vendu. Il contient 50 lignes par page. Le récapitulatif calcule le TTC par format et devise sur la période. Les unités de format (verres, cartons, bouteilles ou portions) se lisent séparément des unités de stock.
- **CSV** — Les pages de mouvements et de ventes affichées sont exportables.

Les mouvements de la recette d’un produit apparaissent dans le journal de chaque ingrédient utilisé. Le journal de vente est attaché au produit commercial vendu. Une commande peut avoir déjà consommé du stock alors qu’elle attend le paiement. Les ventes du module portent sur les commandes payées. Les tickets historiques en USD sont affichés et totalisés séparément des tickets CDF.

La permission **stock** ouvre le suivi des quantités et des lots. La permission **reports** ouvre l’historique commercial. Dans les deux cas, seules les données de l’établissement sélectionné sont retournées. La 1.5 lit les données existantes et s’installe directement sur la base 1.4.
