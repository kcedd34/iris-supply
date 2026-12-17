"""What-if planning: the allocation engine, the receipt simulation and the delay test."""
from datetime import date, datetime

import pytest

from rushdesk import whatif

AS_OF = "2026-12-11 09:00:00"
STAMP = datetime(2026, 12, 11, 9)
CFG = {"warehouse": "LOC-WARE-001", "minShelfDays": 21}
BOMS = {"B1": [("P1", 1.0)], "B2": [("P1", 1.0), ("P2", 2.0)]}


def line(uid, basket="B1", qty=1.0, ship=date(2026, 12, 12), value=10.0, order=None):
    return {"line": uid, "order": order or uid, "customer": "Store", "basket": basket, "quantity": qty, "shipBy": ship, "value": value}


def stock(part, left, expires=None, label=None, arrives=date.min):
    return {"part": part, "label": label or f"{part}-{left}", "left": left, "from": arrives, "expires": expires, "source": "stock"}


def covered(result):
    return {r["line"]: r["covered"] for r in result}


# ---------------------------------------------------------------------------------------------- allocation

def test_each_line_takes_from_the_oldest_lot_first():
    supply = [stock("P1", 1, datetime(2027, 3, 1), "late"), stock("P1", 1, datetime(2027, 2, 1), "early")]
    out = whatif.allocate([line("a")], BOMS, supply, STAMP, 21)
    assert out[0]["used"][0]["label"] == "early"


def test_a_line_is_covered_whole_or_not_at_all():
    supply = [stock("P1", 5, datetime(2027, 6, 1)), stock("P2", 1, datetime(2027, 6, 1))]
    out = whatif.allocate([line("a", "B2")], BOMS, supply, STAMP, 21)   # needs 1 of P1 and 2 of P2, only 1 of P2 exists
    assert out[0]["covered"] is False
    assert out[0]["blockedBy"] == [{"item": "P2", "short": 1.0}]
    assert out[0]["used"] == []


def test_a_failed_line_leaves_the_stock_for_the_next_one():
    supply = [stock("P1", 1, datetime(2027, 6, 1)), stock("P2", 1, datetime(2027, 6, 1))]
    out = whatif.allocate([line("a", "B2", ship=date(2026, 12, 12)), line("b", "B1", ship=date(2026, 12, 13))], BOMS, supply, STAMP, 21)
    assert covered(out) == {"a": False, "b": True}


def test_the_shelf_life_rule_is_checked_on_the_ship_day():
    expires = datetime(2027, 1, 1, 9)               # 21 days after the snapshot, exactly
    supply = [stock("P1", 5, expires)]
    ships_now = whatif.allocate([line("a", ship=date(2026, 12, 11))], BOMS, supply, STAMP, 21)
    ships_later = whatif.allocate([line("b", ship=date(2026, 12, 12))], BOMS, supply, STAMP, 21)
    assert ships_now[0]["covered"] is True          # the boundary ships
    assert ships_later[0]["covered"] is False       # a day later it has 20 days left


def test_an_overdue_line_is_judged_as_of_now_not_in_the_past():
    supply = [stock("P1", 5, datetime(2027, 1, 1, 9))]
    out = whatif.allocate([line("a", ship=date(2026, 12, 1))], BOMS, supply, STAMP, 21)
    assert out[0]["shipDay"] == date(2026, 12, 11)
    assert out[0]["covered"] is True


def test_a_lot_that_has_not_arrived_cannot_ship_yet():
    supply = [stock("P1", 5, None, arrives=date(2026, 12, 15))]
    out = whatif.allocate([line("early", ship=date(2026, 12, 14)), line("late", ship=date(2026, 12, 15))], BOMS, supply, STAMP, 21)
    assert covered(out) == {"early": False, "late": True}


def test_a_lot_without_an_expiry_never_blocks():
    out = whatif.allocate([line("a")], BOMS, [stock("P1", 1, None)], STAMP, 21)
    assert out[0]["covered"] is True


