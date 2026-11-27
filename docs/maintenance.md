# Clôture et maintenance SuperAdmin

## Installation sur WampServer

1. Sauvegarder la base et son fichier privé `config.php`. Depuis la 1.7 Performance ou Boutons compacts, appliquer `database/migrations/1.7-maintenance.sql` dans phpMyAdmin, puis déployer `api` et `public`. Une installation neuve utilise le schéma complet.
2. Dans `config.php`, compléter `superadmin_user_ids` avec l'identifiant du compte administrateur désigné. Identifier ce compte en consultant ses valeurs `id`, `email` et `role` dans la table `users`. Un compte de rôle `admin` hors de cette liste reste administrateur ordinaire.
3. Générer une clé dédiée avec `php -r "echo bin2hex(random_bytes(32)), PHP_EOL;"`. Renseigner cette valeur dans `maintenance_backup_key` et en conserver une copie protégée, distincte des fichiers JSON.
4. Autoriser le compte SQL de l'application à lire les trois nouvelles tables et à écrire les sauvegardes et clôtures. Pour activer la restauration et la purge, accorder les droits DELETE uniquement sur les tables énumérées dans `OPERATIONAL_TABLES` dans `api/maintenance.php`, plus les droits DML nécessaires à la réinsertion. Pour la vérification du schéma, le compte doit pouvoir consulter les colonnes de ces tables. La configuration, les utilisateurs, les sauvegardes et le journal d'audit sont exclus de la suppression.
5. Recharger l'application. Tester sur une copie de la base avant toute restauration ou purge réelle.

## Clôture d’exercice

Depuis **Paramètres → Entreprise & clôture**, saisir les dates. Les périodes comptables existantes doivent couvrir intégralement cette plage et être terminées. Vérifier les débits, crédits et le résultat dans la devise comptable, saisir le mot de passe et `CLOTURER`. L'opération verrouille les périodes correspondantes et archive leurs totaux. Elle ne génère pas d'écritures d'à-nouveaux.

## Données d’exploitation

- **Sauvegarder** crée un fichier JSON signé couvrant les opérations de tous les établissements et les soldes/points clients. Télécharger une copie hors du serveur. Cette fonctionnalité est un instantané logique des opérations, jusqu'à 4 Mio de données encodées avant l'enveloppe ou 20 000 lignes par table. Conserver en complément une sauvegarde native MySQL complète pour la reprise après sinistre, notamment pour les comptes, les référentiels et la configuration.
- **Restaurer** valide la signature et les colonnes du fichier. L'application remplace les opérations et restaure les soldes clients sur les référentiels existants. Les clés étrangères restent actives, et l'opération SQL est annulée si la réinsertion échoue. Le fichier doit provenir d'une installation avec la même clé et des référentiels compatibles.
- **Vider** supprime les opérations de tous les établissements et remet les soldes et points clients à zéro. Les comptes, produits, sites, comptes comptables, référentiels, séquences de facturation, paramètres et journaux restent disponibles. La purge et la restauration nécessitent le mot de passe, une phrase de confirmation et la clôture des caisses ouvertes. Une sauvegarde préalable est enregistrée dans la même opération.
- Effectuer ces opérations pendant un arrêt du service. Mettre en pause les écritures directes dans la base, vérifier et synchroniser les caisses hors ligne, puis fermer les terminaux. Réouvrir l'application après la maintenance.

Le panneau de connexion affiche la base active et la version. Le DSN et les identifiants restent configurés côté serveur dans `config.php`.
