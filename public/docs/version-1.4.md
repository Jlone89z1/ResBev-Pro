# Personnel de salle

Le module **Personnel de salle** gère les serveurs et serveuses de l’établissement sélectionné. Il s’ouvre avec un compte administrateur, gérant ou doté de la permission `waitstaff`.

1. Créez une fiche comprenant le code de service, le nom affiché et éventuellement un téléphone.
2. Pour une affectation automatique des commandes, rattachez un compte actif déjà affecté à l’établissement. Créez ce compte dans **Administration** si nécessaire et donnez-lui un rôle qui permet le point de vente, par exemple Serveur. Un compte correspond à une fiche de salle par établissement.
3. Connecté au point de vente avec ce compte, l’opérateur est associé automatiquement aux commandes qu’il saisit. Un gérant peut aussi sélectionner une fiche active lors de la création, même pour un membre sans compte.
4. En cas de relève, ouvrez **Point de vente → Commandes récentes → Affecter** sur la commande ouverte et saisissez le motif. L’opération est journalisée. Les commandes payées ou annulées verrouillent l’affectation.
5. Dans **Personnel de salle**, filtrez par date de création de la commande. Le tableau indique le volume attribué, les commandes ouvertes, payées et annulées, ainsi que le total payé en CDF.

L’affectation distingue la personne qui assure le service de l’utilisateur qui a saisi la commande. Le nom enregistré sur la commande apparaît sur le ticket client. Renommer ou désactiver une fiche conserve le nom déjà enregistré sur les tickets. Les commandes antérieures à la migration restent sans attribution.

Pour migrer depuis la 1.3, appliquez `database/migrations/1.4.sql` hors activité après sauvegarde. Pour une installation neuve, importez le schéma général. Lancez `tests/salle.py` après les recettes précédentes sur une base de démonstration.
