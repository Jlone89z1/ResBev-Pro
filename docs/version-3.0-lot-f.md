# ResBev Pro ERP V3.0 — Phase 3, lot F : documents et pilotage

## Ce qui change

- **Ticket 58 ou 80 mm.** Le ticket suit la largeur choisie dans le profil d'impression de l'établissement (Paramètres). Il affiche désormais le numéro de document (`FA-1-000042`), le NIF de l'entreprise, la TVA incluse, la monnaie rendue, les remboursements, le tampon « Remboursé » avec le numéro d'avoir, et un QR de vérification.
- **Facture A4 vérifiable.** Depuis un ticket, « Facture A4 » ouvre la facture complète : raison sociale, RCCM, identification nationale, NIF et adresse de l'entreprise (fiche entreprise du lot A), client facturé, lignes avec prix hors taxes et TVA, ventilation hors taxes / TVA / TTC par taux, paiements, taux de change de la vente et QR de vérification. « Imprimer / PDF » produit une page A4 par l'impression du navigateur.
- **Client facturé.** Le caissier peut renseigner une seule fois le client (nom, NIF, adresse) d'une facture. Ensuite, la facture est figée.
- **Vérification par QR.** Le QR imprimé ouvre une page publique (`?verify=CODE`) qui confirme que la facture est authentique, avec l'émetteur, l'établissement, le numéro, la date et le montant. Si la vente a été remboursée, la page l'indique avec le numéro de l'avoir. La page ne montre jamais le client ni le détail des articles. Le code fait 20 caractères aléatoires (80 bits) : il ne se devine pas.
- **Numérotation contrôlée.** Les factures et les avoirs sont numérotés sans trou par établissement (compteurs verrouillés en transaction depuis la 1.7 et le lot E). Ils ne peuvent plus être modifiés ni supprimés, même directement en base : des déclencheurs MySQL le refusent. Seule la purge de maintenance du SuperAdmin peut encore les supprimer, comme le registre des mouvements. Le contrôle de numérotation (`GET documents/numbering`) vérifie les factures, les avoirs et les rapports Z : nombre, premier et dernier numéro, trous, et cohérence du compteur.
- **Tableau de bord 1.0.** Un bloc « Pilotage » s'ajoute au tableau de bord : ventes de la journée commerciale, remboursements, caisses ouvertes, inventaires à approuver, transferts en transit et état de la numérotation. Il liste aussi les écarts de caisse des 7 derniers jours avec leur justification, et le détail d'une série si un trou est détecté. Chaque indicateur n'apparaît qu'aux rôles qui ont la permission correspondante.
- **Ventes remboursées.** Les chiffres de ventes du tableau de bord (jour, semaine, mois, catégories) excluent désormais les ventes remboursées, comme les rapports de ventes depuis le lot E.

## API

- `GET invoice?id=` : ajoute `display_number`, `verification_code`, `order_status`, `company`, `breakdown` (par taux : `net`, `tax`, `gross`) et `credit_note`.
- `POST invoices/billing` : `order_id`, `name`, `nif` et `address` facultatifs. Répond 409 si le client est déjà renseigné.
- `GET public/verify?code=` : sans session. 404 si le code est inconnu ou mal formé.
- `GET documents/numbering` : permission « rapports ».
- `GET dashboard` : ajoute `pilotage`.

## Base de données

Migration `database/migrations/3.0-documents.sql` : `invoices.verification_code` (unique, rempli pour l'historique), `bill_to_name`, `bill_to_nif`, `bill_to_address`, `billed_by`, `billed_at` ; déclencheurs `invoices_controlled`, `invoices_no_delete`, `credit_notes_controlled`, `credit_notes_no_delete`.

## Mettre à jour une installation (lots A à E appliqués)

1. Sauvegarder la base.
2. Appliquer `database/migrations/3.0-documents.sql`. L'utilisateur MySQL qui applique la migration doit pouvoir créer des déclencheurs.
3. Déployer `api`, `bin` et `public`.

Testé sur une base 1.7 avec des factures, après les migrations des lots A à F : chaque facture existante reçoit un code, et la modification d'un numéro est refusée.

## Tests

- `tests/documents.py` (nouveau) : facture A4, vérification publique, client figé, facture remboursée, refus en base, détection d'un trou, pilotage.
- `tests/recette-1.0.sh` (nouveau) : lance toute la recette de la Release 1.0 sur des bases fraîches et peut écrire le tableau de résultats. Il supprime et recrée la base de test : à n'utiliser que sur un poste de test.
- `tests/maintenance.py` : la purge et la restauration fonctionnent avec les nouveaux déclencheurs.

## Limites connues

- Le PDF est produit par l'impression du navigateur, sans génération côté serveur.
- La facture A4 reprend le numéro du ticket : il n'y a pas de série de factures distincte des tickets.
- La vérification publique n'a pas de limitation de débit dédiée ; la longueur du code rend la recherche au hasard impraticable.
- Les mentions légales (RCCM, identification nationale, NIF) viennent de la fiche entreprise : elles n'apparaissent que si elles y sont renseignées.