def test_a_basket_without_a_bill_of_materials_is_not_covered():
    out = whatif.allocate([line("a", "NOPE")], BOMS, [stock("P1", 5)], STAMP, 21)
    assert out[0]["covered"] is False


def test_allocation_does_not_change_the_supply_it_is_given():
    supply = [stock("P1", 1, datetime(2027, 6, 1))]
    whatif.allocate([line("a")], BOMS, supply, STAMP, 21)
    assert supply[0]["left"] == 1


def test_lines_are_served_in_the_order_given():
    supply = [stock("P1", 1, datetime(2027, 6, 1))]
    out = whatif.allocate([line("first"), line("second")], BOMS, supply, STAMP, 21)
    assert covered(out) == {"first": True, "second": False}


def test_totals_count_lines_orders_baskets_and_value():
    out = whatif.allocate([line("a", value=10, order="o1"), line("b", value=5, order="o1"), line("c", value=7, order="o2")],
                          BOMS, [stock("P1", 2)], STAMP, 21)
    t = whatif.totals(out)
    assert (t["lines"], t["coveredLines"], t["orders"], t["coveredOrders"]) == (3, 2, 2, 1)
    assert (t["value"], t["coveredValue"]) == (22.0, 15.0)


# ------------------------------------------------------------------------------------------------ verdict

def test_a_receipt_with_plenty_of_life_is_usable_until_the_window_closes():
    v = whatif.receipt_verdict(date(2026, 12, 14), date(2027, 3, 1), 21)
    assert v["usable"] and not v["boundary"]
    assert (v["usableFrom"], v["usableUntil"]) == ("2026-12-14", "2027-02-08")


def test_a_receipt_with_exactly_the_minimum_ships_on_arrival_day_only():
    v = whatif.receipt_verdict(date(2026, 12, 14), date(2027, 1, 4), 21)
    assert v["usable"] and v["boundary"]
    assert v["usableFrom"] == v["usableUntil"] == "2026-12-14"


def test_a_receipt_one_day_short_cannot_ship():
    v = whatif.receipt_verdict(date(2026, 12, 14), date(2027, 1, 3), 21)
    assert not v["usable"] and v["usableFrom"] is None
    assert "20 days" in v["reason"]


# -------------------------------------------------------------------------------- receipt (real dataset)

def receipt(execute, item="PART001", qty=500, arrives="2026-12-14", expires="2027-03-01", **kw):
    return whatif.simulate_receipt(execute, AS_OF, CFG, item, qty, arrives, expires, **kw)


def test_a_fresh_receipt_of_the_scarce_part_lets_more_orders_ship(execute):
    code, body = receipt(execute)
    assert code == 200
    assert body["after"]["coveredOrders"] > body["before"]["coveredOrders"]
    assert body["gain"]["orders"] > 0 and body["gain"]["value"] > 0
    assert 0 < body["usedUnits"] <= 500
    assert body["usedUnits"] + body["unusedUnits"] == 500


def test_the_gain_matches_the_difference_between_the_two_plans(execute):
    _, b = receipt(execute)
    assert b["gain"]["lines"] == b["after"]["coveredLines"] - b["before"]["coveredLines"]
    assert b["gain"]["value"] == pytest.approx(b["after"]["coveredValue"] - b["before"]["coveredValue"], abs=0.02)
    assert b["gainedCount"] - b["lostCount"] == b["gain"]["lines"]


def test_a_receipt_one_day_short_of_the_minimum_changes_nothing(execute):
    _, b = receipt(execute, expires="2027-01-03")
    assert b["verdict"]["usable"] is False
    assert b["gain"] == {"orders": 0, "lines": 0, "value": 0}
    assert b["usedUnits"] == 0


def test_the_boundary_receipt_helps_less_than_a_fresh_one(execute):
    _, boundary = receipt(execute, expires="2027-01-04")
    _, fresh = receipt(execute)
    assert boundary["verdict"]["boundary"] is True
    assert 0 < boundary["gain"]["lines"] < fresh["gain"]["lines"]


