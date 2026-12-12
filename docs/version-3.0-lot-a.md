# ResBev Pro ERP V3.0 — Phase 3, lot A : socle

## Ce qui change

- **Entreprises isolées.** Nouvelle table `companies`. Chaque établissement, compte, rôle et article du catalogue appartient à une entreprise. Un administrateur ne voit que les établissements, comptes, rôles et articles de son entreprise. Le catalogue est partagé par les établissements d'une même entreprise. Les tarifs, le stock, les ventes et la comptabilité restent propres à chaque établissement.
- **Rôle par établissement.** Un compte garde un rôle principal, et l'administrateur peut lui donner un autre rôle sur un établissement donné, par exemple caissier au site principal et gérant à Gombe. Les permissions suivent l'établissement actif, côté API comme dans les menus. Le rôle administrateur ne s'attribue jamais par établissement.
- **Rôles et permissions par entreprise.** `role_directory` et `role_permissions` sont propres à chaque entreprise. Une entreprise ne peut ni lire ni modifier les droits d'une autre.
- **Code PIN et verrouillage du poste.** Chaque compte peut définir un code PIN de 4 à 6 chiffres dans Mon compte → Ma sécurité, avec son mot de passe actuel. Les suites évidentes (1234, 0000…) sont refusées. Le bouton cadenas de la barre du haut verrouille le poste. Le verrou est tenu par le serveur : recharger la page ne le contourne pas. Un verrouillage automatique après inactivité se règle par établissement (Paramètres → Général). Au bout de 5 PIN faux, toutes les sessions du compte sont fermées et l'événement est inscrit au journal d'audit.
- **Double authentification obligatoire.** La fiche entreprise peut imposer la double authentification aux administrateurs. Un administrateur sans TOTP n'accède alors qu'à Mon compte, et il ne peut plus la désactiver tant que la règle est active. Pour éviter de se bloquer, l'administrateur doit avoir activé sa propre double authentification avant d'imposer la règle.
- **Fiche entreprise.** Admin → Entreprise : raison sociale, RCCM, identification nationale, NIF, adresse, téléphone et e-mail, pour les documents légaux. Les enregistrements concurrents sont détectés par numéro de révision.
- **Journal d'audit.** Les filtres (action, utilisateur, période, recherche texte) et la pagination sont faits côté serveur. Le journal n'est plus limité aux 250 derniers événements.
- **Modèle de données.** `docs/modele-donnees.md` contient le MCD, le MLD et le dictionnaire. Il est généré par `php bin/datadict.php > docs/modele-donnees.md`.

Devises et taux : l'existant de la 1.7 couvre déjà le lot A (taux CDF par établissement et par jour, historique, conversion à la vente). Il n'est pas modifié.

## Mettre à jour une installation 1.7

1. Sauvegarder la base et `config.php`. Faire la mise à jour hors service.
2. Appliquer `database/migrations/3.0-socle.sql`. Toutes les données existantes sont rattachées à l'entreprise n° 1, « Entreprise principale ».
3. Déployer `api`, `bin` et `public`. Conserver `config.php`. La double authentification et le code PIN n'ont pas besoin de nouvelle clé. `mfa_key` reste nécessaire pour la double authentification.
4. Ouvrir Admin → Entreprise pour renseigner la fiche légale.

Pour une base neuve, `database/schema.sql` inclut déjà cette migration.

## Créer une deuxième entreprise

Sur le serveur, en ligne de commande :

```
RESBEV_ADMIN_PASSWORD='…12 caractères minimum…' php bin/company.php "Nom de l'entreprise" admin@exemple.cd "Nom du premier site"
```

La commande copie les rôles intégrés et leurs permissions depuis l'entreprise n° 1, puis crée l'administrateur, l'établissement et son dépôt principal.

## Tests

- `tests/socle.py` (nouveau), à lancer sur une base de démonstration fraîche avec `mfa_key` configurée. Il couvre l'isolation entre entreprises (scénario 15), le rôle par établissement, le PIN, le verrouillage et le blocage après 5 erreurs, la fiche entreprise, la MFA obligatoire et l'audit filtré.
- Les recettes existantes s'enchaînent sur une même base, dans cet ordre : `recette`, `avance`, `exploitation`, `parametres`, `salle`, `historique`, `suite`, `user_profile`, `pos_checkout`. `articles.py` et `import_boissons.py` se lancent sur une base de démonstration fraîche.

## Limites connues

- La sauvegarde, la restauration et la purge du SuperAdmin portent sur toute l'installation, toutes entreprises comprises. Ces actions sont réservées à l'exploitant du serveur.
- Les adresses e-mail de connexion sont uniques sur toute l'installation.
- Une entreprise se crée en ligne de commande. Il n'y a pas encore d'écran d'exploitant.
