"""Sign-in: passwords, tokens, roles and the lockout."""
import json

import pytest

from rushdesk import auth

NOW = 1_800_000_000.0


@pytest.fixture
def store(monkeypatch):
    monkeypatch.setattr(auth, "ITERATIONS", 1000)     # real strength is not what these tests are about
    s = {}
    auth.seed(s)
    return s


def token_of(store, user="demo", password="demo", now=NOW):
    status, body = auth.login(store, user, password, now)
    assert status == 200
    return body["token"]


# ------------------------------------------------------------------------------------------------ passwords

def test_a_password_is_stored_salted_and_hashed():
    one, two = auth.hash_password("secret", iterations=1000), auth.hash_password("secret", iterations=1000)
    assert one != two and "secret" not in one
    assert auth.verify_password("secret", one) and auth.verify_password("secret", two)


def test_a_wrong_or_damaged_password_never_verifies():
    stored = auth.hash_password("secret", iterations=1000)
    assert not auth.verify_password("Secret", stored)
    assert not auth.verify_password("secret", "garbage")
    assert not auth.verify_password("secret", stored[:-3] + "xyz")


def test_users_are_validated(store):
    for bad in [("", "pass1", "viewer"), ("two words", "pass1", "viewer"), ("ann", "pw", "viewer"), ("ann", "pass1", "root")]:
        with pytest.raises(ValueError):
            auth.set_user(store, *bad)
    assert auth.set_user(store, " Ann ", "pass1", "viewer") == {"name": "ann", "role": "viewer"}
    assert "pass1" not in store["user|ann"]


def test_seeding_only_happens_on_an_empty_store(store):
    assert auth.seed(store) == []
    assert auth.seed({}) == ["demo", "guest"]
    store["user|demo"] = store["user|demo"]
    auth.set_user(store, "demo", "changed", "manager")
    assert auth.seed(store) == []
    assert auth.login(store, "demo", "changed", NOW)[0] == 200
    assert auth.login(store, "demo", "demo", NOW)[0] == 401


# ---------------------------------------------------------------------------------------------------- login

def test_the_demo_accounts_sign_in(store):
    status, body = auth.login(store, "demo", "demo", NOW)
    assert status == 200 and body["user"] == {"name": "demo", "role": "manager"}
    assert body["expiresAt"] == int(NOW + auth.TOKEN_SECONDS)
    assert auth.login(store, "guest", "guest", NOW)[1]["user"]["role"] == "viewer"


def test_the_user_name_ignores_case_and_spaces(store):
    assert auth.login(store, "  DEMO ", "demo", NOW)[0] == 200


def test_the_password_is_case_sensitive(store):
    assert auth.login(store, "demo", "DEMO", NOW)[0] == 401


def test_unknown_user_and_wrong_password_look_the_same(store):
    a = auth.login(store, "nobody", "whatever", NOW)
    b = auth.login(store, "demo", "whatever", NOW)
    assert a == b and a[0] == 401 and a[1]["error"] == "invalid_credentials"


def test_empty_fields_are_a_bad_request(store):
    assert auth.login(store, "", "x", NOW)[0] == 400
    assert auth.login(store, "demo", "", NOW)[0] == 400
    assert auth.login(store, "demo", None, NOW)[0] == 400


def test_five_wrong_passwords_lock_the_account_for_a_while(store):
    for i in range(auth.MAX_FAILS):
        assert auth.login(store, "demo", "nope", NOW + i)[0] == 401
    status, body = auth.login(store, "demo", "demo", NOW + 10)       # even the right one is refused while locked
    assert status == 429 and body["error"] == "too_many_attempts" and body["retryAfter"] > 0
    assert auth.login(store, "demo", "demo", NOW + auth.LOCK_SECONDS + 10)[0] == 200


def test_a_good_login_clears_the_failures(store):
    for i in range(3):
        auth.login(store, "demo", "nope", NOW + i)
    assert auth.login(store, "demo", "demo", NOW + 5)[0] == 200
    assert "fail|demo" not in store
    for i in range(4):
        assert auth.login(store, "demo", "nope", NOW + 10 + i)[0] == 401


def test_failures_of_one_user_do_not_lock_another(store):
    for i in range(auth.MAX_FAILS):
        auth.login(store, "demo", "nope", NOW + i)
    assert auth.login(store, "guest", "guest", NOW + 6)[0] == 200


# ---------------------------------------------------------------------------------------------------- tokens

def test_a_token_names_its_user_until_it_expires(store):
    token = token_of(store)
    assert auth.verify_token(store, token, NOW + 60)["name"] == "demo"
    assert auth.verify_token(store, token, NOW + auth.TOKEN_SECONDS + 1) is None


def test_a_forged_or_altered_token_is_refused(store):
    token = token_of(store, "guest", "guest")
    body, sig = token.split(".")
    claim = json.loads(auth._unb64(body))
    claim["r"] = "manager"
    forged = auth._b64(json.dumps(claim).encode()) + "." + sig
    assert auth.verify_token(store, forged, NOW) is None
    assert auth.verify_token(store, token[:-2] + "xx", NOW) is None
    assert auth.verify_token(store, "", NOW) is None and auth.verify_token(store, "a.b", NOW) is None


