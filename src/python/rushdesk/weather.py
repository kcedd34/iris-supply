"""Humidity readings, episodes and lot exposure. No IRIS dependency: everything here is plain Python."""
from __future__ import annotations

import csv
import json
from datetime import datetime, timedelta

FMT = "%Y-%m-%d %H:%M:%S"
INDOOR_BASE_RH = 45.0  # relative humidity the building holds when it is sealed


def parse_stamp(text: str) -> datetime:
    return datetime.strptime(text.replace("T", " ")[:19] if len(text) > 16 else text.replace("T", " ") + ":00", FMT)


def fmt(moment: datetime) -> str:
    return moment.strftime(FMT)


def parse_open_meteo(payload: dict | str, as_of: str | None = None, source: str = "open-meteo") -> list[dict]:
    """Turns an Open-Meteo hourly response into readings. Hours after ``as_of`` are flagged as forecast."""
    if isinstance(payload, str):
        payload = json.loads(payload)
    hourly = payload.get("hourly") or {}
    times = hourly.get("time") or []
    humidity = hourly.get("relative_humidity_2m") or []
    temperature = hourly.get("temperature_2m") or [None] * len(times)
    dew = hourly.get("dew_point_2m") or [None] * len(times)
    readings = []
    for stamp, rh, temp, dp in zip(times, humidity, temperature, dew):
        if rh is None:
            continue
        observed = fmt(parse_stamp(stamp))
        readings.append({
            "observedAt": observed,
            "relativeHumidity": float(rh),
            "temperatureC": None if temp is None else float(temp),
            "dewPointC": None if dp is None else float(dp),
            "isForecast": 1 if as_of and observed > as_of else 0,
            "source": source,
        })
    return readings


