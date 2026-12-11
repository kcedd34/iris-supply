from datetime import date

import pytest

from rushdesk import delivery


def row(delivered, requested, committed=None, placed=None):
    return {"delivered": delivered, "requested": requested, "committed": committed, "placed": placed}


def test_on_the_requested_day_is_on_time():
    f = delivery.compute(row("2026-12-10 09:00:00", "2026-12-10 00:00:00"))
    assert f["on_time"] == 1 and f["days_late"] == 0 and f["outcome"] == "On time"


def test_early_is_on_time_and_never_negative():
    f = delivery.compute(row("2026-12-08 09:00:00", "2026-12-10"))
    assert f["on_time"] == 1 and f["days_late"] == 0


def test_the_clock_time_does_not_make_a_delivery_late():
    f = delivery.compute(row("2026-12-10 23:59:59", "2026-12-10 00:00:00"))
    assert f["on_time"] == 1


def test_one_day_after_is_late():
    f = delivery.compute(row("2026-12-11 00:00:00", "2026-12-10"))
    assert f["on_time"] == 0 and f["days_late"] == 1 and f["outcome"] == "Late"


def test_tolerance_forgives_small_delays():
    f = delivery.compute(row("2026-12-11", "2026-12-10"), tolerance_days=1)
    assert f["on_time"] == 1 and f["days_late"] == 1


def test_commitment_and_lead_times():
    f = delivery.compute(row("2026-12-12", "2026-12-12", "2026-12-11", "2026-12-07"))
    assert f["late_vs_commitment"] == 1 and f["lead_time_days"] == 5 and f["promised_lead_days"] == 5
    assert f["month"] == "2026-12"
    assert delivery.compute(row("2026-12-12", "2026-12-12"))["lead_time_days"] is None


def test_horolog_round_trip():
    assert delivery.horolog(date(1840, 12, 31)) == 0
    assert delivery.horolog(None) is None
    from rushdesk import brief
    assert brief.day_of(delivery.horolog(date(2026, 12, 11))) == date(2026, 12, 11)


def test_to_date_variants():
    assert delivery.to_date("2026-12-11 09:00:00") == date(2026, 12, 11)
    assert delivery.to_date("") is None and delivery.to_date(None) is None


def test_supplier_stats():
    facts = [delivery.compute(row("2026-12-10", "2026-12-10", placed="2026-12-05")),
             delivery.compute(row("2026-12-13", "2026-12-10", placed="2026-12-05"))]
    stats = delivery.supplier_stats(facts)
    assert stats == {"deliveries": 2, "on_time_pct": 50.0, "avg_days_late": 1.5, "avg_lead_days": 6.5}
    assert delivery.supplier_stats([])["on_time_pct"] is None


def test_rebuild_matches_the_dataset(execute):
    assert delivery.rebuild(execute, 0) == 1667
    rows = execute("SELECT SupplierId, COUNT(*), SUM(OnTime) FROM RushDesk_Data.DeliveryFact GROUP BY SupplierId ORDER BY SupplierId")
    pct = {r[0]: round(100 * r[2] / r[1], 1) for r in rows}
    assert pct == {"SUP-0001": 94.4, "SUP-0002": 63.7, "SUP-0003": 89.5, "SUP-0004": 92.7, "SUP-0005": 59.6, "SUP-0006": 97.4}


def test_rebuild_twice_does_not_duplicate(execute):
    delivery.rebuild(execute, 0)
    assert delivery.rebuild(execute, 0) == 1667
    assert execute("SELECT COUNT(*) FROM RushDesk_Data.DeliveryFact")[0][0] == 1667


def test_a_stricter_tolerance_changes_the_rate(execute):
    delivery.rebuild(execute, 0)
    strict = execute("SELECT SUM(OnTime) FROM RushDesk_Data.DeliveryFact")[0][0]
    delivery.rebuild(execute, 2)
    loose = execute("SELECT SUM(OnTime) FROM RushDesk_Data.DeliveryFact")[0][0]
    assert loose > strict
    delivery.rebuild(execute, 0)