def test_a_token_from_another_installation_is_refused(store):
    other = {}
    auth.seed(other)
    other_token = auth.login(other, "demo", "demo", NOW)[1]["token"]
    assert auth.verify_token(store, other_token, NOW) is None


def test_a_removed_account_or_a_changed_role_ends_the_token(store):
    token = token_of(store, "guest", "guest")
    auth.set_user(store, "guest", "guest", "manager")
    assert auth.verify_token(store, token, NOW) is None
    del store["user|guest"]
    assert auth.verify_token(store, token, NOW) is None


# -------------------------------------------------------------------------------------------- authorization

def test_public_routes_need_no_token(store):
    for method, path in [("GET", "/v1/health"), ("GET", "/v1/openapi"), ("GET", "/v1/auth/config"), ("POST", "/v1/auth/login"), ("OPTIONS", "/v1/brief")]:
        assert auth.check(store, None, method, path, NOW)[0] == 200


def test_everything_else_needs_a_token(store):
    for path in ["/v1/brief", "/v1/simulate/hold", "/v1/auth/me", "/v1/items/PART003/next-lot"]:
        status, body, user = auth.check(store, None, "GET", path, NOW)
        assert status == 401 and body["error"] == "unauthorized" and user is None
    assert auth.check(store, "Bearer nonsense", "GET", "/v1/brief", NOW)[0] == 401
    assert auth.check(store, "Basic abc", "GET", "/v1/brief", NOW)[0] == 401


def test_a_valid_token_reads_and_the_path_is_normalised(store):
    header = f"Bearer {token_of(store)}"
    assert auth.check(store, header, "GET", "/v1/brief", NOW)[2]["name"] == "demo"
    assert auth.check(store, header.replace("Bearer", "bearer"), "get", "v1/brief/?asOf=2026-12-14", NOW)[0] == 200


def test_a_viewer_reads_but_cannot_change_anything(store):
    header = f"Bearer {token_of(store, 'guest', 'guest')}"
    assert auth.check(store, header, "GET", "/v1/brief", NOW)[0] == 200
    for path in ["/v1/humidity/refresh", "/v1/issues/X/close", "/v1/actions/a/track"]:
        status, body, _ = auth.check(store, header, "POST", path, NOW)
        assert status == 403 and body["error"] == "forbidden"


def test_a_manager_can_change_things(store):
    header = f"Bearer {token_of(store)}"
    assert auth.check(store, header, "POST", "/v1/issues/X/close", NOW)[0] == 200


# ------------------------------------------------------------------------------------------- runtime wiring

from rushdesk import runtime  # noqa: E402


def step(store, action, params=None, mode="on", hint="on", now=NOW):
    return runtime.auth_handle(action, params or {}, store, mode, hint, now)


def test_the_screen_is_told_whether_to_ask_and_which_demo_accounts_exist(store):
    body = step(store, "config")["body"]
    assert body["enabled"] is True
    assert [a["name"] for a in body["accounts"]] == ["demo", "guest"]
    assert step(store, "config", hint="off")["body"] == {"enabled": True}
    assert step(store, "config", mode="off")["body"] == {"enabled": False}


def test_a_demo_account_with_a_changed_password_is_no_longer_shown(store):
    auth.set_user(store, "demo", "new-password", "manager")
    assert [a["name"] for a in step(store, "config")["body"]["accounts"]] == ["guest"]
    assert step(store, "login", {"username": "demo", "password": "demo"})["status"] == 401
    assert step(store, "login", {"username": "demo", "password": "new-password"})["status"] == 200


def test_login_me_and_check_agree(store):
    answer = step(store, "login", {"username": "demo", "password": "demo"})
    assert answer["status"] == 200
    header = f"Bearer {answer['body']['token']}"
    assert step(store, "me", {"authorization": header})["body"]["user"]["name"] == "demo"
    assert step(store, "check", {"authorization": header, "method": "POST", "path": "/v1/issues/X/close"})["status"] == 200
    assert step(store, "check", {"authorization": "", "method": "GET", "path": "/v1/brief"})["status"] == 401
    assert step(store, "me", {})["status"] == 401


def test_with_sign_in_off_everything_is_open_and_login_is_refused(store):
    assert step(store, "check", {"method": "POST", "path": "/v1/issues/X/close"}, mode="off")["status"] == 200
    assert step(store, "me", {}, mode="off")["body"]["user"]["role"] == "manager"
    assert step(store, "login", {"username": "demo", "password": "demo"}, mode="off")["status"] == 400


def test_accounts_are_created_through_the_runtime(store):
    assert step(store, "setuser", {"name": "sam", "password": "long enough", "role": "manager"})["body"] == {"name": "sam", "role": "manager"}
    assert step(store, "login", {"username": "sam", "password": "long enough"})["status"] == 200
    bad = step(store, "setuser", {"name": "sam", "password": "x", "role": "manager"})
    assert bad["status"] == 400 and "4 characters" in bad["body"]["message"]


def test_an_unknown_step_is_a_bad_request(store):
    assert step(store, "dance")["status"] == 400
