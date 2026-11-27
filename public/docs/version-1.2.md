# Vente CDF et exploitation

## Mise en service

1. Pour une base 1.1, sauvegardez et appliquez une fois `database/migrations/1.2.sql` hors activité. Pour une base 1.0, jouez d’abord la 1.1. Pour une installation neuve, utilisez le schéma intégral.
2. Dans **Caisse et factures → Taux du jour**, saisissez le nombre de francs congolais pour un dollar. Le taux sert à reporter les nouvelles ventes dans le grand livre USD. Un gérant disposant de la permission Rapports et de l’accès Caisse peut configurer ce taux.
3. Dans **Catalogue**, saisissez les prix de vente et de promotion hors taxe en CDF. Un tarif de la 1.1 est converti au taux du jour jusqu’à l’enregistrement d’un prix fixe en CDF. Le prix et le taux sont enregistrés lors de la création de la commande.
4. Ouvrez la caisse. Réglez la nouvelle commande en CDF. Vous pouvez combiner espèces, carte, Mobile Money et crédit client, à concurrence exacte du montant CDF. Une commande de la 1.1 déjà ouverte conserve son circuit de règlement historique. Les anciens tickets et les anciens soldes s’affichent dans leur unité d’origine. Les rapports incluent une colonne distincte pour les nouvelles ventes CDF.
5. Émettez le ticket après validation. L’option d’impression propose le dialogue du navigateur. Choisissez l’imprimante thermique et son format de papier dans le pilote Windows, typiquement 80 mm, ou l’enregistrement PDF. L’historique permet de réimprimer un ticket sans réencaisser.

## Réapprovisionner le bar

Dans **Stocks → Dépôts**, créez un emplacement de type **Bar** et conservez le stock de réserve dans un emplacement de type **Dépôt**. Un emplacement **Cuisine** peut être créé pour les ingrédients et plats.

Dans **Dépôt → bar**, choisissez le dépôt source, ajoutez une ou plusieurs boissons, sélectionnez le bar destinataire puis validez. Le bon DB porte un numéro et conserve l’opérateur, les lignes et la référence. Un échec sur une ligne annule l’ensemble du transfert. Les lots non expirés sont sortis selon la date de péremption et conservent leur échéance à destination.

Au point de vente, sélectionnez le bar de service pour les boissons. Les lignes cuisine utilisent le stock de service sélectionné. Le bar ne vend que les quantités dont il dispose. Si aucun bar n’est configuré, le stock de service couvre les deux postes.

## Suivre le matériel et les vides

Créez un article par format de bouteille vide ou par type de matériel. Les catégories Bouteilles vides, Cahiers, Verres, Plateaux, Chaises et Tables sont disponibles. Configurez le seuil d’alerte puis enregistrez les quantités initiales par emplacement.

Enregistrez les entrées, transferts, casses, pertes, consommations ou retours. Pour rendre des bouteilles vides au fournisseur, choisissez **Retour fournisseur** et saisissez sa référence. Le mouvement débite la quantité de vides et reste consultable dans le journal. Le nombre de vides est saisi manuellement au retour physique. Le matériel est suivi en quantités et son comptage correctif nécessite la permission de validation de stock.

## Achats fournisseurs

Chaque réception validée est rattachée à un numéro BR, même lors d’une livraison partielle. Imprimez le ticket de réception après avoir vérifié le lot et la quantité. L’écran **Achats → Tickets de réception** permet de le rouvrir. Les réceptions antérieures à la migration gardent leur historique de stock. Les tickets BR sont générés à partir de la version 1.2.

## Validation

Les scripts `tests/recette.py`, `tests/avance.py` et `tests/exploitation.py` couvrent le parcours API sur la base de démonstration. Testez une impression réelle sur le poste de caisse avant ouverture. L’intégration utilise l’impression du navigateur et le pilote installé pour l’imprimante.
