"""Today's list: dollars at stake, ranking, and the SCO issue behind each action."""
from rushdesk import brief


def supplier(sid, status="poor", late_value=0.0):
    return {"id": sid, "name": sid.title(), "status": status, "onTimePct": 60.0, "deliveries": 100, "contact": None,
            "inTransit": {"shipments": 3, "projectedLate": 2, "value": 9000.0, "lateValue": late_value, "worstDays": 4},
            "notShipped": {"orders": 1, "value": 10.0, "nextShipBy": None}}


READY = {"horizonDays": 14, "parts": [], "baskets": [
    {"item": "PROD1", "name": "Basket one", "shortBaskets": 10, "limitingPart": "PART1", "limitingName": "Part one",
     "revenueAtRisk": 450.0}]}
EXPIRING = {"expiredUnits": 100, "items": [{"item": "PART1", "expired": 100}, {"item": "PART2", "expired": 0}]}
SALES = {"promisedLate": 3, "promisedLateValue": 800.0, "lateOverWeek": 1}
SPELL = {"uid": "HUM-2026121400-LOC", "state": "upcoming", "startsInHours": 20, "severity": 1, "peak": 91, "hours": 12,
         "recommendation": "Move the cookies.", "lots": [
             {"productId": "PART1", "quantity": 50, "label": "High"}, {"productId": "PART1", "quantity": 999, "label": "Low"}]}
COSTS = {"PART1": 2.0, "PART2": 5.0}


def build(**kwargs):
    args = dict(supplier_rows=[supplier("sup-1", late_value=1200.0)], readiness=READY, expiring=EXPIRING, humidity=[SPELL],
                sales_info=SALES, costs=COSTS, states={})
    args.update(kwargs)
    return brief.actions(args["supplier_rows"], args["readiness"], args["expiring"], args["humidity"], args["sales_info"],
                         args["costs"], args["states"])


def by_id(todo):
    return {a["id"]: a for a in todo}


def test_every_action_carries_the_money_at_stake_and_where_it_comes_from():
    todo = by_id(build())
    assert todo["call-sup-1"]["valueAtRisk"] == 1200.0
    assert todo["short-PROD1"]["valueAtRisk"] == 450.0
    assert todo["expired"]["valueAtRisk"] == 200.0                 # 100 units at $2
    assert todo["late-orders"]["valueAtRisk"] == 800.0
    assert all(a["valueBasis"] for a in todo.values())


def test_a_damp_spell_is_priced_on_the_lots_at_high_risk_only():
    spell = by_id(build())["humidity-HUM-2026121400-LOC"]
    assert spell["valueAtRisk"] == 100.0                           # 50 high-risk units at $2, the low-risk lot is ignored


def test_the_list_is_ordered_by_money_at_stake_first():
    todo = build()
    values = [a["valueAtRisk"] for a in todo]
    assert values == sorted(values, reverse=True)
    assert todo[0]["id"] == "call-sup-1"


def test_equal_money_falls_back_to_urgency_then_id():
    todo = build(supplier_rows=[], readiness={"horizonDays": 14, "parts": [], "baskets": []}, humidity=[], expiring={"expiredUnits": 0, "items": []},
                 sales_info={"promisedLate": 0, "promisedLateValue": 0, "lateOverWeek": 0})
    assert todo == []


def test_a_humidity_action_is_backed_by_the_alert_issue_itself():
    spell = by_id(build())["humidity-HUM-2026121400-LOC"]
    assert spell["issueUid"] == "HUM-2026121400-LOC"


def test_other_actions_get_a_predictable_issue_id():
    todo = by_id(build())
    assert todo["expired"]["issueUid"] == "RD-EXPIRED"
    assert todo["call-sup-1"]["issueUid"] == "RD-CALL-SUP-1"
    assert len(todo["short-PROD1"]["issueUid"]) <= 63


def test_the_issue_state_is_attached_and_untracked_is_none():
    todo = by_id(build(states={"RD-EXPIRED": "open"}))
    assert todo["expired"]["issueStatus"] == "open"
    assert todo["late-orders"]["issueStatus"] is None


def test_done_items_sink_to_the_bottom_whatever_they_are_worth():
    todo = build(states={"RD-CALL-SUP-1": "closed"})
    assert todo[-1]["id"] == "call-sup-1" and todo[-1]["issueStatus"] == "closed"
    assert todo[0]["id"] != "call-sup-1"


def test_unit_costs_are_the_average_purchase_price(execute):
    costs = brief.unit_costs(execute)
    assert costs["PART001"] > 0
    assert set(costs) >= {"PART001", "PART003"}


def test_issue_states_default_to_open_and_read_the_table(db):
    db.execute("INSERT INTO SC_Data.Issue (uid, status) VALUES ('RD-X', 'closed'), ('RD-Y', NULL)")
    states = brief.issue_states(lambda sql, *p: db.execute(sql, p).fetchall())
    assert states["RD-X"] == "closed" and states["RD-Y"] == "open"
    db.execute("DELETE FROM SC_Data.Issue WHERE uid IN ('RD-X', 'RD-Y')")


def test_every_action_says_by_when_to_decide():
    todo = by_id(build())
    assert todo["humidity-HUM-2026121400-LOC"]["decideBy"] == "Within 19 hours, before the damp air arrives"
    assert todo["call-sup-1"]["decideBy"].startswith("Today")
    assert todo["short-PROD1"]["decideBy"].startswith("Today")
    assert todo["expired"]["decideBy"] and todo["late-orders"]["decideBy"]
    sup = supplier("sup-2")
    sup["notShipped"]["nextShipBy"] = "2026-12-16"
    assert by_id(build(supplier_rows=[sup]))["call-sup-2"]["decideBy"] == "Before 2026-12-16, the next order that must ship"


def test_a_ship_by_date_in_the_past_is_called_overdue():
    sup = supplier("sup-3")
    sup["notShipped"]["nextShipBy"] = "2026-12-09"
    todo = brief.actions([sup], READY, EXPIRING, [SPELL], SALES, COSTS, {}, "2026-12-14")
    assert by_id(todo)["call-sup-3"]["decideBy"].startswith("Overdue since 2026-12-09")
