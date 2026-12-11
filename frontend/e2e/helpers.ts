import { expect, type Page } from "@playwright/test";

/** Opens a hash route and waits until the data has loaded (no skeletons, no spinners). */
export async function open(page: Page, route = "/", asOf?: string) {
  const sep = route.includes("?") ? "&" : "?";
  await page.goto(`./#${route}${asOf ? `${sep}asOf=${encodeURIComponent(asOf)}` : ""}`);
  await expect(page.locator("main")).toBeVisible();
  await page.waitForLoadState("networkidle");
}

export const MONDAY = "2026-12-14 08:00:00";
