"""Recette Phase 3 lot D (inventaires) : scénario 11 (inventaire avec ajustement approuvé), comptage à l'aveugle,
double comptage avec arbitrage, écarts valorisés, contrôle à quatre yeux, rapport et comptage rapide.
À exécuter sur une base de démonstration fraîche (après bin/setup.php et bin/demo.php)."""
import os

from recette import API, PASSWORD


def save_settings(admin, **changes):
    profile = admin.call("settings")["profile"]
    data = {k: ("" if v is None else str(v)) for k, v in profile.items()}
    admin.call("settings", {**data, **changes})


def run():
    admin = API()
    admin.login(os.getenv("RESBEV_TEST_EMAIL", "test@example.test"), PASSWORD)
    for email, role in (("magasin1@example.test", "magasinier"), ("magasin2@example.test", "magasinier"), ("gerant@example.test", "gerant")):
        admin.call("admin", {"action": "user", "email": email, "password": PASSWORD, "role": role})
    first, second, manager = API(), API(), API()
    first.login("magasin1@example.test", PASSWORD)
    second.login("magasin2@example.test", PASSWORD)
    manager.login("gerant@example.test", PASSWORD)

    depot = next(w for w in admin.call("depot")["warehouses"] if w["kind"] == "depot")["id"]
    stock = {r["name"]: r for r in admin.call("stock")["levels"]}
    water = next(p for p in admin.call("inventory")["products"] if p["name"] == "Eau minérale")["id"]
    expected = float(stock["Eau minérale"]["qty"])
    cost = float(stock["Eau minérale"]["unit_cost"])

    # Scénario 11 : comptage à l'aveugle, écart valorisé, approbation par un second utilisateur.
    cid = first.call("inventory", {"action": "create", "warehouse_id": depot, "product_id": water, "title": "Scénario 11"})["id"]
    line = first.call(f"inventory?id={cid}")["lines"][0]
    assert line["expected"] is None and line["value"] is None
    first.call("inventory", {"action": "count", "id": cid, "product_id": water, "counted": expected - 10})
    first.call("inventory", {"action": "submit", "id": cid})
    line = first.call(f"inventory?id={cid}")["lines"][0]
    assert float(line["difference"]) == -10 and abs(float(line["value"]) + round(10 * cost, 2)) < 0.01
    first.call("inventory", {"action": "post", "id": cid}, status=403)          # pas la permission de valider
    save_settings(admin, inventory_second_approval="1")
    first.call(f"inventory/report?id={cid}")
    # Le gérant n'a ni compté ni soumis : il approuve. Le stock n'a pas bougé avant.
    assert float(next(r for r in admin.call("stock")["levels"] if r["name"] == "Eau minérale")["qty"]) == expected
    manager.call("inventory", {"action": "post", "id": cid})
    assert float(next(r for r in admin.call("stock")["levels"] if r["name"] == "Eau minérale")["qty"]) == expected - 10
    report = admin.call(f"inventory/report?id={cid}")
    assert report["people"]["posted"] == "gerant@example.test" and report["people"]["submitted"] == "magasin1@example.test"
    assert abs(report["loss"] + round(10 * cost, 2)) < 0.01 and report["campaign"]["state"] == "posted"
    move = admin.call(f"stock/ledger?reason=inventory&q=CAMP-{cid}")["rows"]
    assert len(move) == 1 and float(move[0]["delta"]) == -10 and move[0]["email"] == "gerant@example.test"

    # Celui qui a compté ne peut pas approuver son propre écart.
    cid = manager.call("inventory", {"action": "create", "warehouse_id": depot, "product_id": water, "title": "Auto-approbation"})["id"]
    manager.call("inventory", {"action": "count", "id": cid, "product_id": water, "counted": expected - 9})
    manager.call("inventory", {"action": "submit", "id": cid})
    manager.call("inventory", {"action": "post", "id": cid}, status=403)
    admin.call("inventory", {"action": "post", "id": cid})
    assert float(next(r for r in admin.call("stock")["levels"] if r["name"] == "Eau minérale")["qty"]) == expected - 9

    # Double comptage : deux personnes, la seconde ne voit pas le premier comptage ; écart → arbitrage.
    products = [p["id"] for p in admin.call("inventory")["products"] if p["name"] in ("Eau minérale", "Jus de mangue")]
    cid = first.call("inventory", {"action": "create", "warehouse_id": depot, "title": "Double comptage", "double_count": "1"})["id"]
    lines = {l["product_id"]: l for l in first.call(f"inventory?id={cid}")["lines"]}
    juice = next(pid for pid in products if pid != water)
    theory = {r["name"]: float(r["qty"]) for r in admin.call("stock")["levels"] if r["warehouse"] == "Dépôt principal"}
    for pid in lines:
        name = lines[pid]["name"]
        first.call("inventory", {"action": "count", "id": cid, "product_id": pid, "counted": theory.get(name, 0)})
    first.call("inventory", {"action": "count", "id": cid, "product_id": water, "counted": theory["Eau minérale"]}, status=200)
    assert first.call(f"inventory?id={cid}")["lines"][0]["count_status"] == "first_count"
    first.call("inventory", {"action": "submit", "id": cid}, status=409)
    seen = second.call(f"inventory?id={cid}")["lines"]
    assert all(l["my_count"] is None and l["counted"] is None and l["expected"] is None for l in seen)
    for pid in lines:
        name = lines[pid]["name"]
        value = theory.get(name, 0) - (5 if pid == juice else 0)
        second.call("inventory", {"action": "count", "id": cid, "product_id": pid, "counted": value})
    # Même personne pour le 2e comptage : refusé.
    status = {l["product_id"]: l["count_status"] for l in second.call(f"inventory?id={cid}")["lines"]}
    assert status[juice] == "mismatch" and status[water] == "counted"
    second.call("inventory", {"action": "submit", "id": cid}, status=409)
    second.call("inventory", {"action": "count", "id": cid, "product_id": juice, "counted": theory["Jus de mangue"] - 4})  # corrige son comptage
    first.call("inventory", {"action": "count", "id": cid, "product_id": juice, "counted": 1}, status=403)  # arbitrage réservé au responsable
    manager.call("inventory", {"action": "count", "id": cid, "product_id": juice, "counted": theory["Jus de mangue"] - 4})
    second.call("inventory", {"action": "submit", "id": cid})
    detail = admin.call(f"inventory?id={cid}")["lines"]
    juice_line = next(l for l in detail if l["product_id"] == juice)
    assert float(juice_line["count1"]) == theory["Jus de mangue"] and float(juice_line["count2"]) == theory["Jus de mangue"] - 4
    assert float(juice_line["difference"]) == -4
    manager.call("inventory", {"action": "post", "id": cid}, status=403)  # il a arbitré une ligne
    admin.call("inventory", {"action": "post", "id": cid})
    campaign = next(c for c in admin.call("inventory")["campaigns"] if c["id"] == cid)
    assert campaign["state"] == "posted" and float(campaign["loss_value"]) < 0

    # Comptage rapide (écran Stock) : même règle.
    count = first.call("stock/movements", {"type": "count", "warehouse_id": depot, "product_id": water,
                                           "qty": theory["Eau minérale"] + 2, "reference": "RAPIDE"})["id"]
    manager.call("stock/validate", {"id": count})
    own = manager.call("stock/movements", {"type": "count", "warehouse_id": depot, "product_id": water,
                                           "qty": theory["Eau minérale"] + 1, "reference": "RAPIDE-2"})["id"]
    manager.call("stock/validate", {"id": own}, status=403)
    # Paramètre désactivable pour un établissement tenu par une seule personne.
    save_settings(admin, inventory_second_approval="0")
    assert manager.call("stock/validate", {"id": own})["status"] == "approved"
    print("OK : scénario 11 (écart valorisé, ajustement après approbation d'un second utilisateur), comptage à l'aveugle, "
          "double comptage avec arbitrage, auto-approbation refusée, rapport, comptage rapide et paramètre par établissement.")


if __name__ == "__main__":
    run()
