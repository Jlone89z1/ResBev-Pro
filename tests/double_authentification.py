"""Recette : double authentification exigée par utilisateur.
À exécuter sur une base de démonstration fraîche (après bin/setup.php et bin/demo.php), avec la clé MFA active."""
import os

from avance import totp
from recette import API, PASSWORD

EMAIL = "caisse-2fa@example.test"


def run():
    admin = API()
    admin.login(os.getenv("RESBEV_TEST_EMAIL", "test@example.test"), PASSWORD)
    account = lambda email: next(u for u in admin.call("users")["directory"] if u["email"] == email)

    # Par défaut, rien n'est exigé : l'activation reste un choix personnel.
    admin.call("admin", {"action": "user", "email": EMAIL, "password": PASSWORD, "role": "caissier"})
    user = account(EMAIL)
    assert not user["mfa_required"] and not user["mfa"]
    cashier = API()
    cashier.login(EMAIL, PASSWORD)
    assert cashier.call("auth/me")["user"]["mfa_setup_required"] is False
    cashier.call("admin", {"action": "mfa_policy", "user_id": user["id"], "required": "0"}, status=403)

    # L'obligation ne coupe pas la session en cours ; elle s'applique à la connexion suivante.
    admin.call("admin", {"action": "mfa_policy", "user_id": user["id"], "required": "2"}, status=422)
    admin.call("admin", {"action": "mfa_policy", "user_id": user["id"], "required": "1"})
    assert account(EMAIL)["mfa_required"]
    cashier.call("pos")
    cashier = API()
    cashier.login(EMAIL, PASSWORD)
    assert cashier.call("auth/me")["user"]["mfa_setup_required"] is True
    cashier.call("pos", status=403)
    cashier.call("orders", {}, status=403)

    # L'utilisateur active lui-même son application, puis retrouve l'accès sans se reconnecter.
    assert cashier.call("auth/security")["mfa_required"]
    setup = cashier.call("auth/security", {"action": "enroll", "password": PASSWORD})
    cashier.call("auth/security", {"action": "confirm", "password": PASSWORD, "otp": "abcdef"}, status=403)
    codes = cashier.call("auth/security", {"action": "confirm", "password": PASSWORD,
                                           "otp": totp(setup["secret"])})["recovery_codes"]
    assert len(codes) == 8
    assert cashier.call("auth/me")["user"]["mfa_setup_required"] is False
    cashier.call("pos")
    cashier.call("auth/security", {"action": "disable", "password": PASSWORD, "otp": totp(setup["secret"])}, status=409)

    # Connexion en deux étapes.
    again = API()
    assert again.call("auth/login", {"email": EMAIL, "password": PASSWORD}) == {"mfa_required": True}
    again.call("auth/me", status=401)
    again.call("auth/login", {"email": EMAIL, "password": PASSWORD, "otp": "0" * 20}, status=401)
    again.csrf = again.call("auth/login", {"email": EMAIL, "password": PASSWORD, "otp": codes[0]})["csrf"]
    again.call("pos")

    # Téléphone perdu : après réinitialisation, l'obligation impose une nouvelle activation.
    admin.call("admin", {"action": "reset_mfa", "user_id": user["id"]})
    again.call("pos", status=401)
    again = API()
    again.login(EMAIL, PASSWORD)
    assert again.call("auth/me")["user"]["mfa_setup_required"] is True
    # Lever l'obligation débloque aussitôt.
    admin.call("admin", {"action": "mfa_policy", "user_id": user["id"], "required": "0"})
    again.call("pos")

    # Obligation posée dès la création du compte.
    admin.call("admin", {"action": "user", "email": "bar-2fa@example.test", "password": PASSWORD, "role": "barman",
                         "mfa_required": "1"})
    barman = API()
    barman.login("bar-2fa@example.test", PASSWORD)
    assert barman.call("auth/me")["user"]["mfa_setup_required"] is True
    barman.call("bar", status=403)

    assert admin.call("audit?action=admin.mfa_policy")["total"] == 2
    print("OK : double authentification exigée par utilisateur, session en cours préservée, activation, connexion en "
          "deux étapes, désactivation refusée, réinitialisation, levée de l'obligation, audit.")


if __name__ == "__main__":
    run()