def test_a_part_the_orders_do_not_need_changes_nothing(execute):
    _, b = receipt(execute, item="PART002")
    assert b["gain"]["lines"] == 0


def test_counting_the_shipments_on_the_road_raises_the_baseline(execute):
    _, shelf = receipt(execute)
    _, road = receipt(execute, include_inbound=True)
    assert road["before"]["coveredOrders"] > shelf["before"]["coveredOrders"]


def test_the_policy_window_is_reported_and_used(execute):
    _, strict = receipt(execute, min_days=60)
    _, lax = receipt(execute, min_days=0)
    assert strict["policy"]["minShelfDays"] == 60
    assert lax["before"]["coveredLines"] >= strict["before"]["coveredLines"]


def test_the_fingerprint_is_stable_and_follows_the_inputs(execute):
    _, a = receipt(execute)
    _, b = receipt(execute)
    _, c = receipt(execute, qty=501)
    assert a["receiptId"] == b["receiptId"] and a["receiptId"].startswith("RCT-")
    assert a["receiptId"] != c["receiptId"]


def test_the_simulation_names_what_still_blocks_orders(execute):
    _, b = receipt(execute)
    assert b["stillBlocked"]["lines"] == b["after"]["lines"] - b["after"]["coveredLines"]
    assert b["stillBlocked"]["byPart"] and all(p["lines"] > 0 for p in b["stillBlocked"]["byPart"])


@pytest.mark.parametrize("kwargs,code,error", [
    ({"item": "NOPE"}, 404, "item_not_found"),
    ({"item": ""}, 400, "bad_request"),
    ({"qty": 0}, 400, "bad_request"),
    ({"qty": "lots"}, 400, "bad_request"),
    ({"arrives": "tomorrow"}, 400, "bad_request"),
    ({"expires": "2027-13-45"}, 400, "bad_request"),
])
def test_bad_receipts_are_refused_with_a_reason(execute, kwargs, code, error):
    status, body = receipt(execute, **kwargs)
    assert (status, body["error"]) == (code, error)
    assert body["message"]


# ------------------------------------------------------------------------------------ delay (real dataset)

def test_nothing_is_lost_when_nothing_is_late(execute):
    _, d = whatif.stress_delay(execute, AS_OF, CFG)
    first = d["curve"][0]
    assert first["delayDays"] == 0 and first["lostLines"] == 0 and first["lostValue"] == 0


def test_the_loss_never_shrinks_as_the_delay_grows(execute):
    _, d = whatif.stress_delay(execute, AS_OF, CFG)
    lost = [c["lostLines"] for c in d["curve"]]
    assert lost == sorted(lost) and lost[-1] > 0


def test_a_delay_of_everyone_breaks_orders_within_days(execute):
    _, d = whatif.stress_delay(execute, AS_OF, CFG)
    assert d["scope"]["supplier"] is None and d["scope"]["name"] == "All suppliers"
    assert d["firstBreakDays"] is not None and d["firstBreakDays"] <= 3
    broken = next(c for c in d["curve"] if c["delayDays"] == d["firstBreakDays"])
    assert broken["lostOrders"] > 0 and broken["broken"]


def test_one_late_supplier_is_absorbed_when_the_others_make_the_same_parts(execute):
    _, d = whatif.stress_delay(execute, AS_OF, CFG, supplier="SUP-0001")
    assert d["scope"] == {"supplier": "SUP-0001", "name": "North Pole Confections"}
    assert d["firstBreakDays"] is None
    assert {o["supplier"] for o in d["overview"]} >= {"SUP-0001", "SUP-0005"}
    assert all(o["shipmentsOnTheRoad"] > 0 for o in d["overview"])


def test_the_baseline_matches_the_zero_delay_point(execute):
    _, d = whatif.stress_delay(execute, AS_OF, CFG)
    assert d["curve"][0]["coveredLines"] == d["baseline"]["coveredLines"]


