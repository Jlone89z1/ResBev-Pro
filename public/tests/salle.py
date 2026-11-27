"""Exécuter après la recette Paramètres sur la même base de démonstration."""
import os
from recette import API, PASSWORD


def run():
    manager = API()
    manager.login(os.getenv("RESBEV_TEST_EMAIL","test@example.test"),PASSWORD)
    waiter = API()
    waiter.login("settings-test@example.test", PASSWORD)
    user = waiter.call("auth/me")["user"]["id"]
    profile = {"name":"Mireille","code":"SAL-01","phone":"","user_id":user,"active":"1"}
    first = manager.call("waitstaff", profile)["id"]
    manager.call("waitstaff", {**profile,"code":"SAL-02"}, status=409)
    manager.call("waitstaff", {**profile,"code":"SAL-03"},site=2,status=404)
    other = manager.call("waitstaff", {**profile,"name":"Patrick","code":"SAL-02","user_id":""})["id"]
    waiter.call("waitstaff", status=403)
    pos = waiter.call("pos")
    assert [r["id"] for r in pos["waitstaff"]] == [first]
    product = next(r for r in pos["offers"] if r["sku"]=="DEMO-PLAT")
    payload = {"channel":"counter","warehouse_id":pos["defaults"]["default_service_id"],"lines":[
        {"offer_id":product["id"],"quantity":1,"expected_price_cdf":product["current_price_cdf"]},
    ]}
    waiter.call("orders", {**payload,"waiter_id":other},status=403)
    order = waiter.call("orders",payload)
    order_id = order["id"]
    assert next(r for r in waiter.call("pos")["orders"] if r["id"]==order_id)["waiter_name"] == "Mireille"
    assignment = {"id":order_id,"waiter_id":other,"reason":"Relève de service"}
    waiter.call("orders/waitstaff",assignment,status=403)
    manager.call("orders/waitstaff",assignment)
    manager.call("payments",{"order_id":order_id,"lines":[{"method":"cash","currency":"CDF","amount":order["total_cdf"]}]})
    manager.call("orders/waitstaff",assignment,status=409)
    manager.call("waitstaff",{**profile,"id":other,"name":"Patrick renommé","code":"SAL-02","user_id":"","active":"0"})
    ticket = manager.call("invoice?id="+str(order_id))["invoice"]
    assert ticket["waiter_name"] == "Patrick"
    report = next(r for r in manager.call("waitstaff")["summary"] if r["id"]==other)
    assert int(report["paid_count"]) == 1 and float(report["revenue_cdf"]) == order["total_cdf"]
    manager.call("orders",{**payload,"waiter_id":other},status=409)
    assert manager.call("waitstaff",site=2)["staff"] == []
    print("OK : fiches de salle, comptes liés, affectation automatique, relève auditée, ticket historique, ventes par serveur et isolation.")


if __name__ == "__main__":
    run()
