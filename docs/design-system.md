# Design system ResBev Pro (Phase 2)

Le design system applique la charte ResBev Pro ERP V3.0 à l’interface React existante, sans modifier l’API PHP ni la base MySQL.

## Où se trouve quoi

| Élément | Fichier |
|---|---|
| Couleurs, typographies, espacements, mode clair/sombre | `frontend/src/resbev-theme.css` (blocs `:root` et `:root[data-theme=dark]`) |
| Composants et corrections de layout | `frontend/src/design/ds.css`, `frontend/src/design/components.jsx` |
| Montants (précision par devise) et quantités (conversion en unité de base) | `frontend/src/design/money.js`, `frontend/src/design/quantity.js` |
| Page de référence (administrateurs) | Menu Admin → Design system (`#design-system`) |
| Tests | `frontend/src/design/__tests__/` (`npm test`) |

## Couleurs de marque

| Rôle | Valeur | Usage |
|---|---|---|
| Vert forêt | #064E3B | Sidebar, bouton principal |
| Vert émeraude | #059669 | Graphiques, états actifs |
| Turquoise | #14B8A6 | Focus, sélection |
| Or premium | #D4AF37 | Repère de navigation active, offres premium, VIP |
| Bleu nuit | #0F172A | Fond du mode sombre |
| Fond / surface | #F8FAFC / #FFFFFF | Pages / cartes |
| Texte / secondaire | #1E293B / #64748B | Textes |
| Erreur / avertissement / succès | #DC2626 / #F59E0B / #16A34A | États |

Pour garder un contraste lisible (WCAG AA), les textes d’état utilisent des nuances plus foncées (#B45309 pour l’avertissement, #15803D pour le succès) ; les couleurs vives servent aux fonds, icônes et bordures.

## Typographies

Plus Jakarta Sans pour les titres, Inter pour l’interface, JetBrains Mono pour les références (`<code>` ou classe `rb-ref`). Les polices sont embarquées dans le build : aucune dépendance à Internet, compatible serveur local.

## Composants

`DsButton` (primary, secondary, ghost, danger, premium ; tailles sm/md/lg ; état busy), `StatusBadge`, `EmptyState`, `ErrorState`, `Skeleton`, `Modal`, `Drawer`, `ConfirmDialog` (saisie de confirmation pour les opérations destructives), `CurrencyInput` (CDF sans décimales, USD 2 décimales, valeur exposée en chaîne décimale), `QuantityInput` (unité de conditionnement et équivalent en unité de base), `CommandPalette` (Ctrl+K / ⌘K). Les composants existants de `ui.jsx` (DataTable, Pagination, KpiCard, Field) restent en place.

## Hors de cette phase

Migration TypeScript, remplacement de Bootstrap, i18n FR/EN, sélecteurs de devise et d’exercice dans la barre supérieure : à planifier, car ils touchent tous les écrans.
