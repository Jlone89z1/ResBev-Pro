"""Recette de l’import des boissons sur la base de démonstration."""
import os
from recette import API, PASSWORD

api = API()
api.login(os.getenv("RESBEV_TEST_EMAIL", "test@example.test"), PASSWORD)
api.call("master", dict(table="products", sku="BOI-000001", name="PRIMUS", category="BIERE", base_unit="bouteille", station="bar", min_stock=10, lead_days=3, active="1"))
assert api.call("catalog/import-kinshasa", {}) == {"added":53,"skipped":0,"total":53}
assert api.call("catalog/import-kinshasa", {}) == {"added":0,"skipped":53,"total":53}
products = api.call("catalog")["products"]
assert {p["name"] for p in products if p["name"].casefold().startswith("primus")} == {"PRIMUS","Primus 50 cl","Primus 72 cl"}
assert next(p for p in products if p["sku"]=="BOI-000001")["min_stock"]=="10.000"
assert all(o["name"]!="Primus 50 cl" for o in api.call("pos")["offers"])
pos = api.call("pos")
primus = next(p for p in products if p["name"] == "Primus 50 cl")
assert any(p["id"] == primus["id"] for p in pos["unconfigured_products"])
api.call("master", dict(table="offers", product_id=primus["id"], label="Bouteille", factor=1,
                        price_cdf=4500, tax_pct=0, active="1"))
pos = api.call("pos")
assert all(p["id"] != primus["id"] for p in pos["unconfigured_products"])
assert any(o["product_id"] == primus["id"] and float(o["current_price_cdf"]) == 4500 for o in pos["offers"])
print("OK : 53 références, relance sans doublon, PRIMUS préservé et passage du POS à configurer au format tarifé.")
