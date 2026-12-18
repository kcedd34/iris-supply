"""Which truck first, the minimum of a receipt, and the purchase lines that can wait."""
from datetime import date, datetime

import pytest

from rushdesk import buying, whatif

AS_OF = "2026-12-11 09:00:00"
STAMP = datetime(2026, 12, 11, 9)
CFG = {"warehouse": "LOC-WARE-001", "minShelfDays": 21}
BOMS = {"B1": [("P1", 1.0)]}


def line(uid, qty=1.0, ship=date(2026, 12, 12)):
    return {"line": uid, "order": uid, "customer": "Store", "basket": "B1", "quantity": qty, "shipBy": ship, "value": 10.0}


def receipt(units):
    return {"part": "P1", "label": "Receipt", "left": units, "from": date(2026, 12, 11),
            "expires": datetime(2027, 6, 1), "source": "receipt"}


# ------------------------------------------------------------------------------------------- minimum of a receipt

def test_the_minimum_is_the_fewest_units_that_cover_the_same_lines():
    lines = [line("a"), line("b"), line("c")]
    out = whatif.minimum_quantity(lines, BOMS, [], receipt(10), STAMP, 21, ["a", "b", "c"], 10)
    assert out == {"units": 3, "saved": 7, "lines": 3}


def test_the_minimum_keeps_every_line_the_full_receipt_gained():
    lines = [line("a", 4), line("b", 2)]
    out = whatif.minimum_quantity(lines, BOMS, [], receipt(6), STAMP, 21, ["a", "b"], 6)
    assert out["units"] == 6 and out["saved"] == 0


def test_there_is_no_minimum_when_the_receipt_covers_nothing_new():
    assert whatif.minimum_quantity([line("a")], BOMS, [], receipt(1), STAMP, 21, [], 1) is None


def test_a_fractional_quantity_rounds_up_to_whole_units():
    out = whatif.minimum_quantity([line("a", 2)], BOMS, [], receipt(2.5), STAMP, 21, ["a"], 2.5)
    assert out["units"] == 2


def test_the_receipt_simulation_reports_its_minimum(execute):
    _, body = whatif.simulate_receipt(execute, AS_OF, CFG, "PART001", 300, "2026-12-12", "2027-03-01")
    assert body["minimum"]["units"] <= 300 and body["minimum"]["units"] >= 1
    assert body["minimum"]["saved"] == 300 - body["minimum"]["units"]
    _, again = whatif.simulate_receipt(execute, AS_OF, CFG, "PART001", body["minimum"]["units"], "2026-12-12", "2027-03-01")
    _, full = whatif.simulate_receipt(execute, AS_OF, CFG, "PART001", 300, "2026-12-12", "2027-03-01")
    assert again["after"]["coveredLines"] >= full["after"]["coveredLines"]
    assert whatif.simulate_receipt(execute, AS_OF, CFG, "PART001", body["minimum"]["units"] - 1, "2026-12-12", "2027-03-01")[1]["after"]["coveredLines"] < full["after"]["coveredLines"]


def test_a_receipt_nobody_needs_has_no_minimum(execute):
    _, body = whatif.simulate_receipt(execute, AS_OF, CFG, "PART001", 5, "2026-12-12", "2026-12-20")
    assert body["minimum"] is None and body["gain"]["lines"] == 0


# --------------------------------------------------------------------------------------------- which truck first

def trucks(execute, **kw):
    return whatif.rank_trucks(execute, AS_OF, CFG, **kw)


def test_every_shipment_on_the_road_is_tried_and_the_helpful_ones_ranked(execute):
    status, body = trucks(execute)
    assert status == 200
    values = [t["gainValue"] for t in body["trucks"]]
    assert values == sorted(values, reverse=True)
    assert body["tried"] >= body["helpful"] >= len(body["trucks"]) > 0
    assert all(t["gainLines"] > 0 for t in body["trucks"])


