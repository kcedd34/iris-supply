import os

from rushdesk import humidity, weather
from conftest import ROOT

CFG = {"high": 80, "critical": 90, "hours": 6, "horizon": 72, "mergeGap": 6}
REPLAY = os.path.join(ROOT, "data", "weather", "harrisburg-hourly.csv")


def test_lots_carry_their_zone_and_sensitivity(execute):
    lots = humidity.load_lots(execute)
    assert len(lots) == 119  # one of the 120 lots is empty and is not in stock
    assert all(0 <= l["exposure"] <= 1 and 0 < l["sensitivity"] <= 1 for l in lots)


def test_friday_sees_the_weekend_storm(execute):
    readings = weather.read_replay(REPLAY, "2026-12-11 09:00:00")
    spells = humidity.assess(readings, humidity.load_lots(execute), "2026-12-11 09:00:00", CFG, "LOC-WARE-001")
    assert [s["state"] for s in spells] == ["active", "upcoming", "upcoming", "upcoming"]
    storm = spells[-1]
    assert storm["start"] == "2026-12-13 18:00:00" and storm["peak"] == 96 and storm["hours"] == 37
    assert storm["severity"] == 1 and storm["uid"] == "HUM-2026121318-LOC-WARE-001"
    assert storm["lots"] and storm["lots"][0]["label"] == "High"
    assert "climate cage" in storm["recommendation"]


def test_monday_morning_is_inside_the_storm(execute):
    readings = weather.read_replay(REPLAY, "2026-12-14 08:00:00")
    spells = humidity.assess(readings, humidity.load_lots(execute), "2026-12-14 08:00:00", CFG, "LOC-WARE-001")
    assert spells[0]["state"] == "active" and spells[0]["urgency"] == 1


def test_no_readings_no_spells(execute):
    assert humidity.assess([], humidity.load_lots(execute), "2026-12-11 09:00:00", CFG, "LOC-WARE-001") == []


def test_describe_reads_like_a_sentence():
    text = humidity.describe({"state": "upcoming", "start": "2026-12-13 18:00:00", "peak": 96.0, "hours": 37, "highRiskLots": 25})
    assert text == "Humidity will be high from Sun Dec 13 18:00: peak 96% for 37 h. 25 lot(s) at high risk."
    assert len(text) <= 128  # the SCO issue description limit
    assert humidity.describe({"state": "active", "start": "2026-12-13 18:00:00", "peak": 90.0, "hours": 12, "highRiskLots": 1}).startswith("Humidity is high now")


def test_chart_window_and_forecast_flag():
    readings = weather.read_replay(REPLAY, "2026-12-11 09:00:00")
    pts = humidity.chart(readings, "2026-12-11 09:00:00", 24, 48)
    assert pts[0]["t"] == "2026-12-10 09:00:00" and pts[-1]["t"] == "2026-12-13 09:00:00"
    assert pts[24]["forecast"] is False and pts[25]["forecast"] is True


def test_zone_summary_orders_by_exposure(execute):
    lots = humidity.load_lots(execute)
    zones = humidity.zone_summary(lots, [{"peak": 96}])
    assert zones[0]["zone"] == "Dock doors" and zones[0]["zoneRh"] == 88.3
    assert zones[-1]["zone"] == "Climate cage" and zones[-1]["atRiskLots"] == 0
    assert sum(z["lots"] for z in zones) == 119
    assert all(z["zoneRh"] is None for z in humidity.zone_summary(lots, []))


def test_readings_round_trip(execute, db):
    db.execute("INSERT INTO SC_Data.WarehouseHumidity (uid, locationId, observedAt, relativeHumidity, isForecast, readingSource)"
               " VALUES ('x|1','LOC-T','2026-12-11 08:00:00', 71, 0, 'test')")
    rows = humidity.load_readings(execute, "LOC-T")
    assert rows == [{"observedAt": "2026-12-11 08:00:00", "relativeHumidity": 71.0, "temperatureC": None,
                     "dewPointC": None, "isForecast": 0, "source": "test"}]
    db.execute("DELETE FROM SC_Data.WarehouseHumidity WHERE locationId='LOC-T'")


# ------------------------------------------------------------------------------------------------ feed status

def reading(stamp, source="Open-Meteo"):
    return {"observedAt": stamp, "relativeHumidity": 60.0, "temperatureC": 5.0, "dewPointC": 1.0, "isForecast": 0, "source": source}


def test_an_empty_feed_is_reported_so_a_quiet_forecast_means_nothing():
    feed = humidity.feed_status([], "2026-12-11 09:00:00")
    assert feed["status"] == "empty" and feed["latest"] is None and "Refresh" in feed["message"]


def test_a_feed_with_a_forecast_ahead_is_ok():
    feed = humidity.feed_status([reading("2026-12-10 09:00:00"), reading("2026-12-14 09:00:00")], "2026-12-11 09:00:00")
    assert feed["status"] == "ok" and feed["hoursBehind"] == 0 and "past this moment" in feed["message"]
    assert feed["latest"] == "2026-12-14 09:00:00" and feed["readings"] == 2


def test_a_feed_that_stopped_hours_ago_is_stale():
    feed = humidity.feed_status([reading("2026-12-11 02:00:00")], "2026-12-11 09:00:00")
    assert feed["status"] == "stale" and feed["hoursBehind"] == 7.0 and "stopped" in feed["message"]


def test_a_feed_a_little_behind_still_counts_as_current():
    assert humidity.feed_status([reading("2026-12-11 07:00:00")], "2026-12-11 09:00:00")["status"] == "ok"
    assert humidity.feed_status([reading("2026-12-11 05:59:00")], "2026-12-11 09:00:00")["status"] == "stale"


def test_the_newest_reading_decides_whatever_the_order():
    feed = humidity.feed_status([reading("2026-12-12 00:00:00", "replay"), reading("2026-12-01 00:00:00")], "2026-12-11 09:00:00")
    assert feed["status"] == "ok" and feed["source"] == "replay"
