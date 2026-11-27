"""Recette sur base de démonstration fraîche. Ce test écrit des données."""
import http.cookiejar
import json
import os
import urllib.error
import urllib.request
import uuid
from datetime import date

BASE = os.getenv("RESBEV_URL", "http://127.0.0.1:8080").rstrip("/") + "/api.php/v1/"
PASSWORD = os.environ["RESBEV_TEST_PASSWORD"]


class API:
    def __init__(self):
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.csrf = ""

    def call(self, path, data=None, *, status=200, key=None, site=1):
        headers = {"X-Site-Id": str(site), "Accept": "application/json"}
        if data is not None:
            headers.update({"Content-Type": "application/json", "X-CSRF-Token": self.csrf,
                            "Idempotency-Key": key or str(uuid.uuid4())})
        request = urllib.request.Request(BASE + path, None if data is None else json.dumps(data).encode(), headers)
        try:
            with self.opener.open(request, timeout=12) as response:
                body = json.load(response)
                actual = response.status
        except urllib.error.HTTPError as error:
            actual = error.code
            body = json.load(error)
        assert actual == status, (path, status, actual, body)
        return body.get("data", body)

    def login(self, email, password):
        self.csrf = self.call("auth/login", {"email": email, "password": password})["csrf"]


def run():
    admin = API()
    admin.call("pos", status=401)
    admin.login(os.getenv("RESBEV_TEST_EMAIL", "test@example.test"), PASSWORD)
    info = admin.call("auth/me")
    assert info["user"]["role"] == "admin"
    for screen in ("dashboard", "catalog", "stock", "purchase", "pos", "bar", "kitchen", "cash", "office", "admin", "smart", "reports"):
        assert admin.call(screen) is not None
    assert len(API().call("public/menu?site=1")["offers"]) == 4

    pos = admin.call("pos")
    offers = {p["sku"]: p for p in pos["offers"]}
    water = offers["DEMO-EAU"]
    meal = offers["DEMO-PLAT"]
    beer = offers["DEMO-BIERE"]
    warehouse = pos["warehouses"][0]["id"]
    customer = pos["customers"][0]["id"]
    supplier = admin.call("purchase")["suppliers"][0]["id"]

    po = admin.call("purchase", {"action": "create", "supplier_id": supplier, "warehouse_id": warehouse,
                                 "lines": [{"product_id": beer["product_id"], "qty": 4, "cost": 1.2}]})["id"]
    admin.call("purchase", {"action": "approve", "id": po})
    line = next(l for l in admin.call("purchase")["lines"] if int(l["purchase_id"]) == po)
    for amount, expected in ((1, "partial"), (3, "received")):
        result = admin.call("purchase", {"action": "receive", "id": po, "line_id": line["id"], "qty": amount, "lot": "RECU",
                                 "expires_on": "2099-12-31"})
        br = admin.call(f"purchase/receipt?id={result['receipt_id']}")
        assert br["lot"] == "RECU" and float(br["qty"]) == amount
        assert next(r for r in admin.call("purchase")["orders"] if int(r["id"]) == po)["status"] == expected

    receipt = {"type": "receipt", "warehouse_id": warehouse, "product_id": water["product_id"],
               "qty": 50, "cost": 0.02, "lot": "FEFO", "expires_on": date.today().isoformat(), "reference": "REC-FEFO"}
    admin.call("stock/movements", receipt)
    count = admin.call("stock/movements", {"type": "count", "warehouse_id": warehouse,
                       "product_id": water["product_id"], "qty": 1800, "reference": "COMPTAGE"})["id"]
    order = {"warehouse_id": warehouse, "channel": "counter", "customer_id": customer,
             "lines": [{"offer_id": water["id"], "quantity": 1, "expected_price_cdf": "4200"},
                       {"offer_id": meal["id"], "quantity": 1, "expected_price_cdf": "26600"}]}
    key = str(uuid.uuid4())
    created = admin.call("orders", order, key=key)
    assert created["total_cdf"] == 30800
    assert admin.call("orders", order, key=key) == created
    admin.call("orders", {**order, "channel": "takeout"}, key=key, status=409)
    assert admin.call("stock/validate", {"id": count})["status"] == "stale"
    assert not any(b["lot"] == "FEFO" for b in admin.call("stock")["batches"])
    assert next(r for r in admin.call("stock")["levels"] if r["name"] == water["name"])["qty"] == "1750.000"

    other = admin.call("orders", {**order, "lines": [{"offer_id": beer["id"], "quantity": 1, "expected_price_cdf": 9800}]})["id"]
    admin.call("orders/cancel", {"id": other, "reason": "Erreur de saisie"})
    assert next(r for r in admin.call("stock")["levels"] if r["name"] == beer["name"])["qty"] == "13.000"
    ticket = next(r for r in admin.call("kitchen")["tickets"] if int(r["order_id"]) == created["id"])
    admin.call("tickets", {"id": ticket["id"], "state": "ready"}, status=409)
    for state in ("preparing", "ready", "served"):
        admin.call("tickets", {"id": ticket["id"], "state": state})

    admin.call("rates", {"currency": "CDF", "rate": 3000, "day": date.today().isoformat()})
    cash = admin.call("cash", {"action": "open", "usd": 5, "cdf": 2000, "eur": 0})["id"]
    admin.call("payments", {"order_id": created["id"], "lines": [{"method": "cash", "currency": "USD", "amount": 10}]}, status=422)
    pay = admin.call("payments", {"order_id": created["id"], "lines": [
        {"method": "cash", "currency": "CDF", "amount": 16800},
        {"method": "credit", "currency": "CDF", "amount": 14000}]})
    assert int(pay["number"]) == 1
    ticket_data = admin.call(f"invoice?id={created['id']}")
    assert sum(line["line_total"] for line in ticket_data["lines"]) == 30800
    assert all(float(line["rate"]) == 2800 for line in ticket_data["payments"])
    assert len(ticket_data["payments"]) == 2
    admin.call("credit/settle", {"customer_id": customer, "method": "cash", "currency": "USD", "amount": 5})
    admin.call("cash", {"action": "close", "usd": 10, "cdf": 18800, "eur": 0})
    assert all(float(r["difference"]) == 0 for r in admin.call("cash")["balances"] if int(r["session_id"]) == cash)
    assert float(admin.call("dashboard")["totals"]["today"]) == 11
    assert admin.call("reports")["products"][0]["abc"] == "A"
    archive = next(f for f in admin.call("catalog")["offers"] if f["id"] == beer["id"])
    admin.call("master", {**archive, "table": "offers", "active": "0"})
    assert len(API().call("public/menu?site=1")["offers"]) == 3
    admin.call("master", {**archive, "table": "offers", "active": "1"})
    assert len(API().call("public/menu?site=1")["offers"]) == 4
    assert admin.call("smart")["suppliers"]

    second = admin.call("admin", {"action": "site", "name": "Point de vente secondaire"})["id"]
    admin.call("invoice?id=" + str(created["id"]), site=second, status=404)
    admin.call("admin", {"action": "user", "email": "serveur@example.test", "password": PASSWORD, "role": "serveur"})
    waiter = API()
    waiter.login("serveur@example.test", PASSWORD)
    waiter.call("pos")
    waiter.call("cash", status=403)
    waiter.call("pos", site=second, status=403)
    waiter.call("orders/cancel", {"id": created["id"], "reason": "Test RBAC"}, status=403)
    print("OK : catalogue, achats partiels, FEFO, inventaire, idempotence, annulation, KDS, paiements mixtes, crédit, clôture, rapports, RBAC, isolation des sites.")


if __name__ == "__main__":
    run()
