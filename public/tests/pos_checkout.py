"""Recette du POS avec la base de démonstration déjà utilisée par la suite."""
import os
from datetime import date
import uuid
from recette import API, PASSWORD


def run():
    api = API()
    api.login(os.getenv("RESBEV_TEST_EMAIL", "test@example.test"), PASSWORD)
    pos = api.call("pos")
    meal = next(o for o in pos["offers"] if o["sku"] == "DEMO-PLAT")
    warehouse = next(w for w in pos["warehouses"] if w["kind"] == "depot")
    total = round(float(meal["current_price_cdf"]) * (1 + float(meal["tax_pct"]) / 100), 2)
    payload = dict(warehouse_id=warehouse["id"], channel="counter", method="cash",
                   expected_total_cdf=total, received_cdf=total+500,
                   lines=[dict(offer_id=meal["id"], quantity=1, expected_price_cdf=meal["current_price_cdf"])])
    before = len(pos["orders"])
    api.call("checkout", {**payload,"received_cdf":0}, status=422)
    assert len(api.call("pos")["orders"]) == before
    api.call("checkout", {**payload,"expected_total_cdf":total+1}, status=409)
    assert len(api.call("pos")["orders"]) == before
    key = str(uuid.uuid4())
    paid = api.call("checkout", payload, key=key)
    assert paid["change_cdf"] == 500
    assert api.call("checkout", payload, key=key) == paid
    result = api.call("invoice?id="+str(paid["id"]))
    assert float(result["payments"][0]["amount"]) == total
    assert len(api.call("pos")["orders"]) == before+1
    assert api.call("checkout/status?key="+key)["result"] == paid
    assert api.call("checkout/status?key="+str(uuid.uuid4()))["result"] is None
    rate = float(pos["cdf_rate"])
    due_usd = round(total/rate, 2)
    usd_payload = {**payload, "currency":"USD", "expected_rate":rate, "received_usd":due_usd+2}
    api.call("checkout", {**usd_payload, "expected_rate":rate+1}, status=409)
    usd_paid = api.call("checkout", usd_payload)
    assert usd_paid["change_usd"] == 2
    api.call("rates", {"currency":"CDF", "rate":rate+100,"day":date.today().isoformat()})
    historical = api.call("invoice?id="+str(usd_paid["id"]))
    assert float(historical["invoice"]["cdf_rate"]) == rate
    assert historical["payments"][0]["currency"] == "USD"
    assert float(historical["payments"][0]["amount"]) == due_usd
    api.call("rates", {"currency":"CDF", "rate":rate,"day":date.today().isoformat()})
    mobile = {**payload, "currency":"CDF", "method":"mpesa", "reference":"TEST-MPESA-01"}
    api.call("checkout", mobile, status=422)
    mobile_paid = api.call("checkout", {**mobile, "payment_confirmed":True})
    mobile_ticket = api.call("invoice?id="+str(mobile_paid["id"]))
    assert mobile_ticket["payments"][0]["reference"] == "TEST-MPESA-01"
    assert len(api.call("pos")["orders"]) == before+3
    print("OK : encaissement POS atomique, monnaie CDF, ticket, relance idempotente.")


if __name__ == "__main__":
    run()
