import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test.describe("Next lot", () => {
  test("tells the packer which lot to pick and why", async ({ page }) => {
    await open(page, "/lots");
    await expect(page.getByLabel("Lot LOT-111F92EF")).toBeVisible();
    await expect(page.getByText("Aisle B, bay B13-3")).toBeVisible();
    await expect(page.getByTestId("why")).toContainText("5 lots expiring before Jan 1");
  });

  test("marks the chosen lot among all lots in pick order", async ({ page }) => {
    await open(page, "/lots");
    const rows = page.getByRole("row");
    await expect(rows.filter({ hasText: "LOT-D9ABE5F0" })).toContainText("Too soon");
    await expect(rows.filter({ hasText: "LOT-111F92EF" })).toContainText("Ship");
  });

  test("finds an item by typing a word of its name", async ({ page }) => {
    await open(page, "/lots");
    const box = page.getByRole("combobox", { name: "Item" });
    await box.click();
    await box.fill("candy");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/item=PART001/);
    await expect(page.getByRole("heading", { name: "Candy Canes (12 ct)" })).toBeVisible();
  });

  test("a shorter window can bring an earlier lot back", async ({ page }) => {
    await open(page, "/lots?item=PART003&minDays=7");
    await expect(page.getByLabel("Lot LOT-6E74476B")).toBeVisible();
  });

  test("the stepper changes the window", async ({ page }) => {
    await open(page, "/lots");
    await page.getByRole("button", { name: "Decrease Minimum shelf life (days)" }).click();
    await expect(page).toHaveURL(/minDays=14/);
    await expect(page.getByLabel(/^Lot LOT-/)).toBeVisible();
  });

  test("explains when no lot can ship", async ({ page }) => {
    await open(page, "/lots?item=PART003", "2028-06-01");
    await expect(page.getByText("No lot can ship.")).toBeVisible();
  });

  test("packs a basket from the oldest good lots", async ({ page }) => {
    await open(page, "/lots?tab=pick");
    await expect(page.getByRole("heading", { name: /Pick list for 25 × Peppermint Lovers Basket/ })).toBeVisible();
    await expect(page.getByText("Candy Canes (12 ct)").first()).toBeVisible();
    await expect(page.getByText("Complete", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Increase Baskets to pack" }).click();
  });

  test("reports a basket that cannot be completed", async ({ page }) => {
    await open(page, "/lots?tab=pick");
    const qty = page.getByRole("textbox", { name: "Baskets to pack" });
    await qty.fill("500");
    await expect(page.getByText("Short", { exact: true }).first()).toBeVisible();
  });

  test("shows expiring stock and jumps to an item", async ({ page }) => {
    await open(page, "/lots?tab=expiring");
    await expect(page.getByText("Stock at risk")).toBeVisible();
    await expect(page.getByText("5,091").first()).toBeVisible();
    await page.getByRole("list").locator("button.row-link").first().click();
    await expect(page.getByLabel(/^Lot LOT-|No lot can ship/).first()).toBeVisible();
  });
});
