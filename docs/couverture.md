# Périmètre de la livraison

La version pilote opérationnelle met en place le circuit ventes–stock–caisse. Les validations sont destinées à une base de démonstration avant ouverture aux données de production.

| Domaine | Fonctionnel dans cette version | À compléter |
|---|---|---|
| Accès | Sessions serveur, hachage, blocage après cinq échecs par adresse et compte, contrôle CSRF, permissions par rôle, affectation par site, désactivation, réinitialisation, rôles personnalisés, TOTP et codes de secours, gestion et révocation des sessions, audit d’administration | JWT/refresh pour clients tiers, PIN de caisse, audit de sécurité externe |
| Catalogue | Catalogue commun, tarifs CDF et formats par site, conversion de quantités, TVA, fiches techniques, promotions datées et archivage | Photos, prix récurrents, imports XLSX, allergènes, menus horaires, modificateurs |
| Stocks | Dépôts par site, coût moyen pondéré, réceptions et transferts par lot, FEFO, pertes motivées, comptage et validation, campagnes par dépôt ou article avec lecture de codes, suivi des écarts, export CSV, alertes | Transferts entre sites, FIFO de valorisation, registre chiffré des consignes |
| Achats | Fournisseurs, bons multi-lignes, approbation, réceptions partielles et complètes | Contrôle qualité, factures et avoirs rapprochés, dettes, conditions et comparaison fournisseur |
| Restaurant | POS par table, livraison, emporter ou comptoir, notes, réservations avec chevauchement contrôlé, états des tables, tickets bar/cuisine et suivi livraison | Plan de salle graphique, fusion ou transfert de commandes, options payantes, annulation après préparation avec circuit de correction, notifications de service |
| Caisse | Ouverture et clôture par devise, paiements CDF avec plusieurs modes, taux historisé par commande et paiement, recouvrement, séquence par établissement, facture imprimable/PDF via navigateur | Monnaie rendue, remises, remboursements, proforma, impression ESC/POS directe, facturation fiscale, connecteurs bancaires/Mobile Money |
| Matériel et dépôt → bar | Registre par emplacement, retours de bouteilles vides, casse/perte, transferts d’articles et bons de transfert de boissons | Suivi par numéro de série, calcul financier des consignes |
| Clients | Fiche, plafond, solde, recouvrement et points calculés sur l’encaissé | Niveaux, coupons, récompenses, portail client, campagnes et historiques dédiés |
| Bureau | Dépenses, personnel et planning sans chevauchement, registre des opérations | Pièces jointes, pointage automatique, congés, paie, banque et budget, workflows complets dédiés aux opérations |
| Pilotage | Ventes par jour, marges par format, dépenses, pertes, ventes par utilisateur, annulations répétées, prévisions pondérées et couverture par dépôt, classification ABC des ventes, création de brouillons de bons depuis une suggestion et export CSV | Rapport consolidé multi-sites, Excel/PDF natif, classification XYZ, modèle saisonnier et indicateur probabiliste, assistant connecté à une IA |
| Comptabilité générale | Plan comptable, périodes et clôture, partie double, journal, grand livre, balance, résultat, résumé du bilan, contrepassations et écritures sources, suivi fournisseurs | États légaux, rapprochement bancaire automatisé, immobilisations et amortissements, clôture annuelle automatisée |
| Multi-sites et hors ligne | Droits et données d’exploitation par site, POS sur LAN, file locale avec renvoi idempotent, app shell PWA | Démarrage d’une session POS entièrement hors ligne, consolidation automatique Windows Server → VPS, règles de résolution des conflits |
| Communication et services | URL et QR de menu par site, alertes dans le tableau de bord, registre d’événements, maintenance et livraison | Menu interactif de commande, automatisation SMS, e-mail ou WhatsApp, messagerie temps réel, suivi GPS |
| Exploitation | Installation, sauvegarde/restauration documentées, interface claire/sombre, exemple Nginx, exemple de migration du pilote | Déploiement effectif, validation IIS/WampServer/VPS/thermique, multilingue, formation vidéo, tests de charge, audit d’accessibilité |

Les opérations complémentaires comme maintenance, pointage manuel, facture fournisseur et événement disposent de fiches de suivi avec échéance et statut. Ces fiches ne déclenchent aucune écriture de stock, de paie ou de dette. Les transactions financières du module Caisse sont distinctes.

## Structure

- `api/router.php` contrôle sessions, site actif, permissions et clés d’idempotence.
- `api/sales.php` gère le POS, les tickets, l’encaissement et le crédit.
- `api/stock.php` traite les lots, coûts, mouvements, réceptions et inventaires.
- `api/reports.php` sert les écrans d’exploitation, les rapports et les prévisions.
- `api/master.php` gère les référentiels, les réservations et l’administration.
- `database/schema.sql` installe le schéma InnoDB transactionnel. `bin/` contient les commandes d’administration et de démonstration.
- `frontend/src/` contient les écrans et styles React. `public/` est la racine HTTP.

Une commande débite le stock à l’envoi en préparation. Les annulations autorisées avant préparation réintègrent les lots d’origine par mouvement compensatoire. Les rapports comptent les ventes à l’émission de la facture. Les prévisions utilisent les ingrédients réellement débités pour les commandes non annulées et pondèrent les 28 jours calendaires passés, hors jour courant. Les jours sans mouvement comptent comme zéro, ce qui peut sous-estimer la demande en cas de rupture ou de fermeture.

## Recette

| Contrôle | Critère |
|---|---|
| Achat | Approbation avant réception, contrôle du solde, lot reçu, statut partiel puis reçu. |
| Stock | Les 50 cl d’une bouteille sont prélevés dans le lot admissible le plus proche de sa date limite. Un inventaire concurrent devient obsolète. |
| POS | La même demande rejouée produit une seule commande. La même clé avec un autre corps est refusée. |
| Bar et cuisine | La transition suit Reçu, En préparation, Prêt, Servi. Un passage direct à Prêt est refusé. |
| Caisse | Ticket de 30 800 CDF réglé en 16 800 CDF d’espèces et 14 000 CDF de crédit. Le taux comptable du ticket reste celui enregistré à la commande. |
| Autorisations | Un serveur accède au POS de son site. Accès caisse, annulation et autre site refusés. |
| Continuité | POS ouvert, couper la liaison au serveur, saisir puis envoyer une commande, rétablir la liaison et vérifier la création unique. |
| Infrastructure | Tester depuis Windows Server et depuis le VPS, imprimer une facture, restaurer une sauvegarde de test et valider les permissions. |

La recette automatisée couvre l’API via HTTP et une base MariaDB 11.8 avec PHP 8.4. La compilation Vite et le scénario React de file hors ligne ont été exécutés, ce dernier sur un DOM simulé connecté à l’API réelle. La recette d’acceptation sur le matériel, les navigateurs et l’infrastructure cibles reste à effectuer.
