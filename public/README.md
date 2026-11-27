# ResBev Pro 1.6

Application de gestion pour restaurant, bar et dépôt de boissons. L’archive contient les sources React, l’interface compilée, l’API PHP natif, le schéma SQL, un jeu de démonstration et la recette automatisée.

## Mettre à niveau une installation existante

Sauvegardez et testez la restauration, puis arrêtez le service applicatif pendant la mise à niveau. Depuis la 1.5, appliquez la migration `database/migrations/1.6.sql` une seule fois. Pour une version antérieure, appliquez aussi les migrations manquantes dans l’ordre. Déployez les fichiers et remettez le `config.php` privé en place. Pour une base neuve, importez uniquement `database/schema.sql`.

[Guide 1.6 — Catalogue des articles](docs/version-1.6.md)

[Guide 1.5 — Suivi par produit](docs/version-1.5.md)

[Guide 1.4 — Personnel de salle](docs/version-1.4.md)

[Guide 1.3 — Paramètres par établissement](docs/version-1.3.md)

[Guide 1.2 — Vente en CDF, matériel, dépôt → bar et tickets](docs/version-1.2.md)

## Premier lancement sur Windows

**Prérequis** — PHP 8.2+ avec PDO MySQL, MySQL 8 ou MariaDB 10.11+, un navigateur récent et, pour la recette automatisée, Python 3. L’interface compilée est dans `public/` et peut être utilisée directement. Node.js sert à reconstruire l’interface après modification.

1. Décompressez l’archive et ouvrez PowerShell dans le dossier `resbev-pro`. Vérifiez que `php -v` et `php -m` affichent PHP et `pdo_mysql`. Sous WampServer, utilisez au besoin le chemin complet de votre `php.exe`.
2. Créez la base `resbev_pro` en `utf8mb4` puis importez `database/schema.sql` dans cette base avec phpMyAdmin, HeidiSQL ou le client MySQL. Le script cible une base vide.
3. Exécutez `Copy-Item config.example.php config.php`. Renseignez le compte de base et son mot de passe dans `config.php`. Pour un test sur **127.0.0.1 uniquement**, définissez temporairement `require_https` à `false`.
4. Créez votre administrateur et le premier site. Saisissez un mot de passe unique, d’au moins 12 caractères.

   ```powershell
   $env:RESBEV_ADMIN_PASSWORD = [System.Net.NetworkCredential]::new('', (Read-Host 'Mot de passe administrateur' -AsSecureString)).Password
   php bin/setup.php admin@example.com "Restaurant Kinshasa"
   Remove-Item Env:RESBEV_ADMIN_PASSWORD
   ```

5. Facultatif, sur une base réservée aux essais, chargez les articles, tarifs, lots, tables et le client de démonstration avec `php bin/demo.php 1 --demo`. Le taux CDF de démonstration sert aux essais.
6. Démarrez `php -S 127.0.0.1:8080 -t public` et ouvrez [http://127.0.0.1:8080](http://127.0.0.1:8080). Connectez-vous avec le compte créé à l’étape 4.

## Utilisation

| Rôle | Parcours |
|---|---|
| Administrateur | Créer les sites et comptes, affecter les utilisateurs, régler les permissions et télécharger le QR du menu public. |
| Gérant | Configurer produits, conditionnements et recettes, approuver achats et inventaires, suivre les marges et les alertes. |
| Magasinier | Créer les bons, recevoir par lot, enregistrer pertes et transferts puis saisir les inventaires. |
| Serveur | Choisir le canal, la table et le dépôt, saisir les articles et envoyer la commande aux postes. |
| Bar et cuisine | Passer les lignes de Reçu à En préparation, Prêt puis Servi. Le poste s’actualise toutes les 10 secondes. |
| Caissier | Ouvrir la caisse par devise, saisir les règlements, sortir la facture et clôturer avec les espèces comptées. |
| Comptable | Suivre dépenses, CA facturé, marge brute, pertes, performance par utilisateur et exporter les tableaux. |

**Première vente d’essai** — Dans Point de vente, choisissez une eau et un plat, sélectionnez le dépôt principal puis envoyez la commande. Vérifiez les deux tickets, ouvrez une caisse, payez la commande puis contrôlez la facture, le stock et le rapport de vente.

**Tarifs et stocks** — Les prix de vente sont saisis hors taxe en CDF. Les coûts d’achat et le grand livre sont suivis en USD. Pour vendre un verre de 25 cl, utilisez `cl` comme unité de stock, puis `25` comme facteur de vente. Pour un plat, saisissez la recette en unités de stock de chaque ingrédient. Le dépôt choisi au POS fournit les ingrédients de toute la commande. Le site initial autorise le stock négatif avec audit. Le gérant peut adopter une politique de blocage via un administrateur.

**Réseau** — Le serveur Windows local peut fonctionner sur le LAN pendant une coupure Internet. En cas de coupure entre le poste et le serveur, un POS déjà ouvert garde ses données en mémoire et met les nouvelles commandes en file persistante par compte et site. Une fois reconnecté, il les renvoie avec la même clé. Une divergence de prix ou de stock exige une vérification du serveur avant de ressaisir ou retirer l’ordre. La file est locale au navigateur. Une suppression de ses données peut effacer les commandes en attente.

**Mobile Money et carte** — Saisissez le montant et la référence du paiement reçu. Les commandes nouvelles sont encaissées en CDF, y compris les paiements répartis entre plusieurs modes. Saisissez le taux CDF du jour pour l’équivalence comptable USD.

## Développement et recette

```sh
cd frontend
npm ci
npm run build
```

Utilisez Node.js 20.19+ ou 22.12+. Le build écrit dans `public/` et actualise la liste des ressources PWA. Déployez l’API et le front sur la même origine. Les changements d’API et de données sont découplés des assets précompilés.

```powershell
$env:RESBEV_URL = "http://127.0.0.1:8080"
$env:RESBEV_TEST_EMAIL = "admin@example.com"
$env:RESBEV_TEST_PASSWORD = [System.Net.NetworkCredential]::new('', (Read-Host 'Mot de passe du compte de recette' -AsSecureString)).Password
python tests/recette.py
# Avec une clé MFA configurée côté serveur
python tests/avance.py
python tests/exploitation.py
python tests/parametres.py
python tests/salle.py
python tests/historique.py
python tests/articles.py
Remove-Item Env:RESBEV_TEST_PASSWORD
```

Exécutez la recette sur une base fraîche avec le jeu de démonstration. Le script écrit des commandes, des paiements et des comptes.

- [Déploiement, sauvegarde et reprise du pilote](docs/deploiement.md)
- [Périmètre, architecture et critères de recette](docs/couverture.md)
- [Contrat d’API OpenAPI](docs/openapi.json)