def read_replay(path: str, as_of: str | None = None) -> list[dict]:
    """Reads the recorded series shipped with the application (data/weather/harrisburg-hourly.csv)."""
    readings = []
    with open(path, newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            observed = row["observedAt"]
            readings.append({
                "observedAt": observed,
                "relativeHumidity": float(row["relativeHumidity"]),
                "temperatureC": float(row["temperatureC"]) if row.get("temperatureC") else None,
                "dewPointC": float(row["dewPointC"]) if row.get("dewPointC") else None,
                "isForecast": 1 if as_of and observed > as_of else int(row.get("isForecast") or 0),
                "source": "replay",
            })
    return readings


def episodes(readings: list[dict], high: float, min_hours: int, merge_gap_hours: int = 0) -> list[dict]:
    """Damp spells: runs of consecutive hours at or above ``high``.

    Runs separated by no more than ``merge_gap_hours`` dry hours belong to one spell, because stock that
    got damp does not dry out in a few hours. A spell needs at least ``min_hours`` damp hours in total.
    """
    ordered = sorted(readings, key=lambda r: r["observedAt"])
    runs: list[list[dict]] = []
    current: list[dict] = []
    previous: datetime | None = None
    for reading in ordered:
        moment = parse_stamp(reading["observedAt"])
        contiguous = previous is not None and moment - previous == timedelta(hours=1)
        if reading["relativeHumidity"] >= high:
            if current and not contiguous:
                runs.append(current)
                current = []
            current.append(reading)
        elif current:
            runs.append(current)
            current = []
        previous = moment
    if current:
        runs.append(current)
    spells: list[list[dict]] = []
    for run in runs:
        if spells:
            last_end = parse_stamp(spells[-1][-1]["observedAt"])
            gap = (parse_stamp(run[0]["observedAt"]) - last_end).total_seconds() / 3600 - 1
            if gap <= merge_gap_hours:
                spells[-1].extend(run)
                continue
        spells.append(list(run))
    result = []
    for spell in spells:
        if len(spell) < min_hours:
            continue
        values = [r["relativeHumidity"] for r in spell]
        peak = max(values)
        start = parse_stamp(spell[0]["observedAt"])
        end = parse_stamp(spell[-1]["observedAt"])
        result.append({
            "start": spell[0]["observedAt"],
            "end": spell[-1]["observedAt"],
            "hours": len(spell),
            "spanHours": int((end - start).total_seconds() / 3600) + 1,
            "peak": peak,
            "average": round(sum(values) / len(values), 1),
            "peakAt": next(r["observedAt"] for r in spell if r["relativeHumidity"] == peak),
        })
    return result


def relevant(found: list[dict], as_of: str, horizon_hours: int) -> list[dict]:
    """Keeps the episodes Sam can still act on: running now, or starting within the horizon."""
    now = parse_stamp(as_of)
    limit = now + timedelta(hours=horizon_hours)
    kept = []
    for episode in found:
        start = parse_stamp(episode["start"])
        end = parse_stamp(episode["end"]) + timedelta(hours=1)
        if start <= now < end:
            state = "active"
        elif now < start <= limit:
            state = "upcoming"
        else:
            continue
        kept.append({**episode, "state": state, "startsInHours": max(0, round((start - now).total_seconds() / 3600))})
    return kept


def classify(episode: dict, critical: float, long_hours: int = 24) -> dict:
    """SCO scale: 1 is the most critical. 1-2 shows as High, 3 as Medium, 4-5 as Low."""
    severe = episode["peak"] >= critical or episode["hours"] >= long_hours
    if episode["state"] == "active":
        urgency = 1
    elif episode["startsInHours"] <= 24:
        urgency = 2
    else:
        urgency = 3
    return {"severity": 1 if severe else 2, "urgency": urgency, "label": "Critical" if severe else "High"}


def issue_uid(episode: dict, location: str) -> str:
    return "HUM-" + episode["start"].replace("-", "").replace(":", "").replace(" ", "")[:10] + "-" + location


def zone_rh(outside_rh: float, exposure: float) -> float:
    """Humidity inside a zone: the building's baseline pulled towards the outside air by the zone's exposure."""
    return round(INDOOR_BASE_RH + exposure * (outside_rh - INDOOR_BASE_RH), 1)


def lot_risk(sensitivity: float, exposure: float, peak_rh: float) -> float:
    """0 to 1. Soft goods start to suffer above about 55% and are lost around 95%."""
    stress = (zone_rh(peak_rh, exposure) - 55.0) / 40.0
    return round(max(0.0, min(1.0, stress)) * sensitivity, 2)


def risk_label(score: float) -> str:
    return "High" if score >= 0.5 else "Medium" if score >= 0.25 else "Low"


def rank_lots(lots: list[dict], peak_rh: float, limit: int = 25) -> list[dict]:
    """Scores each lot (needs sensitivity, exposure) and returns the riskiest first, skipping the safe ones."""
    scored = []
    for lot in lots:
        score = lot_risk(lot["sensitivity"], lot["exposure"], peak_rh)
        if score <= 0:
            continue
        scored.append({**lot, "risk": score, "label": risk_label(score), "zoneRh": zone_rh(peak_rh, lot["exposure"])})
    scored.sort(key=lambda l: (-l["risk"], -(l.get("quantity") or 0), l["lotId"]))
    return scored[:limit]


def recommendation(lots: list[dict]) -> str:
    """One sentence for the issue: where to move what."""
    high = [l for l in lots if l["label"] == "High"]
    if not high:
        return "No lot is at high risk. Keep the dock doors closed during the episode."
    zones = sorted({l["zoneName"] for l in high})
    items = sorted({l["productName"] for l in high})[:4]
    return (f"Move {', '.join(items)} out of {', '.join(zones)} into the climate cage or the packing line "
            "before the episode starts, and keep the dock doors closed.")


def open_meteo_path(latitude: float, longitude: float, past_days: int = 22, forecast_days: int = 16) -> str:
    """Path and query of the Open-Meteo forecast call that returns the recent past and the days ahead in one answer."""
    return ("/v1/forecast?latitude={lat}&longitude={lon}&hourly=relative_humidity_2m,temperature_2m,dew_point_2m"
            "&past_days={past}&forecast_days={ahead}&timezone=America%2FNew_York"
            ).format(lat=latitude, lon=longitude, past=past_days, ahead=forecast_days)
