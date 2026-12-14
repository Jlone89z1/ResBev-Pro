"""Recette 1.1 à exécuter après recette.py sur la même base de test."""
import base64
import hashlib
import hmac
import os
import struct
import time
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from recette import API, PASSWORD


def totp(secret):
    key = base64.b32decode(secret)
    digest = hmac.new(key, struct.pack(">Q", int(time.time()) // 30), hashlib.sha1).digest()
    offset = digest[-1] & 15
    return f"{(struct.unpack('>I', digest[offset:offset+4])[0] & 0x7fffffff) % 1000000:06d}"


def run():
    admin = API()
    admin_email = os.getenv("RESBEV_TEST_EMAIL", "test@example.test")
    admin.login(admin_email, PASSWORD)
    waiter_email = "serveur@example.test"
    waiter = API()
    waiter.login(waiter_email, PASSWORD)
    admin.call("admin", {"action": "create_role", "code": "responsable", "label": "Responsable local"})
    admin.call("admin", {"action": "role", "role": "responsable", "permission": "stock", "enabled": "1"})
    user = next(u for u in admin.call("admin")["directory"] if u["email"] == waiter_email)
    admin.call("admin", {"action": "user_edit", "user_id": user["id"], "email": waiter_email,
                        "display_name": "Responsable Test", "role": "responsable"})
    waiter.call("auth/me", status=401)
    waiter.login(waiter_email, PASSWORD)
    assert waiter.call("auth/me")["user"]["display_name"] == "Responsable Test"
    waiter.call("inventory")
    waiter.call("accounting", status=403)

    alternate = API()
    alternate.login(waiter_email, PASSWORD)
    setup = waiter.call("auth/security", {"action": "enroll", "password": PASSWORD})
    assert setup["uri"].startswith("otpauth://totp/")
    otp = totp(setup["secret"])
    codes = waiter.call("auth/security", {"action": "confirm", "password": PASSWORD, "otp": otp})["recovery_codes"]
    assert len(set(codes)) == 8
    alternate.call("auth/me", status=401)
    assert alternate.call("auth/login", {"email": waiter_email, "password": PASSWORD})["mfa_required"]
    alternate.call("auth/login", {"email": waiter_email, "password": PASSWORD, "otp": otp}, status=401)
    login = {"email": waiter_email, "password": PASSWORD, "otp": codes[0]}
    assert alternate.call("auth/login", login)["csrf"]
    API().call("auth/login", login, status=401)
    sessions = waiter.call("auth/security")["sessions"]
    assert len(sessions) == 2
    waiter.call("auth/security", {"action": "revoke_others"})
    alternate.call("auth/me", status=401)

    stock = admin.call("stock")
    depot = stock["warehouses"][0]["id"]
    product = admin.call("pos")["offers"][0]["product_id"]
    cid = waiter.call("inventory", {"action": "create", "warehouse_id": depot, "product_id": product, "title": "Test ciblé"})["id"]
    assert waiter.call(f"inventory?id={cid}")["lines"][0]["expected"] is None
    waiter.call("inventory", {"action": "submit", "id": cid}, status=409)
    waiter.call("inventory", {"action": "count", "id": cid, "product_id": product, "counted": 10})
    waiter.call("inventory", {"action": "submit", "id": cid})
    waiter.call("inventory", {"action": "post", "id": cid}, status=403)
    admin.call("stock/movements", {"type": "receipt", "warehouse_id": depot, "product_id": product,
                                  "qty": 2, "cost": 1, "reference": "REPRISE"})
    admin.call("inventory", {"action": "post", "id": cid}, status=409)
    admin.call("inventory", {"action": "reopen", "id": cid})
    assert admin.call(f"inventory?id={cid}")["lines"][0]["counted"] is None
    # Lot D : l'ajustement est approuvé par un autre utilisateur que celui qui a compté et soumis.
    waiter.call("inventory", {"action": "count", "id": cid, "product_id": product, "counted": 20})
    waiter.call("inventory", {"action": "submit", "id": cid})
    admin.call("inventory", {"action": "post", "id": cid})
    assert any(m["reference"] == f"CAMP-{cid}" for m in admin.call("stock")["movements"])

    day = datetime.now(ZoneInfo("Africa/Kinshasa")).date()
    prior = day - timedelta(days=1)
    old = admin.call("accounting", {"action":"period","title":"Veille","starts_on":prior.isoformat(),"ends_on":prior.isoformat()})["id"]
    period = {"action":"period","title":"Période actuelle","starts_on":day.isoformat(),"ends_on":(day+timedelta(days=30)).isoformat()}
    admin.call("accounting", period)
    admin.call("accounting", period, status=409)
    move = {"action":"entry","journal":"AN","booked_on":prior.isoformat(),"label":"Solde initial",
            "lines":[{"account":"521","debit":150,"credit":0},{"account":"101","debit":0,"credit":150}]}
    first = admin.call("accounting", move)["id"]
    admin.call("accounting", {"action":"close","id":old})
    admin.call("accounting", move, status=409)
    admin.call("accounting", {**move,"booked_on":day.isoformat(),"lines":move["lines"][:1]}, status=422)
    admin.call("accounting", {"action":"reverse","id":first,"booked_on":day.isoformat(),"label":"Correction"})
    admin.call("accounting", {"action":"reverse","id":first,"booked_on":day.isoformat(),"label":"Doublon"}, status=409)
    supplier = admin.call("accounting")["suppliers"][0]
    payment = {"action":"settle_supplier","id":supplier["id"],"booked_on":day.isoformat(),"fund":"521","amount":1,"reference":"TRF-01"}
    admin.call("accounting", payment)
    admin.call("accounting", {**payment,"amount":9999}, status=409)
    expense = admin.call("master", {"table":"expenses","label":"Transport","category":"Logistique","amount":6,"incurred_on":day.isoformat()})["id"]
    exp = {"action":"book_expense","id":expense,"account":"62","booked_on":day.isoformat(),"fund":"521","reference":"DEP-01"}
    admin.call("accounting", exp)
    admin.call("accounting", exp, status=409)
    balance = admin.call("accounting?from="+prior.isoformat())
    assert round(sum(float(b["debit"])-float(b["credit"]) for b in balance["balances"]),2) == 0
    assert {"sale","cogs","purchase","stock","credit","expense","supplier"} <= {
        e["source"].split(":")[0] for e in balance["entries"] if e["source"]
    }
    print("OK : TOTP et codes de secours, révocation de sessions, rôles, campagne aveugle et conflits, comptabilité équilibrée, clôture, contrepassation, règlement et dépenses.")


if __name__ == "__main__":
    run()
