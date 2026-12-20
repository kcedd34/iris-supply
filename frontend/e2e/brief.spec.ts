import { expect, test } from "@playwright/test";
import { MONDAY, open } from "./helpers";

test.describe("Monday brief", () => {
  test("greets Sam and says what is wrong in one sentence", async ({ page }) => {
    await open(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Good morning, Sam");
    await expect(page.getByText(/2 suppliers are late too often/)).toBeVisible();
  });

  test("shows the five numbers that matter", async ({ page }) => {
    await open(page);
    for (const label of ["Deliveries on time", "Stock expired or expiring", "Late store orders", "Peak humidity ahead", "Revenue at risk"]) {
      await expect(page.getByLabel("Key numbers").getByText(label, { exact: true })).toBeVisible();
    }
    await expect(page.getByText("83%").first()).toBeVisible();
  });

  test("lists the supplier calls, each with a number to dial", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: /Show all/ }).click();
    const first = page.getByRole("listitem").filter({ hasText: "Call Golden Oven Bakery" });
    await expect(first).toBeVisible();
    await expect(first.getByRole("link", { name: /Call/ })).toHaveAttribute("href", "tel:717-555-0142");
    await expect(page.getByText("Call Prairie Crunch Snacks")).toBeVisible();
  });

  test("lists the baskets that cannot be packed and what limits them", async ({ page }) => {
    await open(page);
    const row = page.getByRole("row").filter({ hasText: "Winter Wonderland Grand Basket" });
    await expect(row.getByRole("link", { name: "Candy Canes (12 ct)" })).toBeVisible();
  });

  test("Monday morning is inside the storm", async ({ page }) => {
    await open(page, "/", MONDAY);
    await page.getByRole("button", { name: /Show all/ }).click();
    await expect(page.getByText(/Damp air now: 96% peak/)).toBeVisible();
  });

  test("choosing a moment survives navigation and reload", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Monday Dec 14, 08:00" }).click();
    await expect(page).toHaveURL(/asOf=2026-12-14/);
    await page.getByRole("link", { name: "Suppliers" }).first().click();
    await expect(page).toHaveURL(/suppliers.*asOf=2026-12-14|asOf=2026-12-14.*suppliers/);
    await page.reload();
    await expect(page.getByRole("button", { name: "Monday Dec 14, 08:00" })).toHaveAttribute("aria-pressed", "true");
  });

  test("every open action says by when to decide", async ({ page }) => {
    await open(page);
    const first = page.getByTestId("action").first();
    await expect(first.getByTestId("decide-by")).toContainText("Decide by:");
  });

  test("shows all actions on request", async ({ page }) => {
    await open(page);
    const before = await page.getByRole("list").filter({ has: page.locator(".ticket") }).locator(".ticket").count();
    await page.getByRole("button", { name: /Show all/ }).click();
    const after = await page.locator(".ticket").count();
    expect(after).toBeGreaterThan(before);
  });

  test("shows a calm message when the API is down", async ({ page }) => {
    await page.route("**/api/rushdesk/v1/brief*", (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "x", message: "The warehouse is unreachable" }) }));
    await open(page);
    await expect(page.getByRole("alert")).toContainText("The warehouse is unreachable");
    await page.unroute("**/api/rushdesk/v1/brief*");
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Good morning, Sam");
  });
});


test.describe("Brief: print and explanations", () => {
  test("prints one sheet with a box to tick for every open action", async ({ page }) => {
    await open(page);
    const open_ = await page.getByTestId("action").count();
    await page.getByRole("button", { name: "Show all" }).click();
    // Closed actions stay on screen (struck through) but are left off the printed sheet.
    const total = await page.locator('[data-testid="action"][data-done="false"]').count();
    await page.emulateMedia({ media: "print" });
    const sheet = page.getByTestId("print-sheet");
    await expect(sheet).toBeVisible();
    await expect(sheet.locator("li")).toHaveCount(total);
    await expect(sheet.locator(".print-box")).toHaveCount(total);
    await expect(page.locator(".side")).toBeHidden();
    await expect(page.getByRole("heading", { name: /Good morning/ })).toBeHidden();
    await expect(sheet).toContainText("Call Prairie Crunch Snacks");
    expect(open_).toBeGreaterThan(0);
  });

  test("the sheet is not on the page until it is printed", async ({ page }) => {
    await open(page);
    await expect(page.getByTestId("print-sheet")).toHaveCount(0);
    await expect(page.getByTestId("print-brief")).toBeVisible();
  });

  test("a closed action is left off the printed sheet", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Show all" }).click();
    const before = await page.locator('[data-testid="action"][data-done="false"]').count();
    // A closed ticket sinks to the bottom of the list, so it is found again by its title.
    const title = await page.getByTestId("action").first().locator(".ticket-title").innerText();
    const card = page.getByTestId("action").filter({ hasText: title });
    await card.getByRole("button", { name: "Mark done" }).click();
    await expect(card).toHaveAttribute("data-done", "true");
    await page.emulateMedia({ media: "print" });
    await expect(page.getByTestId("print-sheet").locator("li")).toHaveCount(before - 1);
    await page.emulateMedia({ media: "screen" });
    await card.getByRole("button", { name: "Reopen" }).click();
    await expect(card).toHaveAttribute("data-done", "false");
  });

  test("explains where each number comes from", async ({ page }) => {
    await open(page);
    const how = page.getByTestId("how-computed");
    await how.locator("summary").click();
    await expect(how).toContainText("delivered shipments");
    await expect(how).toContainText("reached the dock on or before the requested date");
    await expect(how).toContainText("expire within 21 days");
    await expect(how.locator("dt")).toHaveCount(5);
  });

  test("warns when the weather feed is behind, so a quiet forecast is not read as dry air", async ({ page }) => {
    await page.route("**/api/rushdesk/v1/humidity*", async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      body.feed = { status: "stale", latest: "2026-12-10 20:00:00", hoursBehind: 13, source: "Open-Meteo", readings: 400, message: "The newest reading is 13 hours old. A dry forecast may only mean the feed stopped." };
      await route.fulfill({ response, json: body });
    });
    await open(page);
    await expect(page.getByTestId("feed-warning")).toContainText("The weather feed is behind.");
    await expect(page.getByTestId("how-computed")).toContainText("Hourly relative humidity");
    await open(page, "/humidity");
    await expect(page.getByTestId("feed-warning")).toContainText("13 hours old");
  });

  test("shows no warning while the feed is current", async ({ page }) => {
    await open(page);
    await expect(page.getByTestId("feed-warning")).toHaveCount(0);
  });

  test("a ticket marked done stays in view with its stamp, and can be reopened", async ({ page }) => {
    await open(page);
    const title = await page.getByTestId("action").filter({ hasText: "Call " }).first().locator(".ticket-title").innerText();
    const card = page.getByTestId("action").filter({ hasText: title });
    await card.getByRole("button", { name: "Mark done" }).click();
    await expect(card).toHaveAttribute("data-done", "true");
    await expect(card.locator(".stamp")).toHaveText("Done");
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: "Reopen" }).click();
    await expect(card).toHaveAttribute("data-done", "false");
    await expect(card.locator(".stamp")).toHaveCount(0);
    // Leave it closed, so the count of open issues stays as it was (a closed issue is not counted).
    await card.getByRole("button", { name: "Mark done" }).click();
    await expect(card).toHaveAttribute("data-done", "true");
  });
});
