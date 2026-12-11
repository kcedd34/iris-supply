import { expect, test } from "@playwright/test";
import { MONDAY, open } from "./helpers";

test.describe("Humidity", () => {
  test("draws the chart with its limits and names the spells", async ({ page }) => {
    await open(page, "/humidity");
    const chart = page.getByRole("img", { name: /Hourly relative humidity, peak 96 percent/ });
    await expect(chart).toBeVisible();
    await expect(page.getByText("alert 80%")).toBeVisible();
    await expect(page.getByText("Starts Sun Dec 13, 18:00")).toBeVisible();
  });

  test("hovering the chart reads an hour", async ({ page }) => {
    await open(page, "/humidity");
    const chart = page.getByRole("img", { name: /Hourly relative humidity/ });
    const box = await chart.boundingBox();
    await page.mouse.move(box!.x + box!.width * 0.7, box!.y + box!.height / 2);
    await expect(page.getByText(/forecast\)/)).toBeVisible();
  });

  test("says which lots to move and where they sit", async ({ page }) => {
    await open(page, "/humidity");
    await page.getByRole("button", { name: /lots at risk/ }).first().click();
    await expect(page.getByRole("columnheader", { name: "Air in zone" })).toBeVisible();
    await expect(page.getByRole("cell", { name: /Dock doors/ }).first()).toBeVisible();
  });

  test("ranks the zones by how open they are", async ({ page }) => {
    await open(page, "/humidity");
    const zones = page.getByRole("row").filter({ hasText: /lots$/ });
    await expect(page.getByRole("row").filter({ hasText: "Dock doors" })).toContainText("88.3%");
    await expect(page.getByRole("row").filter({ hasText: "Climate cage" })).toContainText("47.5%");
    expect(await zones.count()).toBeGreaterThan(0);
  });

  test("Monday shows the storm running", async ({ page }) => {
    await open(page, "/humidity", MONDAY);
    await expect(page.getByText("Damp now")).toBeVisible();
  });

  test("refreshing the weather runs the production and reports what happened", async ({ page }) => {
    await open(page, "/humidity");
    await page.getByRole("button", { name: "Refresh weather" }).click();
    await expect(page.getByRole("status").filter({ hasText: /hourly readings/ })).toContainText(/Open-Meteo|recorded series/, { timeout: 60_000 });
  });
});
