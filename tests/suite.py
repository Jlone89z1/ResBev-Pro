"""Vérifie les nouveaux menus et leur périmètre."""
import os
from recette import API, PASSWORD

admin = API()
admin.login(os.getenv("RESBEV_TEST_EMAIL", "test@example.test"), PASSWORD)
for route, key in [
    ("lots","lots"), ("expiry","lots"), ("clients","customers"), ("locations","warehouses"),
    ("invoices","invoices"), ("users","users"), ("roles","roles"), ("audit","audit"), ("exports","products"),
]:
    assert key in admin.call(route)
client = next(c for c in admin.call("clients")["customers"] if int(c["purchase_count"])>0)
assert admin.call(f"clients?id={client['id']}")["purchases"]
admin.call(f"clients?id={client['id']}", site=2, status=404)
worker = API()
worker.login("stock-history@example.test", PASSWORD)
assert "lots" in worker.call("lots")
worker.call("audit", status=403)
worker.call("clients", status=403)
print("OK : modules console, historique client, accès et cloisonnement par site.")
