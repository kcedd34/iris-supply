"""Can we ship N baskets by a date: the odds, what limits them, and that the same question always gets the same answer."""
import pytest

from rushdesk import promise

AS_OF = "2026-12-14 08:00:00"
CFG = {"warehouse": "LOC-WARE-001", "minShelfDays": 21}


def ask(execute, item="PROD007", qty=1000, by="2026-12-18", **kw):
    return promise.promise(execute, AS_OF, CFG, item, qty, by, **kw)


def test_a_request_the_shelf_covers_is_certain(execute):
    status, body = ask(execute, qty=50)
    assert status == 200 and body["oddsPct"] == 100 and body["verdict"] == "likely" and body["onPlan"] is True
    assert body["limiting"] == []


def test_a_request_far_beyond_the_stock_has_no_chance_and_names_the_part(execute):
    status, body = ask(execute, qty=3000, by="2026-12-20")
    assert status == 200 and body["oddsPct"] == 0 and body["verdict"] == "unlikely" and body["onPlan"] is False
    assert body["limiting"][0]["item"] == "PART001" and body["limiting"][0]["sharePct"] == 100


def test_late_suppliers_make_the_odds_land_between_the_extremes(execute):
    status, body = ask(execute, qty=1000, by="2026-12-18")
    assert status == 200
    assert 0 < body["oddsPct"] < 100 and body["onPlan"] is True
    assert body["limiting"] and body["limiting"][0]["item"] == "PART001"
    assert body["trials"] == promise.TRIALS


def test_the_same_question_gets_the_same_answer(execute):
    assert ask(execute) == ask(execute)


def test_asking_for_more_never_raises_the_odds(execute):
    _, body = ask(execute)
    quantities = [r["quantity"] for r in body["ladder"]]
    odds = [r["oddsPct"] for r in body["ladder"]]
    assert quantities == sorted(quantities) and body["quantity"] in quantities
    assert odds == sorted(odds, reverse=True)


def test_the_biggest_safe_quantity_is_one_the_ladder_shows_at_80_percent_or_more(execute):
    _, body = ask(execute)
    safe = [r["quantity"] for r in body["ladder"] if r["oddsPct"] >= 80]
    assert body["biggestSafe"] == (max(safe) if safe else None)


def test_a_stricter_shelf_life_rule_cannot_help(execute):
    _, loose = ask(execute, min_days=0)
    _, strict = ask(execute, min_days=60)
    assert strict["oddsPct"] <= loose["oddsPct"]


@pytest.mark.parametrize("kwargs, status", [
    ({"item": ""}, 400), ({"qty": "abc"}, 400), ({"qty": 0}, 400), ({"qty": -5}, 400),
    ({"by": "soon"}, 400), ({"by": "2026-12-01"}, 400), ({"item": "PART001"}, 404), ({"item": "NOPE"}, 404)])
def test_bad_questions_are_refused_with_a_reason(execute, kwargs, status):
    code, body = ask(execute, **kwargs)
    assert code == status and body["message"]
