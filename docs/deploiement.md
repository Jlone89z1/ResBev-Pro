# Déploiement et sauvegarde

## Windows Server sur le LAN

Installez PHP 8.2+ et MySQL/MariaDB. Créez un compte SQL dédié au schéma et un compte de service pour le serveur web. Protégez le dossier parent par les ACL Windows. Le compte web lit les fichiers PHP et la configuration. Il écrit dans le répertoire des sessions PHP, situé hors racine web.

Sous Apache, utilisez le dossier `resbev-pro/public` comme DocumentRoot du VirtualHost. Activez `mod_headers`, les overrides FileInfo et Options ou reportez les directives de `public/.htaccess` dans le VirtualHost. L’API utilise le chemin `/api.php/v1/…`, qui doit être transmis comme PATH_INFO. Testez depuis un poste LAN avec `https://votre-hote/api.php/v1/auth/me`. Avant connexion, la réponse attendue est HTTP 401 avec JSON. Utilisez un nom DNS interne et un certificat approuvé sur chaque terminal.

Sur IIS avec FastCGI, mappez PHP vers `php-cgi.exe`, assurez la transmission du PATH_INFO et définissez `index.html` comme document par défaut. Contrôlez le résultat du même test HTTP avant d’autoriser la caisse. Le chemin IIS reste à vérifier sur l’infrastructure cible.

## VPS Linux

Le VPS peut héberger une instance indépendante ou un serveur central accessible à plusieurs établissements. Configurez PHP-FPM, HTTPS et le dossier `public/` comme seule racine web. En mode distribué, la base locale et celle du VPS constituent des instances indépendantes. La synchronisation de données entre leurs bases reste à concevoir. Évitez deux bases simultanément actives pour la caisse d’un même établissement.

Exemple de bloc à adapter au service PHP-FPM et au certificat de l’hôte.

```nginx
root /srv/resbev-pro/public;
index index.html;
client_max_body_size 256k;
add_header X-Content-Type-Options nosniff always;
add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'" always;
location ~ ^/api\.php(?<api_path>/v1/.+)$ {
    include fastcgi_params;
    fastcgi_param SCRIPT_FILENAME $document_root/api.php;
    fastcgi_param PATH_INFO $api_path;
    fastcgi_param HTTPS on;
    fastcgi_pass unix:/run/php/php-fpm.sock;
}
location ~ \.php(?:/|$) { return 404; }
location / { try_files $uri $uri/ =404; }
```

Séparez le compte d’installation SQL du compte applicatif. Le compte web utilise SELECT, INSERT et UPDATE sur les tables courantes et une autorisation DELETE ciblée sur `login_limits`, `role_permissions`, `role_directory`, `user_sites`, `recipe_items` et `auth_recovery_codes`. Accordez SELECT et INSERT sur `audit_logs` et retirez UPDATE et DELETE sur cette table. Gardez `display_errors=Off`, `require_https=true`, la base non exposée sur Internet et le fichier `config.php` inaccessible hors du serveur. Définissez une politique de rétention avec un compte d’exploitation dédié pour les journaux et les clés d’idempotence.

## Sauvegarde et restauration

Créez un compte de sauvegarde dédié et un fichier d’options client protégé, par exemple `/etc/resbev/dump.cnf`. Sauvegardez chaque nuit via cron ou le Planificateur de tâches Windows. Gardez une copie chiffrée hors site et testez chaque mois sur une base isolée. Ajustez le nom de l’exécutable selon le moteur.

```sh
mariadb-dump --defaults-extra-file=/etc/resbev/dump.cnf --single-transaction --no-tablespaces resbev_pro > /backup/restreint/resbev_pro.sql
age -r "$RESBEV_BACKUP_RECIPIENT" -o /backup/resbev_pro.sql.age /backup/restreint/resbev_pro.sql
```

Vérifiez les codes de retour, la taille du fichier et la capacité de déchiffrement. Nettoyez le dump en clair après contrôle. Sous PowerShell, utilisez `--result-file=C:\\Sauvegardes\\resbev_pro.sql` pour éviter une conversion d’encodage via redirection. Restaurez un dump déchiffré dans une base vierge, copiez la configuration d’exploitation depuis la sauvegarde sécurisée, pointez l’instance d’essai vers la base restaurée puis vérifiez connexion, factures, stock et caisse. Mesurez le RPO et le RTO avant mise en production.

## Reprise de la base pilote

Sauvegardez `restaurant_erp` et créez `resbev_pro` à part. Importez le nouveau schéma et lancez `bin/setup.php` avec un administrateur choisi. Importez les sites et les produits via `database/import_pilote.sql` sur le même serveur et avec un compte d’installation. Relisez les données avant d’ouvrir les accès. Les produits du pilote gagnent un code `PILOTE-<id>`. Chaque site reçoit un dépôt principal. Recréez les accès des opérateurs avec les rôles adaptés et saisissez les coûts, conditionnements et prix. Les données restent en parallèle jusqu’à validation.