def test_an_unknown_supplier_is_a_404(execute):
    code, body = whatif.stress_delay(execute, AS_OF, CFG, supplier="NOPE")
    assert (code, body["error"]) == (404, "supplier_not_found")


def test_delays_move_only_the_shipments_asked_for():
    entries = [{"part": "P", "from": date(2026, 12, 12), "supplier": "A"}, {"part": "P", "from": date(2026, 12, 12), "supplier": "B"}]
    only_a = whatif.delayed(entries, "A", 3)
    assert [e["from"].day for e in only_a] == [15, 12]
    assert [e["from"].day for e in whatif.delayed(entries, None, 2)] == [14, 14]
    assert entries[0]["from"].day == 12   # the input is untouched


# ------------------------------------------------------------------------------------------------ shortage

def shortage(execute, slip=0, **kw):
    return whatif.shortage(execute, AS_OF, CFG, slip_days=slip, **kw)


def test_nothing_is_short_when_everything_arrives_on_time(execute):
    code, b = shortage(execute)
    assert code == 200
    assert b["blockedLines"] == 0 and b["parts"] == [] and b["blockedValue"] == 0


def test_a_slip_blocks_lines_and_names_the_single_missing_part(execute):
    _, b = shortage(execute, 7)
    assert b["blockedLines"] == 56
    top = b["parts"][0]
    assert top["item"] == "PART001" and top["freesAlone"] == top["lines"] == 56
    assert top["unitsShort"] == 94.0


def test_the_blocked_value_is_the_value_of_the_uncovered_lines(execute):
    _, b = shortage(execute, 3)
    assert b["blockedValue"] == pytest.approx(b["plan"]["value"] - b["plan"]["coveredValue"])
    assert b["parts"][0]["value"] == pytest.approx(b["blockedValue"])


def test_a_longer_slip_never_blocks_fewer_lines(execute):
    blocked = [shortage(execute, n)[1]["blockedLines"] for n in (0, 1, 3, 7, 14)]
    assert blocked == sorted(blocked)


def test_a_supplier_cannot_cover_lines_that_ship_before_its_lead_time(execute):
    _, b = shortage(execute, 3)
    assert all(s["recoverLines"] == 0 for s in b["parts"][0]["sources"])   # every blocked line ships within 2 days


def test_with_time_left_the_suppliers_are_ranked_by_what_they_recover(execute):
    _, b = shortage(execute, 7)
    sources = b["parts"][0]["sources"]
    assert sources[0]["recoverLines"] == 18 and sources[0]["recoverValue"] == pytest.approx(884.82)
    values = [s["recoverValue"] for s in sources]
    assert values == sorted(values, reverse=True)
    assert sources[0]["arrivesTypical"] == "2026-12-16"
    assert sources[0]["recoverLinesSlow"] <= sources[0]["recoverLines"]


def test_supplier_history_counts_each_shipment_once(execute):
    history = whatif.source_history(execute)["PART001"]
    assert all(h["shipments"] > 0 and 0 <= h["onTimePct"] <= 100 for h in history.values())
    assert all(h["leadDaysSlow"] >= h["leadDaysTypical"] for h in history.values())


def test_rank_sources_handles_a_supplier_with_no_lead_time():
    out = whatif.rank_sources([{"supplier": "S", "name": "S", "onTimePct": 90.0, "leadDaysTypical": None, "leadDaysSlow": None}],
                              date(2026, 12, 11), [{"shipDay": date(2026, 12, 20), "short": 5.0, "value": 100.0}])
    assert out[0]["recoverLines"] == 0 and out[0]["arrivesTypical"] is None


