# ResBev Pro ERP V3.0 — Phase 3, lot D : inventaires

## Ce qui change

- **Ajustement approuvé par un second utilisateur (scénario 11).** Un écart d'inventaire n'entre dans le stock qu'après l'approbation d'un utilisateur qui a la permission de validation du stock et qui n'a ni compté ni soumis l'inventaire. La règle s'applique aux campagnes et au comptage rapide de l'écran Stock. Elle est active par défaut. Un établissement tenu par une seule personne peut la désactiver dans Paramètres → Général. Un inventaire sans écart se valide sans second utilisateur.
- **Comptage à l'aveugle.** C'était déjà le cas en 1.7 : le stock théorique reste masqué pendant le comptage.
- **Double comptage.** Une campagne peut être ouverte en double comptage. Chaque ligne est alors comptée par deux personnes différentes. Le second compteur ne voit pas le premier comptage. Si les deux comptages concordent, la ligne est comptée. S'ils divergent, la ligne passe « Écart à arbitrer ». Le second compteur peut corriger son comptage, ou un responsable recompte et arbitre. La campagne ne peut être soumise que lorsque toutes les lignes sont comptées ou arbitrées.
- **Écarts valorisés.** Après la soumission, chaque ligne montre l'écart et sa valeur au coût moyen. Les totaux d'excédents, de manquants et d'écart net sont affichés. À l'approbation, le coût et la valeur sont figés sur la ligne et sur la campagne.
- **Auteurs.** La campagne garde qui l'a ouverte, soumise et approuvée, et chaque ligne garde ses compteurs. Le mouvement d'ajustement porte l'approbateur et l'intitulé de la campagne au registre.
- **Rapport imprimable.** L'écran Réconciliation ouvre le rapport d'une campagne soumise ou approuvée : établissement, dépôt, dates et auteurs, lignes avec les comptages, le théorique, l'écart et sa valeur, puis les totaux et des emplacements pour les signatures. « Imprimer / PDF » passe par l'impression du navigateur, comme les tickets de réception.

## API

- `POST inventory` : `create` accepte `double_count` (`0` ou `1`). `post` répond 403 si l'utilisateur a compté ou soumis et que la règle est active.
- `GET inventory?id=` : ajoute `count_status` par ligne. Pendant le comptage, la réponse donne `my_count` et ne contient ni le théorique ni les comptages des autres. Après la soumission, elle ajoute `count1`, `count2`, `unit_cost` et `value`.
- `GET inventory/report?id=` : rapport de la campagne.
- `POST stock/validate` : même règle de second utilisateur.
- `POST settings` : `inventory_second_approval` (`0` ou `1`, facultatif).

## Mettre à jour une installation (lots A à C appliqués)

1. Sauvegarder la base.
2. Appliquer `database/migrations/3.0-inventaires.sql`.
3. Déployer `api`, `bin` et `public`.

La règle du second utilisateur est active par défaut pour tous les établissements. Testé sur une base 1.7 migrée.

## Tests

- `tests/inventaires.py` (nouveau, base de démonstration fraîche). Il couvre le scénario 11, l'auto-approbation refusée, le double comptage (comptages masqués, divergence, correction, arbitrage réservé au responsable), le rapport, le comptage rapide et le paramètre par établissement.
- `tests/avance.py` est adapté à la nouvelle règle. Après la réouverture, c'est le responsable de stock qui recompte et soumet, puis l'administrateur qui approuve. Avant, l'administrateur approuvait son propre comptage, ce que la règle interdit désormais.
- Les autres recettes sont inchangées et toutes vertes.

## Limites connues

- Le PDF est produit par l'impression du navigateur. Il n'y a pas de génération côté serveur.
- La tolérance du double comptage est nulle : deux comptages doivent être identiques pour concorder.
