"""Recette Phase 3 lot A (socle) : entreprises isolées, rôle par établissement, PIN et verrouillage,
MFA obligatoire, fiche entreprise et journal d'audit filtré.
À exécuter sur une base de démonstration fraîche (après bin/setup.php et bin/demo.php), avec la clé MFA active."""
import os
import subprocess
import time
from pathlib import Path

from avance import totp
from recette import API, PASSWORD

ROOT = Path(__file__).resolve().parent.parent


def new_company(name, email, site):
    env = {**os.environ, "RESBEV_ADMIN_PASSWORD": PASSWORD}
    out = subprocess.run(["php", str(ROOT / "bin/company.php"), name, email, site], env=env,
                         capture_output=True, text=True, check=True).stdout
    return int(out.split("établissement ")[1].rstrip(".\n"))


def run():
    admin = API()
    admin.login(os.getenv("RESBEV_TEST_EMAIL", "test@example.test"), PASSWORD)
    me = admin.call("auth/me")
    assert me["user"]["company_id"] == 1 and me["site_access"]["1"]["role"] == "admin"

    # Scénario 15 : une entreprise ne voit ni les établissements, ni les comptes, ni le catalogue d'une autre.
    other_site = new_company("Hôtel Témoin", "admin-b@example.test", "Lubumbashi • Centre")
    other = API()
    other.login("admin-b@example.test", PASSWORD)
    other_me = other.call("auth/me", site=other_site)
    assert [s["id"] for s in other_me["sites"]] == [other_site]
    other.call("pos", site=1, status=403)
    admin.call("pos", site=other_site, status=403)
    assert other.call("catalog", site=other_site)["products"] == []
    demo_products = admin.call("catalog")["products"]
    beer = next(p for p in demo_products if p["sku"] == "DEMO-BIERE")
    other.call("master", {"table": "offers", "product_id": beer["id"], "label": "Vol", "factor": 1, "price_cdf": 100,
                          "tax_pct": 0, "active": "1"}, site=other_site, status=404)
    same_sku = other.call("master", {"table": "products", "sku": "DEMO-BIERE", "name": "Bière B", "category": "Boissons",
                                     "base_unit": "bouteille", "station": "bar", "min_stock": 0, "lead_days": 3,
                                     "active": "1"}, site=other_site)
    assert same_sku["id"] != beer["id"]
    assert "Bière B" not in [p["name"] for p in admin.call("catalog")["products"]]
    directory = admin.call("users")["directory"]
    assert "admin-b@example.test" not in [u["email"] for u in directory]
    admin.call("admin", {"action": "user", "email": "caisse@example.test", "password": PASSWORD, "role": "caissier"})
    cashier_id = next(u["id"] for u in admin.call("users")["directory"] if u["email"] == "caisse@example.test")
    other.call("admin", {"action": "user_status", "user_id": cashier_id, "active": "0"}, site=other_site, status=404)
    other.call("admin", {"action": "role", "role": "caissier", "permission": "reports", "enabled": "1"}, site=other_site)
    roles_a = admin.call("roles")["roles"]
    assert {"role": "caissier", "permission": "reports"} not in roles_a
    other.call("admin", {"action": "user", "email": "caisse@example.test", "password": PASSWORD, "role": "caissier"},
               site=other_site, status=409)

    # Rôle par établissement : caissier sur le site 1, gérant sur un deuxième site de la même entreprise.
    admin.call("admin", {"action": "site", "name": "Kinshasa • Gombe"})
    second = next(s["id"] for s in admin.call("auth/me")["sites"] if s["name"] == "Kinshasa • Gombe")
    admin.call("admin", {"action": "assign", "user_id": cashier_id}, site=second)
    admin.call("admin", {"action": "site_role", "user_id": cashier_id, "role": "gerant"}, site=second)
    admin.call("admin", {"action": "site_role", "user_id": cashier_id, "role": "admin"}, site=second, status=422)
    cashier = API()
    cashier.login("caisse@example.test", PASSWORD)
    access = cashier.call("auth/me")["site_access"]
    assert access["1"]["role"] == "caissier" and access[str(second)]["role"] == "gerant"
    cashier.call("settings", site=1, status=403)
    cashier.call("settings", site=second)
    admin.call("admin", {"action": "site_role", "user_id": cashier_id, "role": ""}, site=second)
    cashier.call("settings", site=second, status=403)
    admin.call("admin", {"action": "delete_role", "code": "gerant"}, status=409)

    # PIN et verrouillage du poste : le verrou est tenu par le serveur, 5 erreurs ferment la session.
    cashier.call("auth/security", {"action": "pin", "password": PASSWORD, "pin": "1234"}, status=422)
    cashier.call("auth/security", {"action": "pin", "password": "mauvais-mot-de-passe", "pin": "4826"}, status=403)
    cashier.call("auth/security", {"action": "pin", "password": PASSWORD, "pin": "4826"})
    assert cashier.call("auth/security")["pin"] in (1, True)
    cashier.call("auth/lock", {})
    assert cashier.call("auth/me")["locked"] is True
    cashier.call("pos", status=423)
    cashier.call("auth/unlock", {"pin": "0000"}, status=403)
    cashier.call("auth/unlock", {"pin": "4826"})
    cashier.call("pos")
    cashier.call("auth/lock", {})
    for _ in range(4):
        cashier.call("auth/unlock", {"pin": "1111"}, status=403)
    cashier.call("auth/unlock", {"pin": "1111"}, status=401)
    cashier.call("auth/me", status=401)
    audit = admin.call("audit?action=auth.pin_lockout")
    assert audit["total"] == 1 and audit["audit"][0]["email"] == "caisse@example.test"
    cashier.login("caisse@example.test", PASSWORD)
    cashier.call("auth/lock", {})
    cashier.call("auth/unlock", {"pin": "4826"})

    # Fiche entreprise et MFA obligatoire pour les administrateurs.
    sheet = admin.call("company")["company"]
    fields = {k: sheet[k] for k in ("name", "legal_name", "rccm", "id_nat", "nif", "address", "phone", "email")}
    fields.update(legal_name="ResBev Démo SARL", rccm="CD/KIN/RCCM/24-B-00001", nif="A1234567B")
    admin.call("admin", {"action": "company", **fields, "mfa_required_admin": "1",
                         "settings_revision": str(sheet["settings_revision"])}, status=409)
    setup = admin.call("auth/security", {"action": "enroll", "password": PASSWORD})
    admin.call("auth/security", {"action": "confirm", "password": PASSWORD, "otp": totp(setup["secret"])})
    admin2 = API()
    while True:
        try:
            admin2.csrf = admin2.call("auth/login", {"email": "test@example.test", "password": PASSWORD,
                                                     "otp": totp(setup["secret"])})["csrf"]
            break
        except AssertionError:
            time.sleep(31)
    admin2.call("admin", {"action": "company", **fields, "mfa_required_admin": "1",
                          "settings_revision": str(sheet["settings_revision"])})
    admin2.call("admin", {"action": "company", **fields, "mfa_required_admin": "1",
                          "settings_revision": str(sheet["settings_revision"])}, status=409)
    saved = admin2.call("company")["company"]
    assert saved["legal_name"] == "ResBev Démo SARL" and saved["mfa_required_admin"] in (1, True)
    admin2.call("auth/security", {"action": "disable", "password": PASSWORD, "otp": totp(setup["secret"])}, status=409)
    # Un autre administrateur sans MFA est bloqué hors de son profil.
    admin2.call("admin", {"action": "user", "email": "admin-sans-mfa@example.test", "password": PASSWORD, "role": "gerant"})
    subprocess.run(["mysql", "resbev_pro", "-e", "UPDATE users SET role='admin' WHERE email='admin-sans-mfa@example.test'"], check=True)
    bare = API()
    bare.login("admin-sans-mfa@example.test", PASSWORD)
    assert bare.call("auth/me")["user"]["mfa_setup_required"] is True
    bare.call("dashboard", status=403)
    bare.call("auth/security")

    # Journal d'audit filtré et paginé côté serveur.
    page = admin2.call("audit?action=company.save&page_size=10")
    assert page["total"] == 1 and page["audit"][0]["action"] == "company.save"
    assert "company.save" in page["actions"]
    assert admin2.call("audit?q=gerant", site=second)["total"] >= 1 and admin2.call("audit?q=gerant")["total"] == 0
    assert other.call("audit", site=other_site)["total"] >= 1
    assert all(r["action"] != "company.save" for r in other.call("audit", site=other_site)["audit"])
    print("OK : entreprises isolées (scénario 15), catalogue et rôles par entreprise, rôle par établissement, PIN et "
          "verrouillage serveur, blocage après 5 erreurs, fiche entreprise, MFA obligatoire, audit filtré.")


if __name__ == "__main__":
    run()
