"""Vérifie les préférences par compte et le cloisonnement du profil."""
import os
from recette import API, PASSWORD


def run():
    admin = API()
    admin.login(os.getenv("RESBEV_TEST_EMAIL", "test@example.test"), PASSWORD)
    sites = admin.call("auth/me")["sites"]
    other_site = next(site["id"] for site in sites if str(site["id"]) != "1")
    assert admin.call("auth/activity")["operations"]
    cases = {
        "gerant": {"pos": 200, "cash": 200, "stock": 200, "settings": 200},
        "caissier": {"pos": 200, "cash": 200, "stock": 403, "settings": 403},
        "serveur": {"pos": 200, "cash": 403, "stock": 403, "settings": 403},
        "magasinier": {"pos": 403, "cash": 403, "stock": 200, "settings": 403},
    }

    for role, routes in cases.items():
        email = f"profil-{role}@example.test"
        admin.call("admin", {"action": "user", "email": email, "password": PASSWORD, "role": role})
        account = API()
        account.login(email, PASSWORD)
        assert account.call("auth/me")["preferences"]["theme"] is None
        for path, status in routes.items():
            account.call(path, status=status)
        account.call("auth/activity", site=other_site, status=403)
        activity = account.call("auth/activity")
        assert len(activity["connections"]) == 1 and activity["operations"] == []
        values = {"action": "preferences", "theme": "dark", "preferred_site_id": 1}
        account.call("auth/security", {**values, "preferred_site_id": other_site}, status=403)
        account.call("auth/security", {**values, "theme": "invalid"}, status=422)
        account.call("auth/security", values)
        new_session = API()
        new_session.login(email, PASSWORD)
        saved = new_session.call("auth/me")["preferences"]
        assert saved["theme"] == "dark" and str(saved["preferred_site_id"]) == "1"
        account.call("auth/security", {"action": "revoke_others"})
        new_session.call("auth/me", status=401)

    assert admin.call("auth/me")["preferences"]["theme"] is None
    print("OK : profil, accès des cinq rôles, préférences et activité cloisonnées.")


if __name__ == "__main__":
    run()
