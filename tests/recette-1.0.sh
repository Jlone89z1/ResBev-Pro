#!/bin/bash
# Recette complète de la Release 1.0 (Phase 3).
#
# ATTENTION : ce script SUPPRIME et recrée la base désignée par RESBEV_DB (resbev_pro par défaut) avant chaque
# série. À lancer uniquement sur un poste de test, jamais sur une base d'exploitation.
#
# Prérequis : client mysql avec droits de création de base, serveur PHP démarré sur RESBEV_URL
# (php -S 127.0.0.1:8080 -t public), config.php pointant sur RESBEV_DB, mot de passe de test dans
# RESBEV_TEST_PASSWORD. Le test de maintenance (tests/maintenance.py) demande une configuration SuperAdmin
# dédiée et se lance à part (voir docs/maintenance.md).
#
# Usage : RESBEV_TEST_PASSWORD=... tests/recette-1.0.sh [fichier-de-sortie.md]
set -u
cd "$(dirname "$0")/.."
DB=${RESBEV_DB:-resbev_pro}
OUT=${1:-}
: "${RESBEV_TEST_PASSWORD:?Définissez RESBEV_TEST_PASSWORD}"
export RESBEV_ADMIN_PASSWORD=$RESBEV_TEST_PASSWORD RESBEV_DB=$DB
EMAIL=${RESBEV_TEST_EMAIL:-test@example.test}
FAILED=0
ROWS=()

fresh() {
  mysql -e "DROP DATABASE IF EXISTS \`$DB\`; CREATE DATABASE \`$DB\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;" &&
  mysql "$DB" < database/schema.sql &&
  php bin/setup.php "$EMAIL" "Kinshasa • Site principal" >/dev/null &&
  php bin/demo.php 1 --demo >/dev/null
}

run() {
  local test=$1 scope=$2 started=$SECONDS out status
  out=$(cd tests && timeout 300 python3 "$test.py" 2>&1)
  if [ $? -eq 0 ]; then status=OK; else status=ÉCHEC; FAILED=$((FAILED+1)); fi
  local last
  last=$(printf '%s\n' "$out" | tail -1 | tr '|' '/' | cut -c1-300)
  ROWS+=("| $test | $scope | $status | $((SECONDS-started)) s | $last |")
  echo "$status  $test  ($scope)"
  [ "$status" = OK ] || printf '%s\n' "$out" | tail -15
}

# 1. Recettes de la 1.7, enchaînées sur une même base (l'ordre compte).
fresh || exit 2
for t in recette avance exploitation parametres salle historique suite user_profile pos_checkout; do run "$t" "1.7 (chaîne)"; done

# 2. Recettes de la Release 1.0, chacune sur une base fraîche.
for entry in socle:A articles:B catalogue:B import_boissons:B stock_achats:C inventaires:D caisse:E documents:F; do
  fresh || exit 2
  run "${entry%%:*}" "lot ${entry##*:}"
done
fresh || exit 2
run double_authentification "2FA par utilisateur"

if [ -n "$OUT" ]; then
  {
    echo "| Recette | Périmètre | Résultat | Durée | Dernière ligne |"
    echo "|---|---|---|---|---|"
    printf '%s\n' "${ROWS[@]}"
  } > "$OUT"
fi
echo "Échecs : $FAILED"
exit $FAILED
