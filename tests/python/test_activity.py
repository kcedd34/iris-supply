"""The activity log: what was tracked, finished or reopened, with the open list before and after."""
import json
import sqlite3

import pytest

from rushdesk import activity, runtime

NOW = 1_800_000_000.0


class Db:
    """An in-memory SC_Data.Issue table with a helper to add or replace one issue."""

    def __init__(self):
        self.conn = sqlite3.connect(":memory:")
        self.conn.execute("ATTACH ':memory:' AS SC_Data")
        self.conn.execute("CREATE TABLE SC_Data.Issue (uid, status, description, issueData, issueCategory)")

    def put(self, uid, status="open", value=100, title=None, category="Supplier"):
        self.conn.execute("DELETE FROM SC_Data.Issue WHERE uid = ?", (uid,))
        self.conn.execute("INSERT INTO SC_Data.Issue VALUES (?,?,?,?,?)",
                          (uid, status, title or f"Issue {uid}", json.dumps({"value": value}), category))

    def execute(self, sql, *params):
        return self.conn.execute(sql, params).fetchall()


@pytest.fixture
def issues():
    return Db()


def ex(db):
    return db.execute


def test_the_snapshot_counts_only_open_issues_raised_by_rushdesk(issues):
    issues.put("RD-1", value=500)
    issues.put("HUM-1", value=250)
    issues.put("RD-2", "closed", 900)
    issues.put("SCO-9", value=700)
    assert activity.snapshot(ex(issues)) == {"open": 2, "value": 750.0}


def test_an_issue_with_unreadable_data_counts_as_zero_dollars(issues):
    issues.conn.execute("INSERT INTO SC_Data.Issue VALUES ('RD-3','open','x','not json','Orders')")
    assert activity.snapshot(ex(issues)) == {"open": 1, "value": 0.0}


def test_marking_done_records_who_what_and_the_list_before_and_after(issues):
    store = {}
    issues.put("RD-1", value=500)
    issues.put("RD-2", value=300)
    before = activity.snapshot(ex(issues))
    issues.put("RD-1", "closed", 500)
    entry = activity.record(store, ex(issues), "done", "RD-1", "demo", before, NOW)
    assert entry["kind"] == "done" and entry["user"] == "demo" and entry["uid"] == "RD-1"
    assert entry["title"] == "Issue RD-1" and entry["value"] == 500.0 and entry["category"] == "Supplier"
    assert entry["before"] == {"open": 2, "value": 800.0} and entry["after"] == {"open": 1, "value": 300.0}


def test_tracking_adds_to_the_open_list(issues):
    store = {}
    before = activity.snapshot(ex(issues))
    issues.put("RD-5", value=120)
    entry = activity.record(store, ex(issues), "tracked", "RD-5", "demo", before, NOW)
    assert entry["before"]["open"] == 0 and entry["after"] == {"open": 1, "value": 120.0}


def test_an_entry_without_a_before_shows_no_change(issues):
    issues.put("RD-1")
    entry = activity.record({}, ex(issues), "reopened", "RD-1", "", None, NOW)
    assert entry["before"] == entry["after"] and entry["user"] == "open"


def test_an_unknown_kind_is_refused(issues):
    with pytest.raises(ValueError):
        activity.record({}, ex(issues), "deleted", "RD-1", "demo", None, NOW)


def test_an_issue_that_is_gone_is_still_logged_by_its_id(issues):
    entry = activity.record({}, ex(issues), "done", "RD-404", "demo", None, NOW)
    assert entry["title"] == "RD-404" and entry["value"] == 0.0


def test_the_list_is_newest_first_with_a_summary(issues):
    store = {}
    for i, kind in enumerate(["tracked", "done", "done", "reopened"]):
        issues.put(f"RD-{i}", value=100 * (i + 1))
        activity.record(store, ex(issues), kind, f"RD-{i}", "demo", None, NOW + i)
    out = activity.recent(store)
    assert [e["uid"] for e in out["entries"]] == ["RD-3", "RD-2", "RD-1", "RD-0"]
    assert out["summary"] == {"done": 2, "value": 500.0, "tracked": 1, "reopened": 1}
    assert out["total"] == 4


def test_two_entries_in_the_same_millisecond_both_survive(issues):
    store = {}
    for uid in ("RD-1", "RD-2"):
        issues.put(uid)
        activity.record(store, ex(issues), "done", uid, "demo", None, NOW)
    assert len(store) == 2


def test_the_log_keeps_only_the_latest_entries(issues, monkeypatch):
    monkeypatch.setattr(activity, "MAX_ENTRIES", 3)
    store = {}
    for i in range(5):
        issues.put(f"RD-{i}")
        activity.record(store, ex(issues), "done", f"RD-{i}", "demo", None, NOW + i)
    assert [e["uid"] for e in activity.recent(store)["entries"]] == ["RD-4", "RD-3", "RD-2"]


def test_the_list_can_be_limited(issues):
    store = {}
    for i in range(4):
        issues.put(f"RD-{i}")
        activity.record(store, ex(issues), "done", f"RD-{i}", "demo", None, NOW + i)
    assert len(activity.recent(store, 2)["entries"]) == 2


def test_an_empty_log_lists_nothing(issues):
    out = activity.recent({})
    assert out["entries"] == [] and out["summary"]["done"] == 0


def test_the_runtime_routes_the_three_steps(issues):
    store = {}
    issues.put("RD-1", value=40)
    snap = runtime.activity_handle("snapshot", {}, store, ex(issues), NOW)
    assert snap == {"status": 200, "body": {"open": 1, "value": 40.0}}
    rec = runtime.activity_handle("record", {"kind": "done", "uid": "RD-1", "user": "demo", "before": snap["body"]}, store, ex(issues), NOW)
    assert rec["status"] == 200 and rec["body"]["kind"] == "done"
    assert runtime.activity_handle("list", {}, store, ex(issues), NOW)["body"]["total"] == 1


def test_the_runtime_refuses_a_bad_kind_and_an_unknown_step(issues):
    assert runtime.activity_handle("record", {"kind": "x", "uid": "RD-1"}, {}, ex(issues), NOW)["status"] == 400
    assert runtime.activity_handle("wipe", {}, {}, ex(issues), NOW)["status"] == 400


def test_the_new_queries_are_routed_by_the_runtime(execute):
    cfg = {"warehouse": "LOC-WARE-001", "minShelfDays": 21}
    assert runtime.handle("simulate-trucks", {}, "2026-12-11 09:00:00", cfg, execute)["helpful"] > 0
    assert runtime.handle("stop-buying", {}, "2026-12-11 09:00:00", cfg, execute)["summary"]["parts"] > 0
    assert runtime.handle("stop-buying", {"horizonDays": "60"}, "2026-12-11 09:00:00", cfg, execute)["policy"]["horizonDays"] == 60
