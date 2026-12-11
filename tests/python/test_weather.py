import json
import os

import pytest

from rushdesk import weather

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
REPLAY = os.path.join(ROOT, "data", "weather", "harrisburg-hourly.csv")
SNAPSHOT = "2026-12-11 09:00:00"


def series(values, start="2026-12-12 00:00:00"):
    t = weather.parse_stamp(start)
    return [{"observedAt": weather.fmt(t + weather.timedelta(hours=i)), "relativeHumidity": v} for i, v in enumerate(values)]


def test_parse_open_meteo_flags_the_forecast_hours():
    payload = {"hourly": {"time": ["2026-12-11T08:00", "2026-12-11T09:00", "2026-12-11T10:00"],
                          "relative_humidity_2m": [70, 82, None], "temperature_2m": [4.1, 4.5, 5], "dew_point_2m": [1, 2, 3]}}
    rows = weather.parse_open_meteo(payload, SNAPSHOT)
    assert [r["observedAt"] for r in rows] == ["2026-12-11 08:00:00", "2026-12-11 09:00:00"]
    assert [r["isForecast"] for r in rows] == [0, 0]
    assert rows[1]["temperatureC"] == 4.5 and rows[1]["source"] == "open-meteo"


def test_parse_open_meteo_accepts_text_and_missing_series():
    text = json.dumps({"hourly": {"time": ["2026-12-12T00:00"], "relative_humidity_2m": [90]}})
    rows = weather.parse_open_meteo(text, SNAPSHOT)
    assert rows[0]["isForecast"] == 1 and rows[0]["temperatureC"] is None
    assert weather.parse_open_meteo({}, SNAPSHOT) == []


def test_replay_file_covers_the_contest_window():
    rows = weather.read_replay(REPLAY, SNAPSHOT)
    assert rows[0]["observedAt"] == "2026-11-20 00:00:00"
    assert rows[-1]["observedAt"] == "2026-12-26 23:00:00"
    assert all(r["isForecast"] == (1 if r["observedAt"] > SNAPSHOT else 0) for r in rows)
    assert {r["source"] for r in rows} == {"replay"}


def test_episode_needs_enough_consecutive_damp_hours():
    assert weather.episodes(series([85] * 5), 80, 6) == []
    found = weather.episodes(series([85] * 6), 80, 6)
    assert len(found) == 1 and found[0]["hours"] == 6 and found[0]["peak"] == 85


def test_a_dry_hour_splits_two_episodes_unless_merged():
    values = [90] * 7 + [60] * 2 + [88] * 7
    assert len(weather.episodes(series(values), 80, 6)) == 2
    merged = weather.episodes(series(values), 80, 6, merge_gap_hours=3)
    assert len(merged) == 1 and merged[0]["hours"] == 14 and merged[0]["spanHours"] == 16


def test_a_missing_hour_ends_the_run():
    rows = series([90] * 4) + series([90] * 4, "2026-12-12 06:00:00")
    assert weather.episodes(rows, 80, 6) == []


def test_boundary_value_counts_as_damp():
    assert len(weather.episodes(series([80] * 6), 80, 6)) == 1
    assert weather.episodes(series([79.9] * 6), 80, 6) == []


def test_relevant_keeps_active_and_upcoming_only():
    found = [
        {"start": "2026-12-10 00:00:00", "end": "2026-12-10 10:00:00", "hours": 11, "peak": 85},  # over
        {"start": "2026-12-11 05:00:00", "end": "2026-12-11 12:00:00", "hours": 8, "peak": 85},   # active
        {"start": "2026-12-12 09:00:00", "end": "2026-12-12 20:00:00", "hours": 12, "peak": 88},  # upcoming
        {"start": "2026-12-20 00:00:00", "end": "2026-12-20 10:00:00", "hours": 11, "peak": 95},  # too far
    ]
    kept = weather.relevant(found, SNAPSHOT, 72)
    assert [k["state"] for k in kept] == ["active", "upcoming"]
    assert kept[1]["startsInHours"] == 24


def test_end_hour_is_still_active_until_it_is_over():
    found = [{"start": "2026-12-11 05:00:00", "end": "2026-12-11 09:00:00", "hours": 5, "peak": 85}]
    assert weather.relevant(found, SNAPSHOT, 72)[0]["state"] == "active"
    assert weather.relevant(found, "2026-12-11 10:00:00", 72) == []


@pytest.mark.parametrize("peak,hours,state,starts,expected", [
    (95, 8, "upcoming", 10, (1, 2)),
    (85, 8, "upcoming", 30, (2, 3)),
    (85, 30, "upcoming", 60, (1, 3)),
    (85, 8, "active", 0, (2, 1)),
])
def test_classify_uses_the_sco_scale(peak, hours, state, starts, expected):
    c = weather.classify({"peak": peak, "hours": hours, "state": state, "startsInHours": starts}, 90)
    assert (c["severity"], c["urgency"]) == expected


def test_issue_uid_is_stable_and_names_the_start_hour():
    ep = {"start": "2026-12-13 18:00:00"}
    assert weather.issue_uid(ep, "LOC-WARE-001") == "HUM-2026121318-LOC-WARE-001"


def test_zone_humidity_and_lot_risk():
    assert weather.zone_rh(95, 0) == 45.0
    assert weather.zone_rh(95, 1) == 95.0
    assert weather.lot_risk(1.0, 0.85, 96) == pytest.approx(0.83, abs=0.01)
    assert weather.lot_risk(1.0, 0.05, 96) == 0.0           # sealed cage: nothing at risk
    assert weather.lot_risk(0.2, 1.0, 100) == 0.2           # a tough product never exceeds its sensitivity
    assert weather.lot_risk(1.0, 1.0, 50) == 0.0            # dry air is harmless


def test_risk_labels():
    assert [weather.risk_label(x) for x in (0.9, 0.5, 0.3, 0.25, 0.1)] == ["High", "High", "Medium", "Medium", "Low"]


def test_rank_lots_puts_exposed_sensitive_stock_first_and_drops_safe_lots():
    lots = [
        {"lotId": "a", "sensitivity": 1.0, "exposure": 0.85, "quantity": 10, "zoneName": "Dock", "productName": "Cookies"},
        {"lotId": "b", "sensitivity": 1.0, "exposure": 0.05, "quantity": 99, "zoneName": "Cage", "productName": "Cookies"},
        {"lotId": "c", "sensitivity": 0.3, "exposure": 0.65, "quantity": 5, "zoneName": "Recv", "productName": "Nuts"},
    ]
    ranked = weather.rank_lots(lots, 96)
    assert [l["lotId"] for l in ranked] == ["a", "c"]
    assert ranked[0]["label"] == "High" and ranked[0]["zoneRh"] == pytest.approx(88.3, abs=0.1)


def test_recommendation_names_what_to_move_and_where():
    text = weather.recommendation([{"label": "High", "zoneName": "Dock doors", "productName": "Cookies"}])
    assert "Cookies" in text and "Dock doors" in text
    assert "No lot is at high risk" in weather.recommendation([{"label": "Low", "zoneName": "x", "productName": "y"}])


def test_open_meteo_path_has_the_coordinates_and_the_window():
    path = weather.open_meteo_path(40.26407, -76.79541)
    assert "latitude=40.26407" in path and "longitude=-76.79541" in path
    assert "relative_humidity_2m" in path and "past_days=22" in path and "forecast_days=16" in path
