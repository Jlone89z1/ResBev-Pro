# ResBev Pro 1.1

## Comptes et authentification

Le compte administrateur initial se crée via `bin/setup.php`. Dans **Administration**, créez et modifiez les comptes, affectez-les aux établissements et attribuez un rôle. Les rôles personnalisés commencent sans permissions. Le niveau d’accès est appliqué par le serveur. Retirez les affectations ou désactivez les comptes pour couper les accès. Les modifications de rôle, réinitialisations et désactivations révoquent les sessions concernées.

Dans **Mon compte**, modifiez votre nom et votre mot de passe, consultez les sessions et révoquez les autres connexions. Le jeton de formulaire est lié à la session. L’API utilise une session serveur avec cookies HttpOnly et SameSite strict, une expiration de 30 minutes d'inactivité et un maximum de 12 heures. Le polling de fond des écrans de préparation ne prolonge pas la session.

### Paramétrer le 2FA

Le serveur PHP doit charger l’extension OpenSSL. Créez une clé unique avec `php -r "echo bin2hex(random_bytes(32)), PHP_EOL;"`. Placez le résultat dans l’environnement du service PHP sous `RESBEV_MFA_KEY`, ou dans le champ privé `mfa_key` de `config.php`. Sous Apache/PHP-FPM/IIS, vérifiez que la variable est transmise au processus qui répond aux requêtes. Protégez cette clé et sa sauvegarde. Elle est nécessaire au déchiffrement des secrets TOTP après une restauration.

Activez TOTP dans **Mon compte** et confirmez dans l’application d’authentification. Conservez les huit codes de secours hors de l’application. Ils sont affichés à l’activation et sont à usage unique. La connexion accepte un code TOTP à six chiffres ou un code de secours. Pour récupérer un compte d’équipe, un administrateur vérifie l’identité de l’utilisateur avant de réinitialiser son deuxième facteur dans **Administration**. L’administrateur initial doit conserver ses propres codes de secours et l’accès à la sauvegarde de sa configuration.

## Inventaire par campagne

1. Ouvrez une campagne dans **Campagnes d’inventaire**. Pour un inventaire global du dépôt, laissez l’article vide. Le dépôt doit déjà suivre du stock. Pour un comptage tournant, sélectionnez un article.
2. Recherchez un article au scanner clavier ou par code SKU et saisissez la quantité dans l’unité de stock. Les quantités théoriques sont masquées dans la vue de comptage.
3. Soumettez l’ensemble des lignes. Le validateur consulte le théorique, le compté et l’écart. Il peut exporter le CSV à ce stade.
4. Validez pour enregistrer tous les écarts dans une seule transaction. Si un mouvement survient entre le relevé initial et la validation, rouvrez la campagne. Seules les lignes dont le stock a changé sont remises à compter. Réservez un créneau avec peu de mouvements pour faciliter le comptage.

Le stock est ajusté au coût moyen courant. Les écarts valorisés génèrent une écriture de perte ou de gain. Les écarts sans coût affectent les quantités uniquement.

## Comptabilité générale

Ouvrez d’abord une période contenant la date courante. Dès qu’une première période existe pour le site, les écritures automatiques exigent elles aussi une période ouverte correspondant à la date de l’opération. Le système bloquera une opération qui doit générer une écriture hors période. Les périodes ne peuvent pas se chevaucher et deviennent non modifiables à la clôture. Les corrections passent par une contrepassation en période ouverte.

Le plan fourni est un **plan de départ configurable**. La devise du grand livre est l’USD. Les règlements CDF et EUR utilisent le taux enregistré au paiement. Les opérations alimentant la comptabilité sont les ventes facturées et leur coût, les crédits et recouvrements clients, les réceptions d’achat, les ajustements de stocks valorisés et les règlements fournisseurs associés aux réceptions. Une dépense du bureau se comptabilise explicitement dans le module comptable. Les écritures automatiques et les écritures manuelles partagent la même balance et restent distinctes par origine.

Pour migrer les comptes, saisissez les à-nouveaux à la date de reprise à partir d’une balance approuvée. La migration conserve l’historique d’exploitation 1.0 et démarre les écritures automatiques à partir de l’installation 1.1. Elle ne reconstitue pas la comptabilité historique. Les statistiques POS, le résultat des écritures et les mouvements d’espèces du tiroir restent des vues différentes. Les règlements enregistrés depuis la comptabilité n’ajustent pas le tiroir POS. Réconciliez les sorties et les soldes de caisse selon votre procédure interne.

Les comptes automatiques restent actifs afin de conserver le routage des flux. Adaptez les libellés, ajoutez vos comptes auxiliaires et vérifiez avec le comptable la correspondance entre le plan, vos journaux et vos obligations avant l’ouverture de l’exercice. Les colonnes Débit et Crédit n’acceptent qu’un seul sens par compte dans une même écriture. Le journal, le grand livre, la balance et le résumé du bilan sont des états internes exportables. Cette livraison ne comprend pas le rapprochement bancaire automatique, le fichier officiel des écritures ni les états fiscaux réglementaires, la gestion des immobilisations, ou le report automatique du résultat annuel.

## Validation

Exécutez `tests/recette.py` puis `tests/avance.py` sur une base de démonstration fraîche, avec la clé MFA active côté API. Les scénarios créent des commandes, des comptes, des exercices de test et des écritures. Vérifiez ensuite votre navigateur, la restauration et le circuit de validation sur votre propre infrastructure.
