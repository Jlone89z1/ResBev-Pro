# ResBev Pro ERP V3.0 : double authentification par utilisateur et panneaux pliables

## Ce qui change

- **Exiger la double authentification d'un utilisateur.** Dans Utilisateurs → Équipe et accès, chaque compte a un bouton « Exiger la 2FA » / « Ne plus exiger la 2FA ». Le choix est aussi proposé à la création du compte. La colonne 2FA indique « Active », « Active (exigée) », « Exigée, à activer » ou « Non ».
- **Effet pour l'utilisateur.** L'obligation s'applique à sa prochaine connexion, pour ne pas couper une vente en cours. Il arrive sur Mon compte → Ma sécurité, scanne le QR avec une application d'authentification, confirme avec un code et note ses codes de secours. Les autres pages s'ouvrent ensuite. Il ne peut pas désactiver la double authentification tant qu'elle est exigée. Pour une application immédiate, utiliser aussi « Révoquer toutes les sessions ».
- **Téléphone perdu.** L'utilisateur se connecte avec un code de secours, ou l'administrateur utilise « Réinitialiser la double authentification » ; une nouvelle activation est alors demandée.
- **Sans obligation**, chacun peut toujours activer la double authentification depuis Mon compte. Pour les administrateurs, la règle reste dans la fiche entreprise.
- **Panneaux pliables.** « Équipe et accès », ses cinq sections, « Permissions par rôle » et les panneaux de « Mes accès » se plient et se déplient. L'état est mémorisé sur l'appareil.
- **Commandes hors ligne.** Elles attendent la fin de l'activation au lieu d'être marquées en erreur.

## Mettre à jour une installation (lots A à F appliqués)

1. Sauvegarder la base.
2. Vérifier que `mfa_key` (ou `RESBEV_MFA_KEY`) est configurée. Sans elle, le serveur refuse d'exiger la double authentification.
3. Appliquer `database/migrations/3.0-double-authentification.sql` (colonne `users.mfa_required`, 0 par défaut). Refaire une sauvegarde ensuite : la restauration refuse une sauvegarde d'un schéma différent.
4. Déployer `api` et `public`.

## Tests

`tests/double_authentification.py`, sur une base de démonstration fraîche avec `mfa_key` configurée. Il est inclus dans `tests/recette-1.0.sh`.
