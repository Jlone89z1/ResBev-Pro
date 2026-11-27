# Paramètres par établissement

Dans ResBev Pro, choisissez un établissement dans le sélecteur, puis ouvrez **Paramètres**. L’écran est accessible aux administrateurs et aux gérants. L’administrateur peut déléguer la permission `settings` dans **Administration → Permissions par rôle**. L’enregistrement s’applique à l’établissement sélectionné et figure dans le journal d’audit.

- **Identité et tickets.** Le nom commercial, l’adresse, le téléphone et le message de pied de page apparaissent sur les nouveaux tickets de vente. Le ticket conserve son en-tête et son modèle à l’émission. Choisissez le modèle 58 ou 80 mm, puis sélectionnez la largeur correspondante dans le pilote de l’imprimante. L’option d’impression automatique commande l’ouverture du dialogue après encaissement. Un opérateur peut modifier cette préférence dans l’écran de caisse pour sa session d’écran.
- **Point de vente.** Choisissez le stock de service et le bar proposés à l’ouverture d’une commande. L’opérateur peut sélectionner un autre emplacement compatible. Créez d’abord les emplacements dans **Stocks**. L’option de stock négatif concerne le service général. Un bar configuré exige un stock disponible.
- **Menu QR.** La visibilité du menu public se règle par établissement. Désactiver le menu rend l’ancienne URL indisponible jusqu’à sa réactivation.
- **Devises.** Le taux CDF du jour se consulte dans **Paramètres**. Sa modification exige la permission Rapports. Les ventes sont en CDF et le grand livre est en USD.

Pour la mise à niveau depuis la 1.2, appliquez `database/migrations/1.3.sql` après sauvegarde et avant d’ouvrir l’interface. Les paramètres initiaux des sites existants reprennent le fonctionnement de la 1.2. Les tickets précédents gardent les données déjà disponibles. Les tickets émis en 1.3 enregistrent leur propre profil d’impression.

L’installation serveur utilise `config.php` pour l’accès à la base, HTTPS et la clé MFA. Conservez ce fichier hors du dossier public selon le guide de déploiement.
