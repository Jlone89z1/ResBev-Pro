"""Recette Phase 3 lot B (catalogue) : unités, articles enrichis, conditionnements et codes-barres, conversions d'achat,
historique des tarifs, fournisseurs enrichis, import CSV avec détection des doublons.
À exécuter sur une base de démonstration fraîche (après bin/setup.php et bin/demo.php)."""
import os
from datetime import date, timedelta

from recette import API, PASSWORD
from socle import new_company


def run():
    admin = API()
    admin.login(os.getenv("RESBEV_TEST_EMAIL", "test@example.test"), PASSWORD)
    catalog = admin.call("catalog")
    assert "bouteille" in [u["code"] for u in catalog["units"]]

    # Unités de mesure propres à l'entreprise.
    admin.call("catalog/manage", {"action": "unit", "code": "sachet", "label": "Sachet", "kind": "count"})
    admin.call("catalog/manage", {"action": "unit", "code": "sachet", "label": "Sachet", "kind": "count"}, status=409)
    base = {"table": "products", "category": "Bières", "station": "bar", "min_stock": 24, "lead_days": 3, "active": "1"}
    admin.call("master", {**base, "name": "Bière inconnue", "base_unit": "tonneau"}, status=422)

    # Article enrichi suivi par date de péremption.
    beer = admin.call("master", {**base, "name": "Simba 72 cl", "brand": "Bralima", "base_unit": "bouteille",
                                 "supplier_barcode": "6001234000017", "volume_ml": "720", "abv_pct": "5.5", "tracks_expiry": "1",
                                 "initial_price_cdf": "3500", "initial_format": "Bouteille", "initial_tax_pct": "16"})["id"]
    product = next(p for p in admin.call("catalog")["products"] if p["id"] == beer)
    assert product["volume_ml"] == 720 and float(product["abv_pct"]) == 5.5 and product["tracks_expiry"] in (1, True)

    # Conditionnements et codes-barres uniques dans l'entreprise.
    crate = admin.call("catalog/manage", {"action": "packaging", "product_id": beer, "label": "Casier 24", "factor": "24",
                                          "barcode": "6001234000024"})["id"]
    admin.call("catalog/manage", {"action": "packaging", "product_id": beer, "label": "Carton", "factor": "12",
                                  "barcode": "6001234000017"}, status=409)
    admin.call("catalog/manage", {"action": "packaging", "product_id": beer, "label": "Carton", "factor": "12",
                                  "barcode": "RB-99"}, status=422)
    admin.call("master", {**base, "name": "Autre bière", "base_unit": "bouteille", "supplier_barcode": "6001234000024"}, status=409)
    found = admin.call("catalog/lookup?code=6001234000024")
    assert found["product"]["id"] == beer and found["factor"] == 24 and found["packaging"]["label"] == "Casier 24"
    assert admin.call(f"catalog/lookup?code=RB-{beer}")["product"]["id"] == beer
    assert admin.call("catalog/lookup?code=6001234000017")["factor"] == 1
    admin.call("catalog/lookup?code=0000000000000", status=404)

    # Fournisseur enrichi et article référencé.
    supplier = admin.call("master", {"table": "suppliers", "name": "Bralima Kinshasa", "contact": "Service commercial",
                                     "lead_days": 2, "phone": "+243 81 000 0001", "email": "ventes@example.test",
                                     "nif": "A0001234B", "rccm": "CD/KIN/RCCM/14-B-1", "payment_days": "30",
                                     "currency": "USD", "active": "1"})["id"]
    admin.call("catalog/manage", {"action": "supplier_product", "supplier_id": supplier, "product_id": beer,
                                  "supplier_ref": "SIM72-C24", "packaging_id": crate, "preferred": "1"})
    purchase_view = admin.call("purchase")
    stored = next(s for s in purchase_view["suppliers"] if s["id"] == supplier)
    assert stored["payment_days"] == 30 and stored["currency"] == "USD" and stored["nif"] == "A0001234B"

    # Conversion d'achat : 10 casiers de 24 = 240 bouteilles, coût ramené à la bouteille.
    warehouse = purchase_view["warehouses"][0]["id"]
    order = admin.call("purchase", {"action": "create", "supplier_id": supplier, "warehouse_id": warehouse,
                                    "lines": [{"product_id": beer, "packaging_id": crate, "packaging_qty": 10, "cost": 12}]})["id"]
    admin.call("purchase", {"action": "approve", "id": order})
    line = next(l for l in admin.call("purchase")["lines"] if l["purchase_id"] == order)
    assert float(line["qty"]) == 240 and float(line["cost"]) == 0.5 and float(line["packaging_qty"]) == 10
    admin.call("purchase", {"action": "receive", "id": order, "line_id": line["id"], "qty": 240}, status=422)
    expiry = (date.today() + timedelta(days=180)).isoformat()
    admin.call("purchase", {"action": "receive", "id": order, "line_id": line["id"], "qty": 240, "lot": "L-SIM-1", "expires_on": expiry})
    level = next(l for l in admin.call("stock")["levels"] if l["name"] == "Simba 72 cl")
    assert float(level["qty"]) == 240
    link = next(r for r in admin.call("purchase")["supplier_products"] if r["product_id"] == beer)
    assert float(link["last_cost"]) == 0.5 and link["supplier_ref"] == "SIM72-C24" and link["preferred"] in (1, True)

    # Historique des tarifs : chaque changement est conservé avec son auteur.
    offer = next(o for o in admin.call("catalog")["offers"] if o["product_id"] == beer)
    for price in ("3800", "3800", "4000"):
        admin.call("master", {"table": "offers", "id": offer["id"], "product_id": beer, "label": "Bouteille", "factor": 1,
                              "price_cdf": price, "tax_pct": 16, "active": "1"})
    history = admin.call(f"catalog/prices?offer_id={offer['id']}")["history"]
    assert [h["price_cdf"] for h in history] == ["4000.00", "3800.00", "3500.00"], history
    assert history[0]["email"] == "test@example.test"

    # Import CSV : analyse sans écriture, puis création des seules lignes nouvelles.
    rows = [
        {"name": "Turbo King 65 cl", "category": "Bières", "brand": "Bracongo", "base_unit": "bouteille", "price_cdf": "3 000",
         "format": "Bouteille", "tax_pct": "16"},
        {"name": "Eau minérale", "category": "Boissons", "brand": "", "base_unit": "cl"},
        {"name": "turbo king 65 CL", "category": "Bières", "brand": "BRACONGO"},
        {"name": "Simba", "category": "Bières", "sku": "DEMO-BIERE"},
        {"name": "Malta", "category": "Sodas", "supplier_barcode": "6001234000024"},
        {"name": "Vin rouge", "category": "Vins", "base_unit": "barrique"},
        {"name": "", "category": "Vins"},
        {"name": "Fanta orange 33 cl", "category": "Sodas", "base_unit": "canette", "station": "bar", "min_stock": "12"},
    ]
    preview = admin.call("catalog/import", {"rows": rows})
    assert [r["status"] for r in preview["rows"]] == ["new", "duplicate", "duplicate", "duplicate", "duplicate", "invalid", "invalid", "new"], preview
    assert preview["counts"]["new"] == 2 and not any(p["name"] == "Turbo King 65 cl" for p in admin.call("catalog")["products"])
    done = admin.call("catalog/import", {"rows": rows, "commit": "1"})
    assert done["created"] == 2
    names = {p["name"] for p in admin.call("catalog")["products"]}
    assert {"Turbo King 65 cl", "Fanta orange 33 cl"} <= names
    turbo = next(o for o in admin.call("catalog")["offers"] if o["name"] == "Turbo King 65 cl")
    assert float(turbo["price_cdf"]) == 3000
    again = admin.call("catalog/import", {"rows": rows})
    assert again["counts"]["new"] == 0

    # Une autre entreprise ne retrouve ni nos codes ni nos conditionnements.
    other_site = new_company("Brasserie Témoin", "admin-c@example.test", "Goma • Centre")
    other = API()
    other.login("admin-c@example.test", PASSWORD)
    other.call("catalog/lookup?code=6001234000024", site=other_site, status=404)
    other.call("catalog/manage", {"action": "packaging", "product_id": beer, "label": "Vol", "factor": "6"}, site=other_site, status=404)
    assert other.call("catalog", site=other_site)["packagings"] == []
    print("OK : unités, article enrichi, conditionnements et codes-barres uniques, recherche par code, fournisseur enrichi, "
          "10 casiers = 240 bouteilles, péremption obligatoire, dernier coût, historique des tarifs, import CSV avec doublons, isolation.")


if __name__ == "__main__":
    run()
