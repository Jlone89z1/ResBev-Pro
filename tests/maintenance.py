"""Test destructif réservé à la base jetable resbev_test."""
from datetime import date, timedelta

from recette import API, PASSWORD


def run():
    operator = API()
    operator.login("test@example.test", PASSWORD)
    assert operator.call("auth/me")["user"]["is_super_admin"] is True
    assert operator.call("maintenance")["connection"]["name"] == "resbev_test"

    admin = API()
    admin.login("admin-second@example.test", PASSWORD)
    assert admin.call("auth/me")["user"]["is_super_admin"] is False
    for route in ("fiscal", "maintenance", "maintenance/download?id=1"):
        admin.call(route, status=403)
    admin.call("maintenance", {"action": "purge"}, status=403)

    first = date.today() - timedelta(days=30)
    second = first + timedelta(days=1)
    for day in (first, second):
        operator.call("accounting", {"action": "period", "title": "Exercice test " + str(day),
                                     "starts_on": str(day), "ends_on": str(day)})
    dates = {"starts_on": str(first), "ends_on": str(second)}
    preview = operator.call("fiscal", {**dates, "action": "preview"})
    assert preview["period_count"] == 2
    close = {**dates, "action": "close", "password": PASSWORD, "confirmation": "CLOTURER",
             "preview_key": preview["preview_key"]}
    operator.call("fiscal", {**close, "preview_key": "bad"}, status=409)
    operator.call("fiscal", close)
    assert any(row["starts_on"] == str(first) for row in operator.call("fiscal")["closures"])
    operator.call("fiscal", close, status=409)
    operator.call("accounting", {"action": "entry", "journal": "OD", "booked_on": str(first),
                                  "label": "Période verrouillée", "lines": [
                                      {"account": "57", "debit": 1, "credit": 0},
                                      {"account": "101", "debit": 0, "credit": 1},
                                  ]}, status=409)

    lots = operator.call("lots?paged=1&page_size=10")
    assert len(lots["lots"]) <= 10 and lots["total"] >= len(lots["lots"])
    assert operator.call("lots?paged=1&page=999&page_size=10")["page"] == max(1, (lots["total"] + 9) // 10)
    operator.call("lots?paged=1&page_size=9", status=422)

    # Tests earlier in the suite leave a cashier open.
    if any(row.get("closed_at") is None for row in operator.call("cash")["sessions"]):
        operator.call("cash", {"action": "close", "usd": 0, "cdf": 0, "eur": 0, "note": "Clôture de fin de recette"})
    before = operator.call("pos")["orders"]
    assert before
    backup = operator.call("maintenance", {"action": "backup", "confirmation": "SAUVEGARDER",
                                          "password": PASSWORD})["backup_id"]
    envelope = operator.call(f"maintenance/download?id={backup}")
    restore = {"action": "restore", "confirmation": "RESTAURER", "password": PASSWORD, **envelope}
    operator.call("maintenance", {**restore, "signature": "0" * 64}, status=422)
    purge = {"action": "purge", "confirmation": "VIDER", "password": PASSWORD}
    operator.call("maintenance", {**purge, "password": "incorrect"}, status=403)
    catalog_size = len(operator.call("catalog")["products"])
    operator.call("maintenance", purge)
    assert not operator.call("pos")["orders"]
    assert len(operator.call("catalog")["products"]) == catalog_size
    operator.call("maintenance", restore)
    assert operator.call("pos")["orders"] == before
    assert len(operator.call("catalog")["products"]) == catalog_size
    assert len(operator.call("maintenance")["backups"]) >= 3
    print("OK : SuperAdmin, exercice, pagination, sauvegarde, purge et restauration en base jetable.")


if __name__ == "__main__":
    run()
