"""Exécuter après la recette Salle, sur la même base de démonstration."""
from decimal import Decimal
import os
from recette import API, PASSWORD


def run():
    admin = API()
    admin.login(os.getenv("RESBEV_TEST_EMAIL","test@example.test"),PASSWORD)
    initial = admin.call("product-history")
    products = {p["sku"]:p["id"] for p in initial["products"]}
    bar = next(w["id"] for w in initial["warehouses"] if w["kind"]=="bar")
    beer = products["DEMO-BIERE"]
    route = f"product-history?product_id={beer}&warehouse_id={bar}"
    record = admin.call(route)
    balance = record["balances"][0]
    assert Decimal(balance["opening_qty"]) + Decimal(balance["in_qty"]) - Decimal(balance["out_qty"]) == Decimal(balance["closing_qty"])
    assert Decimal(record["movements"][0]["balance_after"]) == Decimal(balance["stock_now"])
    assert any(m["reason"] == "transfer" for m in record["movements"])
    assert any(s["currency"]=="CDF" and Decimal(str(s["sales_total"]))==Decimal("12185.80") for s in record["sales"])
    assert all(s["warehouse"]=="Bar principal" for s in record["sales"])
    assert all(s["warehouse"]=="Bar principal" for s in record["lots"])
    second = admin.call("product-history",site=2)
    admin.call(f"product-history?product_id={beer}&warehouse_id={second['warehouses'][0]['id']}",status=404)
    admin.call(f"product-history?product_id={beer}&from=2025-01-01&to=2024-01-01",status=422)
    admin.call("admin",{"action":"user","email":"stock-history@example.test","password":PASSWORD,"role":"magasinier"})
    worker = API()
    worker.login("stock-history@example.test",PASSWORD)
    limited = worker.call(route)
    assert "movements" in limited and "sales" not in limited
    admin.call("admin",{"action":"user","email":"reports-history@example.test","password":PASSWORD,"role":"comptable"})
    accountant = API()
    accountant.login("reports-history@example.test",PASSWORD)
    limited = accountant.call(route)
    assert "sales" in limited and "movements" not in limited
    server = API()
    server.login("settings-test@example.test",PASSWORD)
    server.call(route,status=403)
    print("OK : suivi par produit, stock réconcilié, ventes CDF par bar et accès distincts.")


if __name__ == "__main__":
    run()
