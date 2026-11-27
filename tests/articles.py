"""Recette articles, à exécuter sur la base de démonstration."""
import os
from recette import API, PASSWORD


def run():
    api = API()
    api.login(os.getenv("RESBEV_TEST_EMAIL", "test@example.test"), PASSWORD)
    product = dict(table="products", name="Boisson test", category="Bière", brand="Test",
                   description="Format 33 cl", supplier_barcode="0012345678905",
                   base_unit="bouteille", station="bar", min_stock=10, lead_days=3, active="1")
    api.call("master", {**product, "initial_price_cdf": -1}, status=422)
    assert all(p["name"] != product["name"] for p in api.call("catalog")["products"])
    result = api.call("master", {**product, "initial_price_cdf": 3000})
    row = next(p for p in api.call("catalog")["products"] if p["id"] == result["id"])
    assert row["sku"].startswith("ART-") and row["supplier_barcode"] == "0012345678905"
    assert any(o["product_id"] == row["id"] and float(o["current_price_cdf"]) == 3000
               for o in api.call("pos")["offers"])
    api.call("master", {**product, "name": "Doublon"}, status=409)
    api.call("master", {**product, "id": row["id"], "sku": "AUTRE", "active": "0"})
    hidden = next(p for p in api.call("catalog")["products"] if p["id"] == row["id"])
    assert hidden["sku"] == row["sku"] and not int(hidden["active"])
    assert all(o["product_id"] != row["id"] for o in api.call("pos")["offers"])
    legacy = next(p for p in api.call("catalog")["products"] if p["sku"] == "DEMO-EAU")
    assert legacy["supplier_barcode"] is None
    print("OK : création atomique avec tarif, code généré, doublon refusé, archivage et codes existants.")


if __name__ == "__main__":
    run()
