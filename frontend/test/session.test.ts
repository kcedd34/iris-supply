import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { get, post } from "../src/api/client";
import { authHeader, clearSession, readSession, saveSession, SIGNED_OUT } from "../src/state/session";

const session = (over = {}) => ({ token: "t.k", expiresAt: Math.floor(Date.now() / 1000) + 3600, user: { name: "demo", role: "manager" as const }, ...over });

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("session storage", () => {
  it("keeps a session and gives it back", () => {
    saveSession(session());
    expect(readSession()?.user.name).toBe("demo");
  });

  it("drops an expired session", () => {
    saveSession(session({ expiresAt: 1 }));
    expect(readSession()).toBeNull();
    expect(localStorage.getItem("rushdesk.session")).toBeNull();
  });

  it("ignores damaged data", () => {
    localStorage.setItem("rushdesk.session", "{not json");
    expect(readSession()).toBeNull();
  });

  it("builds the header only when signed in", () => {
    expect(authHeader()).toEqual({});
    saveSession(session());
    expect(authHeader()).toEqual({ Authorization: "Bearer t.k" });
    clearSession();
    expect(authHeader()).toEqual({});
  });
});

describe("the API client and the token", () => {
  const answer = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

  it("sends the token on reads and writes", async () => {
    saveSession(session());
    const fetchMock = answer(200, { ok: true });
    vi.stubGlobal("fetch", fetchMock);
    await get("/brief");
    await post("/issues/x/close");
    const sent = fetchMock.mock.calls.map((c) => (c as unknown as [string, RequestInit])[1].headers as Record<string, string>);
    expect(sent.every((h) => h.Authorization === "Bearer t.k")).toBe(true);
  });

  it("drops the session and says so when the server answers 401", async () => {
    saveSession(session());
    vi.stubGlobal("fetch", answer(401, { error: "unauthorized", message: "Sign in to use RushDesk." }));
    const seen = vi.fn();
    window.addEventListener(SIGNED_OUT, seen);
    await expect(get("/brief", {}, true)).rejects.toThrow("Sign in to use RushDesk.");
    expect(readSession()).toBeNull();
    expect(seen).toHaveBeenCalledTimes(1);
    window.removeEventListener(SIGNED_OUT, seen);
  });

  it("does not hide a 401 behind the tolerant mode", async () => {
    vi.stubGlobal("fetch", answer(401, { error: "unauthorized", message: "no" }));
    await expect(get("/x", {}, true)).rejects.toThrow("no");
  });
});
