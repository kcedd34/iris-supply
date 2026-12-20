"""The MCP server: protocol messages, every tool against a stand-in API, and the failure paths."""
import importlib.util
import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest

SPEC = importlib.util.spec_from_file_location("rushdesk_mcp", Path(__file__).resolve().parents[2] / "mcp" / "rushdesk_mcp.py")
mcp = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(mcp)

SEEN = []
ROLE = {"manager": True}


class Api(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _send(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _route(self, method):
        SEEN.append((method, self.path, self.headers.get("Authorization")))
        length = int(self.headers.get("Content-Length") or 0)
        if length:
            self.rfile.read(length)
        path = self.path.split("?")[0].replace("/api/rushdesk/v1", "")
        if path == "/auth/login":
            return self._send(200, {"token": "tok-1"})
        if self.headers.get("Authorization") != "Bearer tok-1":
            return self._send(401, {"message": "Sign in"})
        if path == "/brief":
            return self._send(200, {"asOf": "2026-12-14 08:00:00", "actions": [
                {"id": "a1", "title": "Call Prairie", "valueAtRisk": 900.0, "decideBy": "Today", "who": {"name": "Pat"}, "issueUid": "RD-A1", "issueStatus": None},
                {"id": "a2", "title": "Pull expired", "valueAtRisk": 100.0, "decideBy": None, "who": None, "issueUid": "RD-A2", "issueStatus": "closed"}]})
        if path == "/simulate/promise":
            if "item=NOPE" in self.path:
                return self._send(404, {"message": "'NOPE' is not a basket with a recipe."})
            return self._send(200, {"name": "Winter", "quantity": 1000, "by": "2026-12-18", "oddsPct": 84, "verdict": "likely", "onPlan": True,
                                    "limiting": [], "ladder": [], "biggestSafe": 1000, "trials": 80})
        if path == "/simulate/trucks":
            truck = {"shipment": "s1", "supplierName": "Cocoa", "eta": "2026-12-12", "daysLate": 2, "gainOrders": 5, "gainValue": 100.0, "displacedLines": 0, "parts": []}
            return self._send(200, {"tried": 3, "helpful": 2, "trucks": [truck, {**truck, "shipment": "s2"}]})
        if path == "/purchasing/covered":
            return self._send(200, {"summary": {"parts": 1}, "bySupplier": [{"supplierName": "Cocoa", "value": 5}, {"supplierName": "Ribbon", "value": 3}],
                                    "parts": [{"item": "P1", "name": "Part", "lines": 2, "value": 8.0, "safe": True, "reason": "ok", "x": 1}]})
        if path.endswith("/next-lot"):
            return self._send(200, {"item": {"id": "PROD001"}, "lot": "LOT-1"})
        if path.endswith("/close") or path.endswith("/reopen"):
            return self._send(200, {"ok": True}) if ROLE["manager"] else self._send(403, {"message": "Only a manager can change this."})
        self._send(404, {"message": "no such route"})

    def do_GET(self):
        self._route("GET")

    def do_POST(self):
        self._route("POST")


@pytest.fixture(autouse=True)
def api(monkeypatch):
    server = HTTPServer(("127.0.0.1", 0), Api)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setattr(mcp, "BASE", f"http://127.0.0.1:{server.server_port}/api/rushdesk/v1")
    monkeypatch.setenv("RUSHDESK_AS_OF", "2026-12-14 08:00:00")
    mcp._token.clear()
    SEEN.clear()
    ROLE["manager"] = True
    yield
    server.shutdown()


def call(name, **arguments):
    reply = mcp.handle({"jsonrpc": "2.0", "id": 7, "method": "tools/call", "params": {"name": name, "arguments": arguments}})
    return reply["result"]


def test_initialize_announces_tools_and_a_notification_gets_no_reply():
    reply = mcp.handle({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}})
    assert reply["result"]["capabilities"] == {"tools": {}} and reply["result"]["serverInfo"]["name"] == "rushdesk"
    assert mcp.handle({"jsonrpc": "2.0", "method": "notifications/initialized"}) is None


def test_every_tool_is_listed_with_a_description_and_a_schema():
    tools = mcp.handle({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})["result"]["tools"]
    assert {t["name"] for t in tools} == {"list_actions", "can_we_ship", "which_truck_first", "stop_buying", "next_lot", "mark_done", "reopen"}
    assert all(t["description"] and t["inputSchema"]["type"] == "object" for t in tools)


def test_unknown_methods_and_tools_are_errors():
    assert mcp.handle({"jsonrpc": "2.0", "id": 3, "method": "nope"})["error"]["code"] == -32601
    assert mcp.handle({"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "nope"}})["error"]["code"] == -32602


def test_list_actions_signs_in_once_and_trims_the_answer():
    out = json.loads(call("list_actions", limit=1)["content"][0]["text"])
    assert out["actions"] == [{"id": "a1", "title": "Call Prairie", "valueAtRisk": 900.0, "decideBy": "Today", "who": "Pat", "issueUid": "RD-A1", "done": False}]
    call("list_actions")
    assert sum(1 for m, p, _ in SEEN if p.endswith("/auth/login")) == 1
    assert any("asOf=2026-12-14" in p for _, p, _ in SEEN)


def test_can_we_ship_passes_the_question_and_returns_the_odds():
    out = json.loads(call("can_we_ship", item="PROD007", quantity=1000, by="2026-12-18")["content"][0]["text"])
    assert out["oddsPct"] == 84 and out["verdict"] == "likely"
    assert any("item=PROD007" in p and "qty=1000" in p and "by=2026-12-18" in p for _, p, _ in SEEN)


def test_an_api_refusal_comes_back_as_a_tool_error_with_its_reason():
    result = call("can_we_ship", item="NOPE", quantity=1, by="2026-12-18")
    assert result["isError"] is True and "not a basket" in result["content"][0]["text"]


def test_trucks_and_buying_are_limited_to_what_was_asked():
    trucks = json.loads(call("which_truck_first", limit=1)["content"][0]["text"])
    assert len(trucks["trucks"]) == 1 and trucks["helpful"] == 2
    buying = json.loads(call("stop_buying", limit=1)["content"][0]["text"])
    assert len(buying["bySupplier"]) == 1 and "x" not in buying["parts"][0]


def test_next_lot_reads_the_item_route():
    assert json.loads(call("next_lot", item="PROD001")["content"][0]["text"])["lot"] == "LOT-1"


def test_marking_done_posts_to_the_issue_and_a_viewer_is_refused():
    assert call("mark_done", issue="RD-A1")["isError"] is False
    assert any(m == "POST" and p.endswith("/issues/RD-A1/close") for m, p, _ in SEEN)
    ROLE["manager"] = False
    refused = call("reopen", issue="RD-A1")
    assert refused["isError"] is True and "manager" in refused["content"][0]["text"]


def test_bad_arguments_are_a_tool_error_not_a_crash():
    assert call("can_we_ship", item="PROD007")["isError"] is True


def test_an_expired_token_signs_in_again():
    mcp._token["value"] = "stale"
    assert json.loads(call("list_actions")["content"][0]["text"])["actions"]
    assert mcp._token["value"] == "tok-1"
