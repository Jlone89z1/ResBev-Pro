# Déploiement du thème ResBev Pro

Depuis la version 1.7 Maintenance-Pagination ou Interface-Vert, copier les dossiers `api` et `public` de cette livraison sur le serveur, puis recharger la page. Garder le fichier privé `config.php`. La version utilise les tables existantes et ne nécessite aucune migration SQL supplémentaire à partir de ces versions.

Dans **Paramètres → Général → Identité visuelle**, saisir les coordonnées et liens du pied de page. Ces réglages reprennent le stockage local par établissement des réglages de marque. Le numéro du ticket sert de valeur par défaut lorsque disponible. La barre supérieure affiche la période comptable active pour les comptes autorisés, sinon l’année civile.

Les modules **Tables**, **Dépenses**, **Employés**, **Revenus et dépenses** et **Notifications** atteignent des sections existantes. Le projet ne comporte pas de module de paie. La configuration Tailwind a été créée à partir de la spécification reçue. Bootstrap reste chargé pour la compatibilité des contrôles existants et Tailwind est configuré sans réinitialisation globale.

## Fichiers modifiés

| Fichiers | Contenu |
|---|---|
| `frontend/src/components/ResBevLayout.jsx`, `frontend/src/main.jsx` | Layout commun, navigation, barre supérieure, pied de page, connexion et menu public |
| `frontend/src/resbev-theme.css` | Thème unique, états de composants, styles d’impression et police locale |
| `frontend/src/style.css`, `frontend/src/theme.css` | Remplacés par `resbev-theme.css` |
| `frontend/src/ui.jsx`, `frontend/src/dashboard.jsx` | Cartes, actions, tableaux, états et indicateurs |
| `frontend/src/settings.jsx`, `frontend/src/office.jsx`, `frontend/src/records.jsx`, `frontend/src/reports-page.jsx` | Liens directs vers les sections existantes et réglages de présentation |
| `frontend/src/pos.jsx`, `frontend/src/cash.jsx` | Lien vers la caisse avec présélection de la commande ouverte |
| `frontend/src/articles.jsx` | Couleurs d’impression des codes-barres appliquées par classes CSS |
| `frontend/tailwind.config.js`, `frontend/postcss.config.js`, `frontend/package.json`, `frontend/package-lock.json` | Chaîne Tailwind et Plus Jakarta Sans |
| `api/router.php`, `api/reports.php` | Données de présentation en lecture seule. Indicateurs, période et coordonnées des sites autorisés |
| `public/index.html`, `public/sw.js`, `public/.vite/manifest.json`, `public/assets/` | Build prêt à servir |
| `licenses/Plus-Jakarta-Sans.txt` | Licence de la police |

## Matrice des écrans

| Périmètre | Routes contrôlées |
|---|---|
| Accueil et caisse | Tableau de bord, POS et commandes, comptabilité de caisse |
| Restaurant | Cuisine, bar, tables via POS, personnel de salle |
| Catalogue et stock | Produits, stocks, suivi des produits, transfert dépôt → bar, matériel, inventaire, réapprovisionnement, lots, péremptions, sites et dépôts |
| Finance et opérations | Achats et fournisseurs, facturation, clients, rapports, comptabilité générale, dépenses et employés via Bureau, exports et impressions |
| Administration | Paramètres et notifications, administration, utilisateurs, permissions, audit, profil |
| Parcours publics | Connexion et menu digital |

Les agrégats affichent les ventes CDF facturées et les dépenses comptables en USD séparément. Le classement par catégorie compte des formats vendus. Les notices reprennent les communications internes ouvertes. Aucun montant n’est converti pour établir un total commun. Les permissions d’accès et les traitements de vente, stock, facturation et clôture restent gérés par l’API existante.
