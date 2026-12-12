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
      await expect(page.getByText(label, { exact: true })).toBeVisible();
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

  test("shows all actions on request", async ({ page }) => {
    await open(page);
    const before = await page.getByRole("list").filter({ has: page.locator(".todo-item") }).locator(".todo-item").count();
    await page.getByRole("button", { name: /Show all/ }).click();
    const after = await page.locator(".todo-item").count();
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
