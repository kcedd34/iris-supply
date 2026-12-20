#!/usr/bin/env python3
"""RushDesk as an MCP server: lets an MCP client ask the warehouse questions through the REST API.

Speaks MCP over standard input and output (newline-delimited JSON-RPC), with the standard library only.
Every tool is a thin call to the RushDesk REST API, so the sign-in and the roles apply as they do in the browser:
the two tools that change something (mark_done, reopen) need a manager.

Environment: RUSHDESK_URL (default http://localhost:8080), RUSHDESK_USER and RUSHDESK_PASSWORD (default demo/demo),
RUSHDESK_AS_OF (optional, for example "2026-12-14 08:00:00").
"""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

PROTOCOL = "2024-11-05"
BASE = os.environ.get("RUSHDESK_URL", "http://localhost:8080").rstrip("/") + "/api/rushdesk/v1"
_token: dict[str, str] = {}


def _request(method: str, path: str, params: dict | None = None, body: dict | None = None, auth: bool = True) -> dict:
    query = {k: v for k, v in (params or {}).items() if v not in (None, "")}
    url = BASE + path + ("?" + urllib.parse.urlencode(query) if query else "")
    headers = {"Content-Type": "application/json"}
    if auth:
        headers["Authorization"] = "Bearer " + _sign_in()
    data = json.dumps(body).encode() if body is not None else (b"{}" if method == "POST" else None)
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data=data, method=method, headers=headers), timeout=60) as response:
            return json.loads(response.read() or b"{}")
    except urllib.error.HTTPError as err:
        if err.code == 401 and auth and "value" in _token:
            _token.clear()
            return _request(method, path, params, body, auth)
        try:
            detail = json.loads(err.read()).get("message")
        except (ValueError, AttributeError):
            detail = None
        raise RuntimeError(detail or f"RushDesk answered {err.code} for {method} {path}") from None


def _sign_in() -> str:
    if "value" not in _token:
        got = _request("POST", "/auth/login", body={"username": os.environ.get("RUSHDESK_USER", "demo"),
                                                    "password": os.environ.get("RUSHDESK_PASSWORD", "demo")}, auth=False)
        _token["value"] = got["token"]
    return _token["value"]


def _as_of() -> str | None:
    return os.environ.get("RUSHDESK_AS_OF") or None


def list_actions(limit: int = 8) -> dict:
    brief = _request("GET", "/brief", {"asOf": _as_of()})
    rows = [{"id": a["id"], "title": a["title"], "valueAtRisk": a["valueAtRisk"], "decideBy": a.get("decideBy"),
             "who": (a["who"] or {}).get("name"), "issueUid": a["issueUid"], "done": a["issueStatus"] == "closed"}
            for a in brief["actions"]]
    return {"asOf": brief["asOf"], "actions": rows[: max(1, int(limit))]}


def can_we_ship(item: str, quantity: float, by: str, min_days: int = 21) -> dict:
    got = _request("GET", "/simulate/promise", {"item": item, "qty": quantity, "by": by, "minDays": min_days, "asOf": _as_of()})
    return {k: got[k] for k in ("name", "quantity", "by", "oddsPct", "verdict", "onPlan", "limiting", "ladder", "biggestSafe")}


def which_truck_first(limit: int = 5) -> dict:
    got = _request("GET", "/simulate/trucks", {"asOf": _as_of()})
    return {"tried": got["tried"], "helpful": got["helpful"], "trucks": [
        {k: t[k] for k in ("shipment", "supplierName", "eta", "daysLate", "gainOrders", "gainValue", "displacedLines")}
        for t in got["trucks"][: max(1, int(limit))]]}


def stop_buying(limit: int = 5) -> dict:
    got = _request("GET", "/purchasing/covered", {"asOf": _as_of()})
    return {"summary": got["summary"], "bySupplier": got["bySupplier"][: max(1, int(limit))],
            "parts": [{k: p[k] for k in ("item", "name", "lines", "value", "safe", "reason")} for p in got["parts"][: max(1, int(limit))]]}


