"""Recette Phase 3 lot C (stock et achats) : scénario 1 (10 casiers de 24), scénario 3 (transfert en trois étapes),
registre des mouvements non modifiable, emplacements hors service, annulation et solde des bons de commande.
À exécuter sur une base de démonstration fraîche (après bin/setup.php et bin/demo.php)."""
import os
import subprocess
from datetime import date, timedelta

from recette import API, PASSWORD


def run():
    admin = API()
    admin.login(os.getenv("RESBEV_TEST_EMAIL", "test@example.test"), PASSWORD)
    depot = next(w for w in admin.call("depot")["warehouses"] if w["kind"] == "depot")["id"]
    bar = admin.call("master", {"table": "warehouses", "name": "Bar terrasse", "kind": "bar", "active": "1"})["id"]
    base = {"table": "products", "category": "Bières", "station": "bar", "min_stock": 24, "lead_days": 3, "active": "1"}
    beer = admin.call("master", {**base, "name": "Castel 65 cl", "base_unit": "bouteille", "initial_price_cdf": "3500",
                                 "initial_format": "Bouteille", "initial_tax_pct": "16"})["id"]
    crate = admin.call("catalog/manage", {"action": "packaging", "product_id": beer, "label": "Casier 24", "factor": "24"})["id"]
    supplier = admin.call("master", {"table": "suppliers", "name": "Bracongo", "lead_days": 2, "currency": "USD", "active": "1"})["id"]

    def level(place):
        return next((float(r["qty"]) for r in admin.call("stock")["levels"] if r["name"] == "Castel 65 cl" and r["warehouse"] == place), 0.0)

    # Scénario 1 : achat et réception de 10 casiers de 24 bouteilles, en deux réceptions partielles.
    expected = (date.today() + timedelta(days=2)).isoformat()
    order = admin.call("purchase", {"action": "create", "supplier_id": supplier, "warehouse_id": depot, "expected_on": expected,
                                    "note": "Commande hebdomadaire", "lines": [{"product_id": beer, "packaging_id": crate, "packaging_qty": 10, "cost": 12}]})["id"]
    admin.call("purchase", {"action": "approve", "id": order})
    line = next(l for l in admin.call("purchase")["lines"] if l["purchase_id"] == order)
    admin.call("purchase", {"action": "receive", "id": order, "line_id": line["id"], "qty": 144, "lot": "L1"})
    po = next(o for o in admin.call("purchase")["orders"] if o["id"] == order)
    assert po["status"] == "partial" and po["expected_on"] == expected and po["approved_by"]
    admin.call("purchase", {"action": "cancel", "id": order, "reason": "Erreur"}, status=409)
    admin.call("purchase", {"action": "receive", "id": order, "line_id": line["id"], "qty": 96, "lot": "L2"})
    assert level(next(w["name"] for w in admin.call("depot")["warehouses"] if w["id"] == depot)) == 240
    depot_name = next(w["name"] for w in admin.call("depot")["warehouses"] if w["id"] == depot)
    ledger = admin.call(f"stock/ledger?product_id={beer}&reason=receipt")
    assert ledger["total"] == 2 and all(r["reference"] == f"BC-{order}" and r["email"] for r in ledger["rows"])
    assert abs(float(ledger["rows"][0]["unit_cost"]) - 0.5) < 1e-6

    # Bons de commande : annulation d'un bon non reçu, solde d'un bon partiel.
    other = admin.call("purchase", {"action": "create", "supplier_id": supplier, "warehouse_id": depot,
                                    "lines": [{"product_id": beer, "qty": 24, "cost": 0.5}]})["id"]
    admin.call("purchase", {"action": "cancel", "id": other, "reason": "Doublon"})
    assert next(o for o in admin.call("purchase")["orders"] if o["id"] == other)["status"] == "cancelled"
    third = admin.call("purchase", {"action": "create", "supplier_id": supplier, "warehouse_id": depot,
                                    "lines": [{"product_id": beer, "qty": 48, "cost": 0.5}]})["id"]
    admin.call("purchase", {"action": "close", "id": third, "reason": "Rupture fournisseur"}, status=409)
    admin.call("purchase", {"action": "approve", "id": third})
    tline = next(l for l in admin.call("purchase")["lines"] if l["purchase_id"] == third)
    admin.call("purchase", {"action": "receive", "id": third, "line_id": tline["id"], "qty": 24})
    admin.call("purchase", {"action": "close", "id": third, "reason": ""}, status=422)
    admin.call("purchase", {"action": "close", "id": third, "reason": "Rupture fournisseur"})
    assert next(o for o in admin.call("purchase")["orders"] if o["id"] == third)["status"] == "closed"
    admin.call("purchase", {"action": "receive", "id": third, "line_id": tline["id"], "qty": 1}, status=409)
    assert level(depot_name) == 264

    # Scénario 3 : transfert de 2 casiers vers un bar secondaire, en trois étapes.
    transfer = admin.call("depot", {"action": "request", "warehouse_id": depot, "target_id": bar, "reference": "BAR-T1",
                                    "lines": [{"product_id": beer, "qty": 48}]})
    assert transfer["status"] == "requested" and level(depot_name) == 264
    admin.call("depot", {"action": "receive", "id": transfer["id"]}, status=409)
    admin.call("depot", {"action": "ship", "id": transfer["id"], "lines": [{"product_id": beer, "qty": 49}]}, status=422)
    admin.call("depot", {"action": "ship", "id": transfer["id"]})
    view = admin.call("depot")
    assert level(depot_name) == 216 and level("Bar terrasse") == 0
    transit = [r for r in view["in_transit"] if r["transfer_id"] == transfer["id"]]
    assert len(transit) == 1 and float(transit[0]["qty"]) == 48 and abs(float(transit[0]["value"]) - 24) < 0.01
    admin.call("depot", {"action": "receive", "id": transfer["id"]})
    assert level("Bar terrasse") == 48 and not [r for r in admin.call("depot")["in_transit"] if r["transfer_id"] == transfer["id"]]
    lines = admin.call(f"depot?id={transfer['id']}")["lines"]
    assert float(lines[0]["qty"]) == float(lines[0]["shipped"]) == float(lines[0]["received"]) == 48

    # Écart à la réception : motif obligatoire, perte enregistrée au registre.
    gap = admin.call("depot", {"action": "request", "warehouse_id": depot, "target_id": bar, "reference": "BAR-T2",
                               "lines": [{"product_id": beer, "qty": 24}]})["id"]
    admin.call("depot", {"action": "ship", "id": gap})
    admin.call("depot", {"action": "receive", "id": gap, "lines": [{"product_id": beer, "qty": 22}]}, status=422)
    admin.call("depot", {"action": "receive", "id": gap, "lines": [{"product_id": beer, "qty": 22}], "note": "2 bouteilles cassées"})
    assert level("Bar terrasse") == 70 and level(depot_name) == 192
    loss = admin.call(f"stock/ledger?reason=transfer_loss&product_id={beer}")["rows"]
    assert len(loss) == 1 and float(loss[0]["delta"]) == -2 and loss[0]["note"] == "2 bouteilles cassées"

    # Annulation d'un envoi en transit : le stock revient au dépôt.
    back = admin.call("depot", {"action": "request", "warehouse_id": depot, "target_id": bar, "reference": "BAR-T3",
                                "lines": [{"product_id": beer, "qty": 12}]})["id"]
    admin.call("depot", {"action": "ship", "id": back})
    assert level(depot_name) == 180
    admin.call("depot", {"action": "cancel", "id": back, "reason": "Bar fermé"})
    assert level(depot_name) == 192 and level("Bar terrasse") == 70
    admin.call("depot", {"action": "ship", "id": back}, status=409)

    # Transfert direct (comportement 1.7 conservé) et registre filtré.
    admin.call("depot", {"warehouse_id": depot, "target_id": bar, "reference": "DIRECT", "lines": [{"product_id": beer, "qty": 2}]})
    assert level("Bar terrasse") == 72
    page = admin.call(f"stock/ledger?warehouse_id={bar}&size=10&page=1")
    assert page["total"] >= 4 and all(r["warehouse"] == "Bar terrasse" for r in page["rows"]) and "transfer" in page["reasons"]
    assert admin.call(f"stock/ledger?q=BAR-T1")["total"] == 0  # la référence du mouvement est DB-<n>
    assert admin.call(f"stock/ledger?q=DB-{transfer['id']}")["total"] == 2

    # Registre non modifiable, même directement en base.
    for sql in ("UPDATE stock_movements SET delta=0 LIMIT 1", "DELETE FROM stock_movements LIMIT 1"):
        result = subprocess.run(["mysql", os.getenv("RESBEV_DB", "resbev_pro"), "-e", sql], capture_output=True, text=True)
        assert result.returncode != 0 and "Registre des mouvements" in result.stderr, result.stderr

    # Emplacement hors service : refusé tant qu'il contient du stock, puis exclu des mouvements.
    admin.call("master", {"table": "warehouses", "id": bar, "name": "Bar terrasse", "kind": "bar", "active": "0"}, status=409)
    empty = admin.call("master", {"table": "warehouses", "name": "Réserve vide", "kind": "other", "active": "1"})["id"]
    admin.call("master", {"table": "warehouses", "id": empty, "name": "Réserve vide", "kind": "other", "active": "0"})
    admin.call("stock/movements", {"type": "receipt", "warehouse_id": empty, "product_id": beer, "qty": 1, "cost": 1,
                                   "reference": "X"}, status=409)
    admin.call("depot", {"action": "request", "warehouse_id": depot, "target_id": empty, "reference": "X",
                         "lines": [{"product_id": beer, "qty": 1}]}, status=409)
    print("OK : 10 casiers = 240 bouteilles en deux réceptions, bon annulé et bon soldé, transfert demandé → en transit → reçu "
          "(dépôt −48, transit 48, bar +48), écart de réception motivé, annulation d'un envoi, transfert direct conservé, "
          "registre filtré et non modifiable, emplacement hors service.")


if __name__ == "__main__":
    run()
