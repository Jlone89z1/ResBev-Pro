# Catalogue des articles

Pour une installation 1.5, sauvegardez la base puis exécutez une fois `database/migrations/1.6.sql` sur la base existante dans phpMyAdmin. Déployez le code PHP et le dossier public, en conservant votre `config.php`. Une installation neuve utilise uniquement `database/schema.sql`.

Dans **Catalogue → Créer un article**, saisissez le nom, la catégorie, l’unité de stock et le poste de préparation. Ajoutez la marque, la description et le code-barres fournisseur si disponibles. La douchette peut saisir le code dans le champ fournisseur. Le code saisi est stocké comme du texte, avec les zéros initiaux. Le préfixe RB- est réservé aux étiquettes internes.

- Le nouveau formulaire génère une référence ART- unique à l’enregistrement. Les anciennes références, comme BOI-000001, restent valables.
- L’action **Étiquette** génère un code Code 128 du type RB-42. Il identifie le produit dans la base de l’installation. Le code fournisseur existant reste utilisable. Dans le Point de vente, le scan dans la recherche affiche les formats actifs du produit pour que l’opérateur choisisse le bon conditionnement.
- Pour proposer une vente dès la création, renseignez le prix HT CDF et, si nécessaire, le libellé et la TVA. Ce premier format correspond à une unité de stock et au site actif. Pour un casier, un carton ou une autre conversion, créez le format dans **Formats et tarifs du site** avec son facteur.
- Pour retirer un article de la vente, ouvrez sa fiche et choisissez **Archivé**. Le statut est global. Pour limiter la désactivation à un établissement, désactivez le format de vente dans cet établissement. L’historique et les mouvements existants restent consultables selon les permissions.
- Le tableau permet de filtrer, d’exporter les résultats en CSV et de rejoindre le suivi de l’article avec son produit présélectionné. L’impression de l’étiquette utilise le pilote d’impression du navigateur.
