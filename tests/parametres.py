"""Recette des paramètres après tests/exploitation.py, sur la base d'essai."""
import os
from recette import API, PASSWORD


def run():
    admin = API()
    admin.login(os.getenv("RESBEV_TEST_EMAIL", "test@example.test"), PASSWORD)
    initial = admin.call("settings")
    profile = initial["profile"]
    source = next(w for w in initial["warehouses"] if w["kind"] == "depot")
    bar = next(w for w in initial["warehouses"] if w["kind"] == "bar")
    second = admin.call("settings", site=2)
    change = {
        **profile, "name": "Restaurant de test", "receipt_name": "Chez ResBev",
        "receipt_address": "Kinshasa", "receipt_phone": "+243800000000",
        "receipt_footer": "Merci de votre visite", "paper_width": "58",
        "auto_print": "0", "public_menu": "0", "allow_negative": "0",
        "default_service_id": source["id"], "default_bar_id": bar["id"],
    }
    admin.call("settings", {**change, "default_service_id": second["warehouses"][0]["id"]}, status=404)
    admin.call("settings", {**change, "default_bar_id": source["id"]}, status=422)
    admin.call("settings", change)
    admin.call("settings", change, status=409)
    API().call("public/menu?site=1", status=404)
    assert admin.call("settings", site=2)["profile"] == second["profile"]
    assert admin.call("pos")["defaults"]["default_bar_id"] == bar["id"]
    assert int(admin.call("cash")["ticket"]["auto_print"]) == 0

    admin.call("admin", {"action":"user","email":"settings-test@example.test","password":PASSWORD,"role":"serveur"})
    waiter = API()
    waiter.login("settings-test@example.test", PASSWORD)
    waiter.call("settings", status=403)
    waiter.call("settings", change, status=403)

    pos = admin.call("pos")
    meal = next(p for p in pos["offers"] if p["sku"] == "DEMO-PLAT")
    order = admin.call("orders", {"warehouse_id":source["id"],"channel":"counter","lines":[
        {"offer_id":meal["id"],"quantity":1,"expected_price_cdf":meal["current_price_cdf"]},
    ]})
    admin.call("payments", {"order_id": order["id"], "lines": [
        {"method": "cash", "currency": "CDF", "amount": order["total_cdf"]},
    ]})
    new_profile = admin.call("settings")["profile"]
    admin.call("settings", {**change, "settings_revision": new_profile["settings_revision"],
                            "receipt_name": "Nouvelle enseigne", "public_menu":"1"})
    ticket = admin.call("invoice?id="+str(order["id"]))["invoice"]["receipt_profile"]
    assert ticket == {"name":"Chez ResBev","address":"Kinshasa","phone":"+243800000000",
                      "footer":"Merci de votre visite","width":"58"}
    assert API().call("public/menu?site=1")["site"] == change["name"]
    print("OK : paramètres par site, permissions, validation des emplacements, conflit de version, QR et historique des tickets.")


if __name__ == "__main__":
    run()
