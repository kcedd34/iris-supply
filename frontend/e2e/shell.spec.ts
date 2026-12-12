import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test.describe("Shell", () => {
  test("the command palette jumps to a supplier", async ({ page }) => {
    await open(page);
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: "Command palette" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("combobox").fill("prairie");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/suppliers.*id=SUP-0005/);
  });

  test("the palette finds an item and opens its next lot", async ({ page }) => {
    await open(page);
    await page.keyboard.press("Control+k");
    await page.getByRole("combobox", { name: "Search" }).fill("gingerbread cookies");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/lots.*item=PART004/);
  });

  test("Escape closes the palette", async ({ page }) => {
    await open(page);
    await page.keyboard.press("Control+k");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("the dark theme is remembered", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Switch to the dark theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.getByRole("button", { name: "Switch to the light theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  });

  test("a skip link jumps to the content", async ({ page }) => {
    await open(page);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  });

  test("an unknown page says so", async ({ page }) => {
    await open(page, "/nowhere");
    await expect(page.getByText("Page not found")).toBeVisible();
  });

  test("the date picker moves the whole app", async ({ page }) => {
    await open(page);
    await page.getByLabel("Pick a date").fill("2026-12-21");
    await expect(page).toHaveURL(/asOf=2026-12-21/);
    await page.getByRole("link", { name: "Next lot" }).first().click();
    await expect(page.getByText(/expiring before Jan 11/)).toBeVisible();
  });
});

test.describe("Shell: new pages", () => {
  test("the palette opens the what-if and production pages", async ({ page }) => {
    await open(page);
    await page.keyboard.press("Control+k");
    await page.getByRole("combobox", { name: "Search" }).fill("what if");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/whatif/);
    await page.keyboard.press("Control+k");
    await page.getByRole("combobox", { name: "Search" }).fill("production");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/production/);
  });
});
