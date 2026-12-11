from datetime import datetime, timedelta

import pytest

from rushdesk import lots

AS_OF = "2026-12-11 09:00:00"


def lot(uid, expires, available=10, reserved=0):
    return {"lotId": uid, "lotLabel": lots.lot_label(uid), "productId": "X", "quantity": available + reserved,
            "reserved": reserved, "available": available, "expires": expires, "site": "W", "zoneId": None,
            "zone": None, "bay": None, "exposure": None, "sensitivity": None}


NOW = datetime(2026, 12, 11, 9)


def test_classify_order_of_precedence():
    assert lots.classify(lot("a", NOW - timedelta(days=1)), NOW, 21) == "expired"
    assert lots.classify(lot("a", NOW), NOW, 21) == "expired"                 # expiring this very second is gone
    assert lots.classify(lot("a", NOW + timedelta(days=5), available=0), NOW, 21) == "empty"
    assert lots.classify(lot("a", NOW + timedelta(days=20, hours=23)), NOW, 21) == "too-soon"
    assert lots.classify(lot("a", NOW + timedelta(days=21)), NOW, 21) == "eligible"   # the boundary ships
    assert lots.classify(lot("a", None), NOW, 21) == "eligible"               # no expiry: never blocks


def test_an_expired_empty_lot_is_reported_as_expired():
    assert lots.classify(lot("a", NOW - timedelta(days=1), available=0), NOW, 21) == "expired"


def test_the_window_is_configurable():
    soon = lot("a", NOW + timedelta(days=10))
    assert lots.classify(soon, NOW, 21) == "too-soon"
    assert lots.classify(soon, NOW, 7) == "eligible"
    assert lots.classify(soon, NOW, 0) == "eligible"


def test_lot_label_is_short_and_stable():
    assert lots.lot_label("179458b8-4e8d-4c9a-9d5d-e45fe68c8012") == "LOT-179458B8"


def test_sort_key_prefers_earliest_expiry_then_larger_lot():
    a, b, c = lot("a", NOW + timedelta(days=30), 5), lot("b", NOW + timedelta(days=30), 50), lot("c", NOW + timedelta(days=29), 1)
    assert [x["lotId"] for x in sorted([a, b, c], key=lots.sort_key)] == ["c", "b", "a"]


def test_next_lot_skips_expired_and_the_three_week_window(execute):
    status, body = lots.next_lot(execute, "PART003", AS_OF)
    assert status == 200
    assert body["lot"]["lotLabel"] == "LOT-111F92EF" and body["lot"]["expires"] == "2027-01-11 14:26:00"
    assert body["skipped"] == {"expired": 0, "tooSoon": 5, "empty": 0}
    assert body["shippableFrom"] == "2027-01-01 09:00:00"
    assert [a["lotLabel"] for a in body["alternatives"]] == ["LOT-600DB225", "LOT-A4E1DD1D"]


def test_next_lot_never_returns_a_skipped_lot(execute):
    for item in [i["id"] for i in lots.items(execute)]:
        status, body = lots.next_lot(execute, item, AS_OF)
        if status == 200:
            assert body["lot"]["state"] == "eligible" and body["lot"]["daysLeft"] >= 21


def test_next_lot_changes_with_the_clock(execute):
    _, early = lots.next_lot(execute, "PART003", "2026-12-11 09:00:00")
    _, late = lots.next_lot(execute, "PART003", "2026-12-26 09:00:00")
    assert early["lot"]["lotId"] != late["lot"]["lotId"]
    assert late["lot"]["expires"] > early["lot"]["expires"]


def test_next_lot_with_a_shorter_window_finds_an_earlier_lot(execute):
    _, strict = lots.next_lot(execute, "PART003", AS_OF, 21)
    _, loose = lots.next_lot(execute, "PART003", AS_OF, 7)
    assert loose["lot"]["expires"] < strict["lot"]["expires"]


def test_no_eligible_lot_explains_itself(execute):
    status, body = lots.next_lot(execute, "PART003", "2028-06-01 09:00:00")
    assert status == 404 and body["error"] == "no_eligible_lot"
    assert "Nothing is in stock" in body["message"] or "next lot" in body["message"]
    assert body["skipped"]["expired"] > 0


def test_no_eligible_lot_names_the_next_one_to_expire(execute):
    status, body = lots.next_lot(execute, "PART003", "2026-12-20 09:00:00", 365)
    assert status == 404
    assert "The next lot to expire is LOT-" in body["message"]


def test_unknown_item(execute):
    status, body = lots.next_lot(execute, "NOPE", AS_OF)
    assert status == 404 and body["error"] == "item_not_found"


def test_item_lots_lists_every_lot_in_pick_order(execute):
    status, body = lots.item_lots(execute, "PART003", AS_OF)
    assert status == 200 and len(body["lots"]) == 8
    stamps = [l["expires"] for l in body["lots"]]
    assert stamps == sorted(stamps)
    assert {l["state"] for l in body["lots"]} == {"too-soon", "eligible"}


def test_humidity_risk_is_added_when_a_peak_is_known(execute):
    _, with_peak = lots.item_lots(execute, "PART003", AS_OF, peak_rh=96)
    _, without = lots.item_lots(execute, "PART003", AS_OF)
    assert all("humidityRisk" in l for l in with_peak["lots"])
    assert all("humidityRisk" not in l for l in without["lots"])


def test_items_search(execute):
    assert len(lots.items(execute)) == 16
    assert [i["id"] for i in lots.items(execute, "candy")] == ["PART001"]
    assert [i["id"] for i in lots.items(execute, "part01")][0] == "PART010"
    assert lots.items(execute, "zzz") == []


def test_expiring_share_and_items(execute):
    out = lots.expiring(execute, AS_OF, 21)
    assert out["expiredUnits"] == 5091 and out["percentAtRisk"] == 54.3
    assert out["items"][0]["expired"] + out["items"][0]["expiring"] >= out["items"][-1]["expired"] + out["items"][-1]["expiring"]
    assert lots.expiring(execute, AS_OF, 0)["expiringUnits"] == 0


def test_pick_list_follows_the_bill_of_materials(execute):
    status, body = lots.pick_list(execute, "PROD002", 10, AS_OF)
    assert status == 200 and body["complete"] is True
    needs = {l["item"]: l["needed"] for l in body["lines"]}
    assert needs == {"PART001": 20, "PART002": 10, "PART009": 10, "PART016": 10}
    for line in body["lines"]:
        assert sum(p["take"] for p in line["picks"]) == line["needed"]
        assert all(p["state"] == "eligible" for p in line["picks"])


def test_pick_list_reports_what_is_short(execute):
    status, body = lots.pick_list(execute, "PROD002", 500, AS_OF)
    assert status == 200 and body["complete"] is False
    candy = next(l for l in body["lines"] if l["item"] == "PART001")
    assert candy["short"] > 0 and body["canPack"] < 500


def test_pick_list_errors(execute):
    assert lots.pick_list(execute, "NOPE", 1, AS_OF)[1]["error"] == "item_not_found"
    assert lots.pick_list(execute, "PART003", 1, AS_OF)[1]["error"] == "no_bill_of_materials"