def next_lot(item: str, min_days: int | None = None) -> dict:
    return _request("GET", f"/items/{urllib.parse.quote(item)}/next-lot", {"asOf": _as_of(), "minDays": min_days})


def mark_done(issue: str) -> dict:
    return _request("POST", f"/issues/{urllib.parse.quote(issue)}/close")


def reopen(issue: str) -> dict:
    return _request("POST", f"/issues/{urllib.parse.quote(issue)}/reopen")


def _schema(props: dict, required: list[str] | None = None) -> dict:
    return {"type": "object", "properties": props, "required": required or []}


TOOLS = {
    "list_actions": (list_actions, "Today's to-do list, biggest dollars at stake first, each with who to call and by when to decide.",
                     _schema({"limit": {"type": "integer", "default": 8}})),
    "can_we_ship": (can_we_ship, "The odds of shipping a quantity of one basket by a date, with the shipments on the road delayed as their suppliers have been late before.",
                    _schema({"item": {"type": "string", "description": "Basket id, for example PROD007"}, "quantity": {"type": "number"},
                             "by": {"type": "string", "description": "Ship-by date, YYYY-MM-DD"}, "min_days": {"type": "integer", "default": 21}},
                            ["item", "quantity", "by"])),
    "which_truck_first": (which_truck_first, "The shipments on the road ranked by the store orders each one would free.",
                          _schema({"limit": {"type": "integer", "default": 5}})),
    "stop_buying": (stop_buying, "Parts the shelf already covers, with the purchase lines that can be pushed out and the suppliers to call.",
                    _schema({"limit": {"type": "integer", "default": 5}})),
    "next_lot": (next_lot, "The lot to pack next for an item, by the first-expired-first-out rule with the shelf-life minimum.",
                 _schema({"item": {"type": "string", "description": "Item id, for example PROD001"}, "min_days": {"type": "integer"}}, ["item"])),
    "mark_done": (mark_done, "Marks an action done by closing its SCO issue. Needs a manager.",
                  _schema({"issue": {"type": "string", "description": "issueUid from list_actions"}}, ["issue"])),
    "reopen": (reopen, "Reopens an action marked done. Needs a manager.",
               _schema({"issue": {"type": "string", "description": "issueUid from list_actions"}}, ["issue"])),
}


def handle(message: dict) -> dict | None:
    method, ident = message.get("method"), message.get("id")
    if ident is None:                                    # a notification: no reply
        return None
    if method == "initialize":
        result = {"protocolVersion": PROTOCOL, "capabilities": {"tools": {}}, "serverInfo": {"name": "rushdesk", "version": "1.0.0"}}
    elif method == "tools/list":
        result = {"tools": [{"name": n, "description": d, "inputSchema": s} for n, (_, d, s) in TOOLS.items()]}
    elif method == "tools/call":
        params = message.get("params") or {}
        entry = TOOLS.get(params.get("name"))
        if entry is None:
            return {"jsonrpc": "2.0", "id": ident, "error": {"code": -32602, "message": f"Unknown tool {params.get('name')}"}}
        try:
            text, failed = json.dumps(entry[0](**(params.get("arguments") or {})), indent=1), False
        except (RuntimeError, TypeError, OSError) as err:
            text, failed = str(err), True
        result = {"content": [{"type": "text", "text": text}], "isError": failed}
    elif method == "ping":
        result = {}
    else:
        return {"jsonrpc": "2.0", "id": ident, "error": {"code": -32601, "message": f"Method not found: {method}"}}
    return {"jsonrpc": "2.0", "id": ident, "result": result}


def main() -> None:
    for line in sys.stdin:
        if not line.strip():
            continue
        try:
            reply = handle(json.loads(line))
        except json.JSONDecodeError:
            reply = {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Parse error"}}
        if reply is not None:
            sys.stdout.write(json.dumps(reply) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    main()