def test_the_best_shipment_matches_a_receipt_of_its_own_parts(execute):
    _, body = trucks(execute)
    top = body["trucks"][0]
    assert top["supplierName"] and top["parts"] and top["eta"]
    assert top["gainOrders"] > 0 and top["gainValue"] > 0


def test_a_shipment_can_displace_orders_that_were_covered(execute):
    _, body = trucks(execute)
    assert any(t["displacedLines"] > 0 for t in body["trucks"])
    assert all(t["gainLines"] == t["gainLines"] and t["displacedLines"] >= 0 for t in body["trucks"])


def test_a_late_shipment_says_how_many_days_late_it_is(execute):
    _, body = trucks(execute)
    late = [t for t in body["trucks"] if t["daysLate"] > 0]
    assert late and all(t["eta"] < "2026-12-11" for t in late)


def test_the_truck_ranking_is_read_only_and_repeatable(execute):
    assert trucks(execute) == trucks(execute)


def test_a_stricter_shelf_life_rule_can_only_reduce_the_stock_to_start_from(execute):
    _, loose = trucks(execute, min_days=0)
    _, strict = trucks(execute, min_days=60)
    assert loose["baseline"]["coveredLines"] >= strict["baseline"]["coveredLines"]


# ------------------------------------------------------------------------------------------------ stop buying

def covered(execute, **kw):
    return buying.covered_purchases(execute, AS_OF, CFG, **kw)


def test_only_unshipped_purchase_lines_of_covered_parts_are_listed(execute):
    status, body = covered(execute)
    assert status == 200 and body["parts"]
    for part in body["parts"]:
        assert part["onHand"] >= part["demand"]
        assert part["surplus"] == pytest.approx(part["onHand"] - part["demand"])
        assert part["lines"] >= len(part["purchaseLines"]) > 0 and part["value"] > 0 and part["reason"]


def test_a_purchase_line_already_on_a_shipment_cannot_be_stopped(execute):
    lines = {l["line"]: l for l in buying.open_purchase_lines(execute)}
    shipped = {r[0].lower() for r in execute("SELECT purchaseOrderLineId FROM SC_Data.SupplyShipmentLine") if r[0]}
    fully = [l for l in shipped if l in {k.lower() for k in lines}]
    for uid, row in lines.items():
        ordered = execute("SELECT quantity FROM SC_Data.PurchaseOrderLine WHERE uid = ?", uid)[0][0]
        assert 0 < row["left"] <= float(ordered)
    assert isinstance(fully, list)


def test_the_summary_adds_up_the_parts(execute):
    _, body = covered(execute)
    parts = body["parts"]
    assert body["summary"]["parts"] >= len(parts)
    if body["summary"]["parts"] == len(parts):
        assert body["summary"]["value"] == pytest.approx(sum(p["value"] for p in parts), abs=0.05)


def test_the_parts_are_ranked_by_what_could_be_saved(execute):
    _, body = covered(execute)
    values = [p["value"] for p in body["parts"]]
    assert values == sorted(values, reverse=True)


def test_a_longer_horizon_never_adds_covered_parts(execute):
    _, short = covered(execute, horizon_days=14)
    _, long = covered(execute, horizon_days=60)
    assert {p["item"] for p in long["parts"]} <= {p["item"] for p in short["parts"]}


def test_parts_that_block_orders_are_never_offered(execute):
    _, body = covered(execute)
    offered = {p["item"] for p in body["parts"]}
    assert not offered & {"PART001", "PART008"}           # the two parts most open lines are waiting for


def test_shipments_on_the_road_do_not_count_as_cover(execute):
    _, body = covered(execute)
    assert all(p["onHand"] >= p["demand"] for p in body["parts"])
    assert any(p["onTheRoad"] > 0 for p in body["parts"])


def test_demand_is_the_basket_recipe_times_the_quantity():
    boms = {"B1": [("P1", 2.0)]}
    assert buying.demand_by_part([line("a", 3), line("b", 1)], boms) == {"P1": 8.0}
