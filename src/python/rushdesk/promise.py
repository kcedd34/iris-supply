"""Can we ship N baskets of one product by a date, and how likely is it?

The open orders due by that date are allocated first, in ship-by order, and the new request goes last. The shipments on the
road are then delayed by a number of days drawn from each supplier's own past lateness, many times over, and the plan is
rerun each time. The odds are the share of those runs in which the request is still covered whole. The draw is seeded from
the question, so the same question always gets the same answer.
"""
from __future__ import annotations

import random
import zlib
from collections import Counter, defaultdict
from datetime import date, timedelta
from typing import Callable, Iterable

from . import delivery, lots as lots_mod, whatif

TRIALS = 80
MAX_HORIZON_DAYS = 120
LADDER = (0.5, 0.75, 1.25, 1.5)


def late_history(execute) -> dict[str, list[int]]:
    """Days each supplier's past deliveries arrived after the requested date (0 when on time)."""
    out = defaultdict(list)
    for row in list(execute(delivery.SQL_DELIVERED)):
        supplier, actual, committed, placed, requested = row[2], row[7], row[8], row[9], row[10]
        got = delivery.compute({"delivered": actual, "requested": requested, "committed": committed, "placed": placed})
        out[supplier].append(got["days_late"])
    return out


def _request_line(item: str, quantity: float, by: date) -> dict:
    return {"line": "promise", "order": "promise", "customer": "New request", "basket": item, "quantity": quantity,
            "shipBy": by, "value": 0.0}


def _scenarios(inbound: list[dict], history: dict[str, list[int]], trials: int, seed: int) -> list[list[dict]]:
    rng = random.Random(seed)
    out = []
    for _ in range(trials):
        out.append([{**e, "from": e["from"] + timedelta(days=rng.choice(history[e["supplier"]]))}
                    if history.get(e["supplier"]) else e for e in inbound])
    return out


def _run(lines, boms, stock, scenarios, request, stamp, days) -> tuple[int, Counter]:
    covered, blocked = 0, Counter()
    for inbound in scenarios:
        result = whatif.allocate(lines + [request], boms, stock + inbound, stamp, days)
        last = result[-1]
        if last["covered"]:
            covered += 1
        else:
            for miss in last["blockedBy"]:
                blocked[miss["item"]] += 1
    return covered, blocked


def promise(execute: Callable[..., Iterable], as_of: str, cfg: dict, item: str, quantity, by, min_days: int | None = None,
            trials: int = TRIALS) -> tuple[int, dict]:
    if not item:
        return 400, {"error": "bad_request", "message": "item is required, for example PROD001"}
    try:
        qty = float(quantity)
        due = whatif._date_arg(by, "by")
    except ValueError as err:
        message = str(err) if "must look" in str(err) else "quantity must be a number"
        return 400, {"error": "bad_request", "message": message}
    if qty <= 0:
        return 400, {"error": "bad_request", "message": "quantity must be greater than zero"}
    stamp = lots_mod.parse_ts(as_of if len(as_of) > 10 else as_of + " 00:00:00")
    now = stamp.date()
    if due < now:
        return 400, {"error": "bad_request", "message": f"by must be on or after {now}"}
    horizon = min((due - now).days, MAX_HORIZON_DAYS)
    boms = whatif.load_boms(execute)
    if item not in boms:
        return 404, {"error": "item_not_found", "message": f"'{item}' is not a basket with a recipe.", "item": item}
    days = cfg["minShelfDays"] if min_days is None else min_days
    lines = [l for l in whatif.load_lines(execute, now, horizon) if l["shipBy"] <= due]
    stock = whatif.stock_entries(execute, cfg["warehouse"])
    inbound = whatif.inbound_entries(execute, now)
    history = late_history(execute)
    seed = zlib.crc32(f"{item}|{qty}|{due}|{days}|{stamp:%Y%m%d%H}".encode())
    scenarios = _scenarios(inbound, history, trials, seed)
    on_plan = [inbound]                               # every shipment on its estimated day

    def odds(n: float) -> dict:
        request = _request_line(item, n, due)
        planned, _ = _run(lines, boms, stock, on_plan, request, stamp, days)
        covered, blocked = _run(lines, boms, stock, scenarios, request, stamp, days)
        return {"quantity": round(n), "oddsPct": round(100.0 * covered / trials), "onPlan": bool(planned), "blocked": blocked}

    main = odds(qty)
    names = {r[0]: r[1] for r in list(execute("SELECT uid, name FROM SC_Data.Product"))}
    limiting = [{"item": part, "name": names.get(part, part), "sharePct": round(100.0 * count / trials)}
                for part, count in main["blocked"].most_common(3)]
    ladder = []
    for factor in LADDER:
        row = odds(max(1.0, qty * factor))
        ladder.append({"quantity": row["quantity"], "oddsPct": row["oddsPct"], "onPlan": row["onPlan"]})
    ladder.append({"quantity": main["quantity"], "oddsPct": main["oddsPct"], "onPlan": main["onPlan"]})
    ladder.sort(key=lambda r: r["quantity"])
    pct = main["oddsPct"]
    verdict = "likely" if pct >= 80 else "possible" if pct >= 40 else "unlikely"
    biggest_safe = max((r["quantity"] for r in ladder if r["oddsPct"] >= 80), default=None)
    return 200, {
        "asOf": lots_mod.fmt(stamp), "item": item, "name": names.get(item, item), "quantity": main["quantity"], "by": due.isoformat(),
        "oddsPct": pct, "verdict": verdict, "onPlan": main["onPlan"], "trials": trials, "ordersAhead": len({l["order"] for l in lines}),
        "limiting": limiting, "ladder": ladder, "biggestSafe": biggest_safe,
        "policy": {"minShelfDays": days},
        "note": "The open orders due by that date are served first. Each shipment on the road is delayed by a number of days drawn from "
                "its supplier's own past lateness, and the plan is rerun %d times. Nothing is written to SCO." % trials}