def test_rank_sources_counts_the_boundary_day_as_recoverable():
    cand = {"supplier": "S", "name": "S", "onTimePct": 100.0, "leadDaysTypical": 5.0, "leadDaysSlow": 6.0}
    due = [{"shipDay": date(2026, 12, 16), "short": 4.0, "value": 40.0}, {"shipDay": date(2026, 12, 15), "short": 1.0, "value": 10.0}]
    row = whatif.rank_sources([cand], date(2026, 12, 11), due)[0]
    assert (row["recoverLines"], row["recoverUnits"], row["recoverValue"], row["recoverLinesSlow"]) == (1, 4.0, 40.0, 0)


def test_the_slip_is_capped_at_sixty_days(execute):
    assert shortage(execute, 500)[1]["slipDays"] == 60
    assert shortage(execute, -4)[1]["slipDays"] == 0


# ---------------------------------------------------------------------------------------------- hold a lot

def hold(execute, item="PART002", lot=None, **kw):
    return whatif.simulate_hold(execute, AS_OF, CFG, item, lot, **kw)


def test_holding_the_lot_everything_depends_on_loses_orders(execute):
    status, body = hold(execute, lot="LOT-BC683E3B")
    assert status == 200
    assert body["lot"]["label"] == "LOT-BC683E3B" and body["lot"]["units"] == 1530
    assert body["loss"]["lines"] == 16 and body["loss"]["value"] == 824.84
    # Other lines take the stock the held lot would have given them, so the net loss is smaller than the lines that lose cover.
    assert body["lostCount"] == 21 and body["gainedCount"] == 5 and len(body["lost"]) == 21
    assert body["loss"]["lines"] == body["lostCount"] - body["gainedCount"]
    assert body["after"]["coveredLines"] == body["before"]["coveredLines"] - 16


def test_holding_a_lot_the_orders_do_not_need_changes_nothing(execute):
    status, body = hold(execute, lot="LOT-1C9129BD")
    assert status == 200
    assert body["loss"] == {"orders": 0, "lines": 0, "value": 0}
    assert body["lost"] == []
    assert body["after"] == body["before"]


def test_without_a_lot_every_lot_of_the_item_is_ranked_by_value_lost(execute):
    status, body = hold(execute)
    assert status == 200
    values = [c["lostValue"] for c in body["candidates"]]
    assert values == sorted(values, reverse=True)
    assert body["candidates"][0]["label"] == "LOT-BC683E3B"
    assert body["candidateCount"] == len(body["candidates"]) == 6
    assert body["candidates"][0]["lostLines"] == 16


def test_the_ranking_agrees_with_holding_that_lot_alone(execute):
    _, ranked = hold(execute, "PART001")
    top = ranked["candidates"][0]
    _, single = hold(execute, "PART001", top["label"])
    assert single["loss"]["value"] == top["lostValue"] and single["loss"]["lines"] == top["lostLines"]


def test_a_lot_can_be_named_by_its_id(execute):
    _, ranked = hold(execute, "PART002")
    top = ranked["candidates"][0]
    status, body = hold(execute, "PART002", top["lotId"])
    assert status == 200 and body["lot"]["label"] == top["label"]


def test_the_net_loss_of_a_hold_is_never_negative(execute):
    _, body = hold(execute, "PART001")
    assert all(c["lostLines"] >= 0 for c in body["candidates"])


def test_a_hold_is_read_only_and_repeatable(execute):
    first = hold(execute, lot="LOT-BC683E3B")[1]
    again = hold(execute, lot="LOT-BC683E3B")[1]
    assert first == again


@pytest.mark.parametrize("kwargs, code, error", [
    ({"item": ""}, 400, "bad_request"),
    ({"item": "NOPE"}, 404, "item_not_found"),
    ({"item": "PART002", "lot": "NOPE"}, 404, "lot_not_found"),
])
def test_bad_holds_are_refused_with_a_reason(execute, kwargs, code, error):
    status, body = whatif.simulate_hold(execute, AS_OF, CFG, kwargs["item"], kwargs.get("lot"))
    assert status == code and body["error"] == error and body["message"]


def test_a_lot_of_another_item_cannot_be_held_under_this_one(execute):
    assert hold(execute, "PART002", "LOT-179458B8")[0] == 404
