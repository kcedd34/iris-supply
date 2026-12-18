import { expect, test } from "@playwright/test";

const API = "/api/rushdesk/v1";

test.describe("next-lot API contract", () => {
  test("returns the next lot with the fields a client needs", async ({ request }) => {
    const r = await request.get(`${API}/items/PART003/next-lot`);
    expect(r.status()).toBe(200);
    const body = await r.json();
    expect(body.item).toMatchObject({ id: "PART003", name: "Butter Sugar Cookies (12 ct)" });
    expect(body.lot).toMatchObject({ lotLabel: "LOT-111F92EF", state: "eligible", quantity: 2960 });
    expect(body.lot.daysLeft).toBeGreaterThanOrEqual(21);
    expect(body.skipped).toEqual({ expired: 0, tooSoon: 5, empty: 0 });
    expect(body.alternatives).toHaveLength(2);
  });

  test("never returns a lot inside the window, for any item, any day", async ({ request }) => {
    const items = (await (await request.get(`${API}/items`)).json()).items as { id: string }[];
    for (const day of ["2026-12-11", "2026-12-18", "2027-01-05"]) {
      for (const item of items) {
        const r = await request.get(`${API}/items/${item.id}/next-lot?asOf=${day}`);
        if (r.status() === 200) expect((await r.json()).lot.daysLeft).toBeGreaterThanOrEqual(21);
        else expect((await r.json()).error).toBe("no_eligible_lot");
      }
    }
  });

  test("unknown items are a 404 with a code", async ({ request }) => {
    const r = await request.get(`${API}/items/NOPE/next-lot`);
    expect(r.status()).toBe(404);
    expect((await r.json()).error).toBe("item_not_found");
  });

  test("a bad date is a 400", async ({ request }) => {
    const r = await request.get(`${API}/items/PART003/next-lot?asOf=nope`);
    expect(r.status()).toBe(400);
  });

  test("the read API refuses writes", async ({ request }) => {
    expect((await request.post(`${API}/suppliers`)).status()).toBeGreaterThanOrEqual(400);
  });

  test("the SCO management endpoints are not exposed on the public entrance", async ({ request }) => {
    expect((await request.get("/api/SC/scbi/v1/kpi/definitions")).status()).toBe(404);
    expect((await request.get("/csp/sys/UtilHome.csp")).status()).toBe(404);
  });
});


test.describe("what-if and feed contract", () => {
  test("the hold simulation ranks lots and prices one hold", async ({ request }) => {
    const ranked = await (await request.get(`${API}/simulate/hold?item=PART002`)).json();
    expect(ranked.candidates[0]).toMatchObject({ label: "LOT-BC683E3B", lostLines: 16 });
    expect(ranked.candidates.map((c: { lostValue: number }) => c.lostValue)).toEqual([...ranked.candidates.map((c: { lostValue: number }) => c.lostValue)].sort((a, b) => b - a));
    const one = await (await request.get(`${API}/simulate/hold?item=PART002&lot=LOT-BC683E3B`)).json();
    expect(one.loss.lines).toBe(16);
    expect(one.after.coveredLines).toBeLessThan(one.before.coveredLines);
  });

  test("the truck ranking, the covered purchases and the receipt minimum answer in the documented shape", async ({ request }) => {
    const trucks = await (await request.get(`${API}/simulate/trucks`)).json();
    expect(trucks.helpful).toBeGreaterThan(0);
    expect(trucks.trucks[0]).toMatchObject({ supplierName: expect.any(String), gainValue: expect.any(Number), parts: expect.any(Array) });
    const gains = trucks.trucks.map((t: { gainValue: number }) => t.gainValue);
    expect(gains).toEqual([...gains].sort((a: number, b: number) => b - a));
    const covered = await (await request.get(`${API}/purchasing/covered`)).json();
    expect(covered.summary).toMatchObject({ parts: 10, lines: 208 });
    expect(covered.parts[0].purchaseLines.length).toBeGreaterThan(0);
    const receipt = await (await request.get(`${API}/simulate/receipt?item=PART001&qty=500&arrives=2026-12-14&expires=2027-03-14`)).json();
    expect(receipt.minimum.units).toBe(Math.ceil(receipt.usedUnits));
    expect(receipt.minimum.saved).toBe(500 - receipt.minimum.units);
  });

  test("the activity log lists the latest changes, newest first", async ({ request }) => {
    const log = await (await request.get(`${API}/activity?limit=5`)).json();
    expect(log.entries.length).toBeLessThanOrEqual(5);
    expect(log.summary).toMatchObject({ done: expect.any(Number), tracked: expect.any(Number), reopened: expect.any(Number) });
    const times = log.entries.map((e: { at: string }) => e.at);
    expect(times).toEqual([...times].sort().reverse());
  });

  test("a viewer can read the log but the new routes never write", async ({ playwright }) => {
    const login = await (await (await playwright.request.newContext()).post(`${API}/auth/login`, { data: { username: "guest", password: "guest" } })).json();
    const guest = await playwright.request.newContext({ extraHTTPHeaders: { Authorization: `Bearer ${login.token}` } });
    expect((await guest.get(`${API}/activity`)).status()).toBe(200);
    expect((await guest.get(`${API}/simulate/trucks`)).status()).toBe(200);
    expect((await guest.post(`${API}/activity`)).status()).toBeGreaterThanOrEqual(400);
  });

  test("a hold of something that does not exist is a 404 with a code, and it never writes", async ({ request }) => {
    const lot = await request.get(`${API}/simulate/hold?item=PART002&lot=NOPE`);
    expect(lot.status()).toBe(404);
    expect((await lot.json()).error).toBe("lot_not_found");
    expect((await request.get(`${API}/simulate/hold?item=NOPE`)).status()).toBe(404);
    expect((await request.get(`${API}/simulate/hold`)).status()).toBe(400);
    expect((await request.post(`${API}/simulate/hold?item=PART002`)).status()).toBeGreaterThanOrEqual(400);
  });

  test("the humidity answer says whether the weather feed can be trusted", async ({ request }) => {
    const body = await (await request.get(`${API}/humidity`)).json();
    expect(body.feed.status).toBe("ok");
    expect(body.feed.readings).toBeGreaterThan(100);
    const late = await (await request.get(`${API}/humidity?asOf=2027-03-01`)).json();
    expect(late.feed.status).toBe("stale");
  });

  test("the OpenAPI description lists the new route", async ({ request }) => {
    const spec = await (await request.get(`${API}/openapi`)).json();
    expect(Object.keys(spec.paths)).toEqual(expect.arrayContaining(["/v1/simulate/hold", "/v1/simulate/trucks", "/v1/purchasing/covered", "/v1/activity"]));
  });
});
