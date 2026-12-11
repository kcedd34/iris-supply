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
