import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test.describe("Suppliers", () => {
  test("ranks suppliers with the least reliable first and opens it", async ({ page }) => {
    await open(page, "/suppliers");
    const rows = page.getByRole("row");
    await expect(rows.nth(1)).toContainText("Prairie Crunch Snacks");
    await expect(rows.nth(2)).toContainText("Golden Oven Bakery");
    await expect(page.getByRole("heading", { name: "Prairie Crunch Snacks" })).toBeVisible();
  });

  test("shows the contact card and an official SCO KPI value that matches", async ({ page }) => {
    await open(page, "/suppliers");
    await expect(page.getByRole("link", { name: "717-555-0145" })).toHaveAttribute("href", "tel:717-555-0145");
    await expect(page.getByText(/RushDeskSupplierOnTime: 60%/)).toBeVisible();
  });

  test("selects another supplier from the table and keeps it in the URL", async ({ page }) => {
    await open(page, "/suppliers");
    await page.getByRole("button", { name: "Harvest Hollow Nut Co." }).click();
    await expect(page).toHaveURL(/id=SUP-0004/);
    await expect(page.getByRole("heading", { name: "Harvest Hollow Nut Co." })).toBeVisible();
    await expect(page.getByText("On track").first()).toBeVisible();
  });

  test("opens a supplier from a shared link", async ({ page }) => {
    await open(page, "/suppliers?id=SUP-0002");
    await expect(page.getByRole("heading", { name: "Golden Oven Bakery" })).toBeVisible();
    await expect(page.getByText("Weekly on-time rate")).toBeVisible();
  });

  test("explains what on time means", async ({ page }) => {
    await open(page, "/suppliers");
    await expect(page.getByText(/on or before the purchase order's requested delivery date/).first()).toBeVisible();
  });
});
