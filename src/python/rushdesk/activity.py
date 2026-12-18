"""The activity log: who tracked, finished or reopened an issue from RushDesk, with the open list before and after.

The log lives in a mapping (the global ^RushDesk.Log in IRIS), so the logic runs and is tested without IRIS.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Callable, Iterable

KINDS = ("tracked", "done", "reopened")
MAX_ENTRIES = 500
OURS = ("HUM-", "RD-")


def _rows(execute, sql, *params):
    return list(execute(sql, *params))


def _value(raw) -> float:
    try:
        return float(json.loads(raw or "{}").get("value") or 0)
    except (TypeError, ValueError, AttributeError):
        return 0.0


def snapshot(execute: Callable[..., Iterable]) -> dict:
    """The open issues RushDesk raised: how many, and the dollars they put at risk."""
    count, value = 0, 0.0
    for uid, status, data in _rows(execute, "SELECT uid, status, issueData FROM SC_Data.Issue"):
        if not str(uid).startswith(OURS) or (status or "open") == "closed":
            continue
        count += 1
        value += _value(data)
    return {"open": count, "value": round(value, 2)}


def _issue(execute, uid: str) -> dict:
    rows = _rows(execute, "SELECT description, issueData, issueCategory FROM SC_Data.Issue WHERE uid = ?", uid)
    if not rows:
        return {"title": uid, "value": 0.0, "category": None}
    return {"title": rows[0][0] or uid, "value": _value(rows[0][1]), "category": rows[0][2]}


def record(store, execute, kind: str, uid: str, user: str, before: dict | None, now: float) -> dict:
    """Writes one entry. The after figures are read now, so they show what SCO holds once the change is made."""
    if kind not in KINDS:
        raise ValueError(f"kind must be one of {', '.join(KINDS)}")
    after = snapshot(execute)
    entry = {"at": datetime.fromtimestamp(now, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "user": user or "open",
             "kind": kind, "uid": uid, **_issue(execute, uid), "before": before or after, "after": after}
    key = f"{int(now * 1000):015d}"
    while key in store:
        key = f"{int(key) + 1:015d}"
    store[key] = json.dumps(entry)
    keys = sorted(store)
    for old in keys[:-MAX_ENTRIES]:
        del store[old]
    return entry


def recent(store, limit: int = 50) -> dict:
    keys = sorted(store, reverse=True)
    items = [json.loads(store[k]) for k in keys[:max(1, min(limit, MAX_ENTRIES))]]
    done = [e for e in items if e["kind"] == "done"]
    return {"entries": items, "total": len(keys),
            "summary": {"done": len(done), "value": round(sum(e["value"] for e in done), 2),
                        "tracked": sum(1 for e in items if e["kind"] == "tracked"),
                        "reopened": sum(1 for e in items if e["kind"] == "reopened")},
            "note": "The last changes made from RushDesk. Closing or reopening an issue here is written to SCO Issue Management."}
