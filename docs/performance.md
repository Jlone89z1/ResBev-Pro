# Performance de ResBev Pro 1.7

## Installer
Pour une installation 1.7, sauvegarder la base puis appliquer une fois `database/migrations/1.7-performance.sql`. Déployer `api` et `public`, y compris `public/.htaccess`, en gardant `config.php`. Pour une base neuve, utiliser `database/schema.sql`.

Sous Apache/WampServer, vérifier que les directives du projet sont prises en compte et que les modules headers et deflate sont activés. Contrôler l'encodage gzip et le cache des actifs versionnés dans l'onglet Réseau. Tester aussi la mise à jour du service worker.

## Couverture
- Interface. Les états de chargement affichent un squelette. Le bar et la cuisine affichent la transition dès le clic, avec retour à l'état précédent en cas d'erreur. La caisse attend la confirmation du serveur avant d'afficher un paiement réussi.
- Recherche et rendu. Les filtres principaux attendent 180 ms. Entrée au scanner traite la saisie actuelle immédiatement. Les tableaux affichent une page, et le navigateur peut différer le rendu des cartes POS éloignées de la zone visible. La virtualisation des grandes tables reste à étudier avec des données réelles.
- Fichiers. La page de connexion utilise le WebP et la police Inter latine WOFF2 est locale. Les écrans principaux ont des fichiers JS séparés, avec préchargement de leur code sur intention de navigation et téléchargement parallèle des données. Le service worker met en cache les actifs chargés. Aucun script externe n'est requis pour le démarrage.
- API et SQL. Lectures concurrentes identiques regroupées pour le même site et contexte. Délais de 12 s en lecture et 25 s en écriture côté navigateur. L'encaissement garde ses références idempotentes. L'annuaire des lots charge 25 résultats par page côté serveur. La vente charge les offres demandées et les recettes en lot. Deux index ciblent les commandes récentes et les factures par période. PDO est partagé dans la requête PHP.
- Mesures. Paramètres → Général → Performance et cache expose les temps disponibles sur l'appareil. L'API retourne Server-Timing et peut journaliser les réponses lentes avec `RESBEV_SLOW_REQUEST_MS` côté serveur. Le seuil n'active aucune exportation de données.

## Recette réseau et infrastructure
Utiliser le menu Performance sur le poste de caisse et sur un téléphone ancien. Effectuer, à froid puis à chaud, une connexion, une recherche, un scan, un encaissement CDF et une navigation vers les lots. Comparer le premier contenu affiché, le délai API et le temps d'ajout au panier. Refaire les parcours sur un débit bridé et sur le LAN privé d'Internet. Tester la reprise ticket et vérifier l'absence de doublons.

Le déploiement CDN, Redis, une file de traitements en arrière-plan, le regroupement des connexions entre processus PHP, le placement des services, le répartiteur de trafic, OpenTelemetry et la collecte centralisée des mesures demandent la topologie et les accès de l'hébergement. Réserver un éventuel CDN aux actifs publics versionnés et conserver l'API de caisse sur son origine locale. Avant d'utiliser Redis, définir l'isolation des données par site et l'invalidation des stocks et tarifs. Le réapprovisionnement existant calcule une prévision structurée et ne diffuse pas de texte généré en direct.
