import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test.describe("Production errors", () => {
  test("is in the menu and shows a running production", async ({ page }) => {
    await open(page);
    await page.getByRole("link", { name: "Production errors" }).first().click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Production errors");
    await expect(page.getByText("running", { exact: true })).toBeVisible();
    await expect(page.getByText("SC.Core.BP.SCDefaultProduction")).toBeVisible();
  });

  test("lists every host of the production, the RushDesk ones included", async ({ page }) => {
    await open(page, "/production");
    const table = page.getByTestId("production-items");
    await expect(table.getByText("RushDesk.WeatherService", { exact: true })).toBeVisible();
    await expect(table.getByText("RushDesk.OpenMeteoOperation", { exact: true })).toBeVisible();
    expect(await table.getByRole("row").count()).toBeGreaterThanOrEqual(13);
  });

  test("changes the window and the bucket size", async ({ page }) => {
    await open(page, "/production");
    await expect(page.getByRole("heading", { name: "Events per day" })).toBeVisible();
    await page.getByRole("button", { name: "24 hours" }).click();
    await expect(page.getByRole("heading", { name: "Events per hour" })).toBeVisible();
    await expect(page.getByRole("button", { name: "24 hours" })).toHaveAttribute("aria-pressed", "true");
  });

  test("matches the API", async ({ page, request }) => {
    const api = await (await request.get("/api/rushdesk/v1/production?hours=168")).json();
    await open(page, "/production");
    const errors = page.locator(".stat").filter({ hasText: "Errors" });
    await expect(errors).toContainText(String(api.totals.errors));
    expect(api.problems).toEqual([]);
  });
});
