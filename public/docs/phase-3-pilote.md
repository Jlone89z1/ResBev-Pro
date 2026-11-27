# ResBev Pro — Phase 3

## Installation du pilote

Sur une installation 1.6, déployer les dossiers api et public de cette archive et conserver config.php et la base existante. Aucun changement de schéma pour cette phase. Recharger l’interface après la mise à jour. Configurer les articles, emplacements de service, fonds de caisse, taux du jour et profil d’impression du site avant un essai réel.

## Tranches à vérifier dans l’interface

| Écran | Modification | Vérification |
|---|---|---|
| Point de vente | Barre locale, nouvelle vente F2, catégories, panier à droite sur tablette, accès au panier sur téléphone | Ouvrir le POS, sélectionner Sur place ou À emporter et ajouter un repas et deux boissons. Vérifier le total et la disponibilité des formats. |
| Espèces CDF | Fenêtre de saisie tactile et clavier, montant exact, monnaie calculée | Pour un panier de 37 500 CDF, saisir 40 000 et vérifier 2 500 CDF de monnaie. Valider et ouvrir le ticket. |
| Espèces USD | Conversion au taux du jour et validation au même taux | Configurer 2 850 CDF pour 1 USD. Vérifier 13,16 USD dus, saisir 20 USD et contrôler 6,84 USD de monnaie. Modifier le taux et réimprimer le ticket historique. |
| Mobile Money CDF | Choix de l’opérateur, référence et confirmation manuelle | Essayer de valider sans confirmation, puis confirmer la réception et vérifier la référence sur le ticket. |
| Clôture | Encaissements regroupés par service, devise et moyen | Comparer le regroupement aux tickets et le comptage des espèces aux soldes attendus. |

Les montants de la maquette sont des valeurs de démonstration. Le logiciel utilise les prix du catalogue et les taux configurés. La caisse sélectionne la devise du rendu identique à celle reçue. Le signal Internet du navigateur est indicatif. Le test de disponibilité de l’API locale est indépendant. Une perte de la réponse de validation conserve la tentative dans l’onglet courant, y compris après rechargement.

## Contrat PHP/MySQL

L’interface et l’API sont servies par le même serveur local. Les appels requièrent la session, le site autorisé et, pour les écritures, le jeton CSRF et une clé UUID transmise par l’en-tête Idempotency-Key.

- GET pos récupère formats, tarifs, stock, site, opérateur, caisse ouverte et taux CDF du jour.
- GET pos/health teste la disponibilité de l’API locale.
- POST checkout accepte le canal, l’emplacement, les lignes avec identifiant de format, quantité et prix attendu, le total CDF attendu, le mode et la devise. Pour les espèces, fournir received_cdf ou received_usd. En USD, fournir expected_rate. Pour Mobile Money, fournir reference et payment_confirmed.
- GET checkout/status?key=UUID renvoie result, nul lorsqu’aucun résultat n’a encore été enregistré pour cette référence et ce contexte utilisateur/site. Après vérification, une relance reprend le corps et la clé d’origine.
- GET invoice?id=ID retourne les lignes et le paiement historiques, avec le taux enregistré sur la commande.

Le serveur recalcule les prix et le stock. Une modification du prix ou du taux USD attendu entraîne un refus. La transaction MySQL existante conserve la vente, les mouvements de stock, le règlement, la facture, les écritures et le résultat idempotent ensemble. Une clé répétée avec le même corps renvoie la réponse stockée. Un corps différent avec la même clé déclenche un conflit.

## Aperçu Lovable

Un aperçu Lovable peut simuler le catalogue, le panier, le pavé, les trois paiements, la mise en page du ticket et les états de coupure avec des données fictives. Pour reproduire les exemples, utiliser deux Primus à 4 500 CDF et un Poulet braisé à 28 500 CDF. Simuler une tentative qui aboutit avec une réponse perdue, puis afficher le ticket après consultation de la référence.

Sur le serveur Windows local, vérifier l’authentification, les transactions, les stocks concurrents, la coupure Internet physique et l’impression thermique. Le VPS reste une cible distincte pour les usages distants. Aucun service Lovable Cloud ni Supabase n’est requis par cette version. L’aperçu Lovable reste à créer et à vérifier séparément.
