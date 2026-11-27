# ResBev Pro 1.7 — Connexion et profil

## Mettre à jour une installation 1.6

1. Sauvegarder la base et le fichier de configuration. Effectuer la mise à jour hors service.
2. Appliquer `database/migrations/1.7.sql` à la base existante.
3. Déployer les dossiers `api` et `public`. Conserver le fichier `config.php`.
4. Recharger le navigateur, ouvrir Mon compte et vérifier les cinq onglets.
5. Enregistrer un thème et un établissement de démarrage. Se reconnecter pour vérifier leur application.

Pour une base neuve, utiliser uniquement `database/schema.sql` et suivre le README. Depuis WampServer ou un hébergement, servir le dossier `public` et vérifier que les chemins API transmettent PATH_INFO. La configuration HTTPS et la sauvegarde sont décrites dans `docs/deploiement.md`.

L’activité affiche les 50 dernières sessions enregistrées et jusqu’à 50 opérations de caisse du compte pour le site actif. Le panneau des accès s’appuie sur les rôles et les affectations de l’application. Les administrateurs gardent la politique TOTP existante, avec activation depuis Mon compte.
