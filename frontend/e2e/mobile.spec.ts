import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test.describe("Phone", () => {
  for (const route of ["/", "/suppliers", "/lots", "/humidity", "/orders", "/whatif", "/whatif?tab=hold", "/whatif?tab=delay", "/whatif?tab=shortage", "/whatif?tab=trucks", "/whatif?tab=buying", "/issues", "/activity", "/production", "/api"]) {
    test(`${route} fits the screen without sideways scrolling`, async ({ page }) => {
      await open(page, route);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(1);
    });
  }

  test("uses the compact menu and keeps the call button reachable", async ({ page }) => {
    await open(page);
    await expect(page.getByRole("navigation", { name: "Main (mobile)" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main", exact: true })).toBeHidden();
    await expect(page.getByRole("link", { name: /Call/ }).first()).toBeVisible();
  });
});
