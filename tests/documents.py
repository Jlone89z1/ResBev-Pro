"""Recette Phase 3 lot F (documents et pilotage) : facture vérifiable par QR, client facturé figé, ventilation de TVA,
numérotation contrôlée (factures et avoirs non modifiables, contrôle des trous), tableau de pilotage.
À exécuter sur une base de démonstration fraîche (après bin/setup.php et bin/demo.php)."""
import json
import os
import subprocess
import urllib.error
import urllib.request

from recette import API, BASE, PASSWORD


def public(path):
    """Appel sans session ni cookie, comme un téléphone qui scanne le QR."""
    try:
        with urllib.request.urlopen(BASE + path, timeout=10) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as error:
        return error.code, json.load(error)


def sql(statement):
    return subprocess.run(["mysql", os.getenv("RESBEV_DB", "resbev_pro"), "-e", statement], capture_output=True, text=True)


def run():
    admin = API()
    admin.login(os.getenv("RESBEV_TEST_EMAIL", "test@example.test"), PASSWORD)
    admin.call("auth/security", {"action": "pin", "password": PASSWORD, "pin": "2468"})
    admin.call("admin", {"action": "user", "email": "serveur.doc@example.test", "password": PASSWORD, "role": "serveur"})
    waiter = API()
    waiter.login("serveur.doc@example.test", PASSWORD)
    depot = next(w for w in admin.call("depot")["warehouses"] if w["kind"] == "depot")
    base = {"table": "products", "category": "Bières", "station": "bar", "min_stock": 0, "lead_days": 3, "active": "1"}
    beer = admin.call("master", {**base, "name": "Doppel 50 cl", "base_unit": "bouteille", "initial_price_cdf": "2500",
                                 "initial_format": "Bouteille", "initial_tax_pct": "16"})["id"]
    water = admin.call("master", {**base, "name": "Eau 50 cl", "base_unit": "bouteille", "initial_price_cdf": "1000",
                                  "initial_format": "Bouteille", "initial_tax_pct": "0"})["id"]
    for product in (beer, water):
        admin.call("stock/movements", {"type": "receipt", "warehouse_id": depot["id"], "product_id": product, "qty": 48, "cost": 0.4, "reference": "DOC"})
    offers = {o["product_id"]: o for o in admin.call("pos")["offers"]}
    admin.call("cash", {"action": "open", "usd": 0, "cdf": 0, "eur": 0})

    def sale(lines):
        order = admin.call("orders", {"warehouse_id": depot["id"], "channel": "counter", "lines": [
            {"offer_id": offers[p]["id"], "quantity": q, "expected_price_cdf": offers[p]["current_price_cdf"]} for p, q in lines]})
        admin.call("payments", {"order_id": order["id"], "lines": [{"method": "cash", "currency": "CDF", "amount": float(order["total_cdf"])}]})
        return order

    # Facture : numéro affiché, informations légales, ventilation HT / TVA / TTC par taux.
    order = sale([(beer, 2), (water, 3)])
    doc = admin.call(f"invoice?id={order['id']}")
    inv = doc["invoice"]
    assert len(inv["verification_code"]) == 20 and inv["display_number"] == f"FA-1-{int(inv['number']):06d}"
    rates = {r["rate"]: r for r in doc["breakdown"]["rates"]}
    assert rates["16"]["net"] == 5000 and rates["16"]["tax"] == 800 and rates["0"]["net"] == 3000 and rates["0"]["tax"] == 0
    assert doc["breakdown"]["gross"] == float(order["total_cdf"]) == 8800
    assert "nif" in doc["company"] and doc["credit_note"] is None

    # Vérification publique par le QR : sans session, aucune donnée client, code inconnu refusé.
    status, body = public(f"public/verify?code={inv['verification_code']}")
    assert status == 200 and body["data"]["status"] == "issued" and body["data"]["number"] == inv["display_number"] and body["data"]["total"] == 8800
    assert public("public/verify?code=" + "0" * 20)[0] == 404 and public("public/verify?code=abc")[0] == 404

    # Client facturé : renseigné une fois, puis figé ; jamais exposé par la vérification publique.
    waiter.call("invoices/billing", {"order_id": order["id"], "name": "Hôtel Fleuve SARL"}, status=403)
    admin.call("invoices/billing", {"order_id": order["id"], "name": "X"}, status=422)
    admin.call("invoices/billing", {"order_id": order["id"], "name": "Hôtel Fleuve SARL", "nif": "A1234567B", "address": "Gombe, Kinshasa"})
    admin.call("invoices/billing", {"order_id": order["id"], "name": "Autre client"}, status=409)
    assert admin.call(f"invoice?id={order['id']}")["invoice"]["bill_to_nif"] == "A1234567B"
    assert "Fleuve" not in json.dumps(public(f"public/verify?code={inv['verification_code']}")[1])

    # Remboursement : la vérification montre la facture annulée par un avoir numéroté.
    admin.call("orders/refund", {"id": order["id"], "reason": "Erreur de facturation", "restock": "1"})
    body = public(f"public/verify?code={inv['verification_code']}")[1]["data"]
    assert body["status"] == "refunded" and body["credit_note"] == "AV-1-000001"
    assert admin.call(f"invoice?id={order['id']}")["credit_note"]["number"] == 1

    # Numérotation contrôlée : pas de modification ni de suppression, même directement en base.
    for statement, message in (("UPDATE invoices SET number=number+100 LIMIT 1", "facture émise ne se modifie pas"),
                               ("UPDATE invoices SET bill_to_name='Autre' WHERE bill_to_name IS NOT NULL", "facture émise ne se modifie pas"),
                               ("DELETE FROM invoices LIMIT 1", "facture émise ne se supprime pas"),
                               ("UPDATE credit_notes SET number=9", "avoir émis ne se modifie pas"),
                               ("DELETE FROM credit_notes", "avoir émis ne se supprime pas")):
        result = sql(statement)
        assert result.returncode != 0 and message in result.stderr, (statement, result.stderr)

    # Contrôle de numérotation : séries continues et compteurs cohérents, puis détection d'un trou.
    sale([(water, 1)])
    sale([(beer, 1)])
    admin.call("cash", {"action": "close", "usd": 0, "cdf": 0, "eur": 0, "note": "Écart de test : caisse non comptée"})
    check = admin.call("documents/numbering")
    assert check["ok"] and {s["document"]: s["count"] for s in check["series"]} == {"Factures et tickets": 3, "Avoirs": 1, "Rapports Z": 1}
    waiter.call("documents/numbering", status=403)
    result = sql("SET FOREIGN_KEY_CHECKS=0; INSERT INTO invoices(order_id,site_id,number,verification_code) "
                 "SELECT (SELECT MAX(id)+1000 FROM orders),1,next_number+1,'FFFFFFFFFFFFFFFFFFFF' FROM invoice_sequences WHERE site_id=1")
    assert result.returncode == 0, result.stderr
    check = admin.call("documents/numbering")
    series = next(s for s in check["series"] if s["document"] == "Factures et tickets")
    assert not check["ok"] and series["missing"] == 1 and series["gaps"][0]["gap_from"] == series["last"] - 1 and not series["counter_ok"]

    # Tableau de pilotage : journée commerciale, remboursements, caisse, contrôle de numérotation.
    board = admin.call("dashboard")["pilotage"]
    assert board["refunds"]["count"] == 1 and board["sales"]["tickets"] == 2 and board["open_sessions"] == 0
    assert board["numbering"] == {"ok": False, "missing": 1} and board["cash_gaps"]
    other = waiter.call("dashboard")
    assert not other or "numbering" not in (other.get("pilotage") or {})
    print("OK : facture A4 (numéro, mentions légales, TVA ventilée), vérification publique par QR sans donnée client, client facturé figé, "
          "facture remboursée signalée avec son avoir, factures et avoirs non modifiables en base, contrôle de numérotation (trou détecté), "
          "tableau de pilotage.")


if __name__ == "__main__":
    run()
