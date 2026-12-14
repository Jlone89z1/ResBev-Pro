# ResBev Pro ERP V3.0 — Phase 3, lot E : caisse et POS

## Ce qui change

- **Journée commerciale (scénario 18).** Chaque vente et chaque session de caisse portent une journée commerciale. Une vente faite avant l'heure de bascule (6 h par défaut, fuseau Africa/Kinshasa) est rattachée à la veille. L'heure se règle par établissement dans Paramètres → Général, de 0 à 12 h. Les rapports X et Z regroupent par journée commerciale.
- **Paiement mixte CDF et USD sur une vente en francs (scénario 7).** Une vente en CDF peut être réglée en partie en dollars espèces. Les dollars sont convertis au taux figé au moment de la vente, pas au taux du jour. Si les espèces dépassent le total, la monnaie à rendre est calculée en CDF, affichée à l'écran et enregistrée comme une ligne de paiement « Monnaie rendue ». Le solde de la caisse reste ainsi exact par devise.
- **Clôture par coupure et par mode (scénario 10).** La clôture se fait en comptant les billets de chaque devise (CDF, USD, EUR). Le montant déclaré pour les autres moyens (Mobile Money, carte, etc.) se saisit par mode. L'écran affiche l'attendu, le compté et l'écart pour chaque mode et chaque devise. S'il y a un écart, une justification d'au moins 5 caractères est obligatoire et le bouton de clôture reste désactivé sans elle. Après la clôture, la session est verrouillée.
- **Rapports X et Z.** Le rapport X montre la session ouverte, à tout moment, sans la clôturer. La clôture produit un rapport Z numéroté sans trou par établissement. Le contenu du Z est figé en base au moment de la clôture : sa réimpression affiche « duplicata » et ne recalcule rien. Le rapport Z d'une autre personne demande la permission « rapports ».
- **Remboursement (scénario 6).** Une vente payée peut être remboursée en entier depuis la liste des tickets, avec un motif d'au moins 5 caractères. Si l'utilisateur n'a pas la permission d'annulation, un responsable approuve sur place avec son e-mail et son code PIN. Un refus est audité. Le remboursement crée un avoir numéroté, des paiements inverses dans la session ouverte, rétablit le stock si demandé, contrepasse les écritures de vente et de coût, et ajuste le crédit et les points du client. La vente passe au statut « Remboursé ». L'approbateur et le motif sont audités.
- **Annulation compensatoire.** L'annulation d'une commande non payée (1.7) rétablit le stock par un mouvement inverse au registre, qui reste non modifiable depuis le lot C.
- **Dernière unité sur deux caisses (scénario 16).** Quand le stock négatif est interdit, deux caisses qui vendent la dernière unité en même temps ne peuvent pas la vendre deux fois. La seconde vente est refusée avec un message clair. C'était déjà assuré par le verrou de ligne de la 1.7 ; la recette le vérifie désormais.

## API

- `POST cash` : `close` accepte `counts` (`{"CDF": {"5000": 2, ...}, "USD": {...}}`), `declared` (`{"mobile_money|CDF": 12000, ...}`) et `note`. Il répond 422 si un écart n'est pas justifié. La réponse ajoute `z_number`. L'ancien format (montants par devise) reste accepté.
- `GET cash/report` : rapport X de la session ouverte de l'utilisateur. `GET cash/report?id=` : rapport Z d'une session clôturée (`reprint: true`).
- `POST orders/refund` : `id`, `reason`, `restock` (`0` ou `1`), et `approver_email` + `approver_pin` si l'utilisateur n'a pas la permission d'annulation. Réponse : numéro d'avoir.
- `POST payments` et `POST orders` (checkout) : une ligne en `USD` est acceptée sur une vente en CDF ; la réponse ajoute `change_cdf`.
- `POST settings` : `day_cutoff_hour` (0 à 12, facultatif).

## Base de données

Migration `database/migrations/3.0-caisse.sql` : `sites.day_cutoff_hour` ; `orders.business_day` (rempli pour l'historique), statut `refunded` et colonnes de remboursement ; `payments.kind` (`payment`, `change`, `refund`) ; `cash_sessions.business_day`, `closing_note`, `z_number`, `z_report` ; nouvelles tables `credit_notes`, `cash_counts`, `cash_method_totals`, `report_sequences`.

## Mettre à jour une installation (lots A à D appliqués)

1. Sauvegarder la base.
2. Appliquer `database/migrations/3.0-caisse.sql`.
3. Déployer `api`, `bin` et `public`.

Testé sur une base 1.7 sur laquelle on a appliqué les migrations des lots A à E à la suite. Une vente de 2 h 30 a bien été rattachée à la veille.

## Tests

- `tests/caisse.py` (nouveau, base de démonstration fraîche) : scénarios 2, 18, 7, 6, 16 et 10, et l'idempotence (même clé, une seule vente).
- `tests/maintenance.py` : la clôture passe désormais une justification, puisque la caisse de test présente un écart.
- Toutes les autres recettes sont vertes, y compris la chaîne de la 1.7.

## Limites connues

- Le remboursement est total. Le remboursement partiel d'une ligne n'est pas proposé.
- Les ventes remboursées sont retirées des rapports de ventes. Les rapports par période de l'écran Rapports restent par date calendaire ; seuls X et Z regroupent par journée commerciale.
- Le POS tactile est celui de la 1.7, enrichi du paiement mixte et de la monnaie à rendre. Il n'a pas été redessiné.
- Mobile Money reste un encaissement saisi à la main (référence), sans intégration d'opérateur.
