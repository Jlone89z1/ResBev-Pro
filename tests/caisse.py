"""Recette Phase 3 lot E (caisse et POS) : scénarios 2, 6, 7, 10, 16 et 18, plus la relance idempotente d'une vente.
À exécuter sur une base de démonstration fraîche (après bin/setup.php et bin/demo.php)."""
import os
import subprocess
import threading
import uuid
from datetime import datetime, timedelta, timezone

from recette import API, PASSWORD


def level(api, name, place):
    return next((float(r["qty"]) for r in api.call("stock")["levels"] if r["name"] == name and r["warehouse"] == place), 0.0)


def run():
    admin = API()
    admin.login(os.getenv("RESBEV_TEST_EMAIL", "test@example.test"), PASSWORD)
    for email, role in (("caisse1@example.test", "caissier"), ("caisse2@example.test", "caissier"), ("chef@example.test", "gerant")):
        admin.call("admin", {"action": "user", "email": email, "password": PASSWORD, "role": role})
    cashier, other, manager = API(), API(), API()
    cashier.login("caisse1@example.test", PASSWORD)
    other.login("caisse2@example.test", PASSWORD)
    manager.login("chef@example.test", PASSWORD)
    manager.call("auth/security", {"action": "pin", "password": PASSWORD, "pin": "4826"})

    depot = next(w for w in admin.call("depot")["warehouses"] if w["kind"] == "depot")
    base = {"table": "products", "category": "Bières", "station": "bar", "min_stock": 0, "lead_days": 3, "active": "1"}
    beer = admin.call("master", {**base, "name": "Tembo 65 cl", "base_unit": "bouteille", "initial_price_cdf": "3000",
                                 "initial_format": "Bouteille", "initial_tax_pct": "0"})["id"]
    admin.call("stock/movements", {"type": "receipt", "warehouse_id": depot["id"], "product_id": beer, "qty": 240, "cost": 0.5, "reference": "STOCK"})
    offer = next(o for o in cashier.call("pos")["offers"] if o["product_id"] == beer)
    rate = float(cashier.call("pos")["cdf_rate"])

    def sale(api, qty, key=None):
        return api.call("orders", {"warehouse_id": depot["id"], "channel": "counter",
                                   "lines": [{"offer_id": offer["id"], "quantity": qty, "expected_price_cdf": offer["current_price_cdf"]}]}, key=key)

    for api in (cashier, other):
        api.call("cash", {"action": "open", "usd": 0, "cdf": 10000, "eur": 0})

    # Scénario 2 : vente de 5 bouteilles, ticket numéroté, paiement lié à la vente ; relance idempotente.
    key = str(uuid.uuid4())
    order = sale(cashier, 5, key)
    assert sale(cashier, 5, key) == order and level(admin, "Tembo 65 cl", depot["name"]) == 235
    total = float(order["total_cdf"])
    assert total == 15000
    paid = cashier.call("payments", {"order_id": order["id"], "lines": [{"method": "cash", "currency": "CDF", "amount": total}]})
    ticket = cashier.call(f"invoice?id={order['id']}")
    assert paid["number"] >= 1 and len(ticket["payments"]) == 1 and int(ticket["payments"][0]["order_id"]) == order["id"]
    orders = {o["id"]: o for o in admin.call("pos")["orders"]}
    assert orders[order["id"]]["status"] == "paid"

    # Scénario 18 : journée commerciale. Une vente à 1 h 30 appartient à la veille (bascule à 6 h).
    day = lambda at, cutoff: subprocess.run(["php", "-r", f"require 'api/bootstrap.php'; require 'api/cash.php'; echo businessDay('{at}',{cutoff});"],
                                            capture_output=True, text=True, cwd=os.path.join(os.path.dirname(__file__), "..")).stdout
    assert day("2026-12-15 01:30:00", 6) == "2026-12-14" and day("2026-12-15 06:00:00", 6) == "2026-12-15" and day("2026-12-15 01:30:00", 0) == "2026-12-15"
    kinshasa = datetime.now(timezone(timedelta(hours=1)))
    expected_day = (kinshasa - timedelta(hours=6)).date().isoformat()
    assert orders[order["id"]]["business_day"] == expected_day
    assert cashier.call("cash/report")["business_day"] == expected_day

    # Scénario 7 : paiement mixte CDF et USD au taux du jour, taux figé, monnaie rendue en CDF.
    order = sale(cashier, 4)                                   # 12 000 CDF
    usd = 3.0
    cdf_part = 12000 - round(usd * rate) + 1000                # le client donne 1 000 CDF de trop
    paid = cashier.call("payments", {"order_id": order["id"], "lines": [
        {"method": "cash", "currency": "USD", "amount": usd}, {"method": "cash", "currency": "CDF", "amount": cdf_part}]})
    assert paid["change_cdf"] == 1000
    lines = cashier.call(f"invoice?id={order['id']}")["payments"]
    assert all(float(l["rate"]) == rate for l in lines)
    change = next(l for l in lines if l.get("kind") == "change")
    assert float(change["amount"]) == -1000 and change["currency"] == "CDF"
    assert round(sum(float(l["base_amount"]) for l in lines), 2) == round(12000 / rate, 2)
    short = sale(cashier, 1)
    cashier.call("payments", {"order_id": short["id"], "lines": [{"method": "cash", "currency": "USD", "amount": 0.5}]}, status=422)
    cashier.call("payments", {"order_id": short["id"], "lines": [{"method": "card", "currency": "CDF", "amount": 4000, "reference": "CB"}]}, status=422)
    cashier.call("payments", {"order_id": short["id"], "lines": [{"method": "mpesa", "currency": "CDF", "amount": 3000, "reference": "MP-77"}]})

    # Scénario 6 : annulation autorisée d'une vente payée. La vente reste, mouvement inverse, approbateur et motif audités.
    refund = {"id": order["id"], "reason": "Erreur de commande client", "restock": "1"}
    cashier.call("orders/refund", refund, status=403)                                   # pas d'approbation
    cashier.call("orders/refund", {**refund, "approver_email": "chef@example.test", "approver_pin": "1111"}, status=403)
    cashier.call("orders/refund", {**refund, "approver_email": "caisse2@example.test", "approver_pin": "4826"}, status=403)
    before = level(admin, "Tembo 65 cl", depot["name"])
    done = cashier.call("orders/refund", {**refund, "approver_email": "chef@example.test", "approver_pin": "4826"})
    assert done["credit_note"] >= 1 and level(admin, "Tembo 65 cl", depot["name"]) == before + 4
    kept = next(o for o in admin.call("pos")["orders"] if o["id"] == order["id"])
    assert kept["status"] == "refunded" and kept["refund_reason"] == "Erreur de commande client"
    assert kept["refund_approved_by"] and kept["refunded_by"] and kept["refund_approved_by"] != kept["refunded_by"]
    ledger = admin.call(f"stock/ledger?reason=refund&product_id={beer}")["rows"]
    assert len(ledger) == 1 and float(ledger[0]["delta"]) == 4
    trail = admin.call("audit?action=order.refund")["audit"]
    entry = next(r for r in trail if str(r["entity"]) == str(order["id"]))
    assert "Erreur de commande client" in str(entry["payload"]) and "approver" in str(entry["payload"])
    cashier.call("orders/refund", {**refund, "approver_email": "chef@example.test", "approver_pin": "4826"}, status=409)

    # Scénario 16 : deux caisses vendent la dernière unité en même temps (stock négatif interdit).
    profile = admin.call("settings")["profile"]
    admin.call("settings", {**{k: ("" if v is None else str(v)) for k, v in profile.items()}, "allow_negative": "0"})
    last = admin.call("master", {**base, "name": "Dernière bouteille", "base_unit": "bouteille", "initial_price_cdf": "5000",
                                 "initial_format": "Bouteille", "initial_tax_pct": "0"})["id"]
    admin.call("stock/movements", {"type": "receipt", "warehouse_id": depot["id"], "product_id": last, "qty": 1, "cost": 1, "reference": "UNE"})
    unit = next(o for o in cashier.call("pos")["offers"] if o["product_id"] == last)
    results = []

    def buy(api):
        try:
            api.call("orders", {"warehouse_id": depot["id"], "channel": "counter",
                                "lines": [{"offer_id": unit["id"], "quantity": 1, "expected_price_cdf": unit["current_price_cdf"]}]})
            results.append("ok")
        except AssertionError as error:
            results.append(str(error))
    threads = [threading.Thread(target=buy, args=(api,)) for api in (cashier, other)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert results.count("ok") == 1 and any("409" in r and "insuffisant" in r for r in results), results
    assert level(admin, "Dernière bouteille", depot["name"]) == 0

    # Scénario 10 : clôture avec écart. Écart par mode de paiement, justification obligatoire, session verrouillée.
    report = cashier.call("cash/report")
    assert report["type"] == "X"
    expected_cdf = next(float(b["expected"]) for b in report["balances"] if b["currency"] == "CDF")
    assert expected_cdf == 10000 + 15000  # la vente mixte remboursée rend exactement ce qu’elle avait laissé en caisse
    counts = {"CDF": {"20000": 0, "10000": 1, "5000": 3}, "USD": {"1": 0}, "EUR": {}}
    close = {"action": "close", "counts": counts, "declared": {"mpesa|CDF": 2500}}
    cashier.call("cash", close, status=422)                                             # écarts sans justification
    z = cashier.call("cash", {**close, "note": "500 CDF manquants côté M-Pesa, billet de 5000 contrôlé"})["z_number"]
    zr = cashier.call("cash/report?id=" + str(report["session_id"]))
    assert zr["type"] == "Z" and zr["z_number"] == z and zr["note"].startswith("500 CDF")
    cdf = next(b for b in zr["balances"] if b["currency"] == "CDF")
    usd_balance = next(b for b in zr["balances"] if b["currency"] == "USD")
    assert float(cdf["counted"]) == 25000 and float(cdf["difference"]) == 25000 - expected_cdf
    assert float(usd_balance["difference"]) == 0  # 3 USD encaissés puis rendus par le remboursement
    mpesa = next(m for m in zr["methods"] if m["method"] == "mpesa")
    assert float(mpesa["expected"]) == 3000 and float(mpesa["difference"]) == -500
    assert any(c["denomination"] in ("5000.00", 5000, "5000") and int(c["qty"]) == 3 for c in zr["counts"])
    late = sale(cashier, 1)
    cashier.call("payments", {"order_id": late["id"], "lines": [{"method": "cash", "currency": "CDF", "amount": 3000}]}, status=409)
    other.call("cash/report?id=" + str(report["session_id"]), status=403)                 # le rapport d'un autre caissier
    assert manager.call("cash/report?id=" + str(report["session_id"]))["z_number"] == z
    z2 = other.call("cash", {"action": "close", "counts": {"CDF": {"10000": 1}, "USD": {}, "EUR": {}}})["z_number"]
    assert z2 == z + 1
    print("OK : scénarios 2 (vente, ticket, paiement lié), 18 (journée commerciale), 7 (CDF + USD, taux figé, monnaie), "
          "6 (remboursement approuvé par PIN, avoir, stock rétabli), 16 (dernière unité), 10 (clôture par coupure, écart par mode, "
          "justification, Z numéroté, caisse verrouillée), idempotence.")


if __name__ == "__main__":
    run()
