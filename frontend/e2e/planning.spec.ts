import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test.describe("What if: which truck first", () => {
  test("names the supplier to chase first and ranks the shipments by the orders they free", async ({ page }) => {
    await open(page, "/whatif?tab=trucks");
    await expect(page.getByTestId("trucks-headline")).toContainText("Call Cocoa Ridge Chocolatiers first");
    await expect(page.getByTestId("trucks-headline")).toContainText("138 more orders");
    const rows = page.getByTestId("truck-row");
    expect(await rows.count()).toBeGreaterThan(10);
    await expect(rows.first()).toContainText("3 days late");
    const values = (await rows.locator("td:nth-child(5)").allTextContents()).map((t) => Number(t.replace(/[$,]/g, "")));
    expect(values).toEqual([...values].sort((a, b) => b - a));
  });

  test("a stricter shelf-life rule asks the question again", async ({ page }) => {
    await open(page, "/whatif?tab=trucks");
    const before = await page.getByTestId("trucks-headline").textContent();
    await page.getByRole("button", { name: /increase minimum shelf life/i }).click();
    await expect(page.getByTestId("trucks-headline")).not.toHaveText(before ?? "");
  });
});

test.describe("What if: the minimum of a receipt", () => {
  test("says how many units cover the same lines and tests that number", async ({ page }) => {
    await open(page, "/whatif");
    const note = page.getByTestId("minimum");
    await expect(note).toContainText("units");
    const units = Number((await note.textContent())?.match(/Only ([\d,]+) of/)?.[1]?.replace(/,/g, ""));
    expect(units).toBeGreaterThan(0);
    await page.getByRole("button", { name: `Test ${units.toLocaleString("en-US")}` }).click();
    await expect(page.getByRole("textbox", { name: "Units received" })).toHaveValue(units.toLocaleString("en-US"));
    await expect(page.getByTestId("minimum")).toContainText(/All [\d,]+ units are needed|Only/);
  });
});

test.describe("What if: stop buying", () => {
  test("lists the parts the shelf already covers with the purchase lines that can wait", async ({ page }) => {
    await open(page, "/whatif?tab=buying");
    await expect(page.getByTestId("buying-headline")).toContainText("10 parts");
    await expect(page.getByTestId("buying-headline")).toContainText("208 purchase lines worth $332,991");
    await expect(page.getByTestId("buying-reason").first()).toContainText("on hand against");
    await page.locator("details > summary").first().click();
    await expect(page.getByRole("columnheader", { name: "Delivery due" }).first()).toBeVisible();
  });

  test("marks which parts survive a stricter shelf-life rule and lists who to call", async ({ page }) => {
    await open(page, "/whatif?tab=buying");
    await expect(page.getByTestId("buying-headline")).toContainText("10 parts");
    await expect(page.getByTestId("buying-stress").first()).toContainText(/Safe to stop\.|Borderline\./);
    expect(await page.getByTestId("callsheet-row").count()).toBeGreaterThan(0);
    await expect(page.getByTestId("buying-callsheet")).toContainText("Value to push out");
  });

  test("looking further ahead can only shrink the list", async ({ page }) => {
    await open(page, "/whatif?tab=buying");
    await expect(page.getByTestId("buying-headline")).toContainText("10 parts");
    await page.getByRole("button", { name: /increase look ahead/i }).click();
    await page.getByRole("button", { name: /increase look ahead/i }).click();
    await page.getByRole("button", { name: /increase look ahead/i }).click();
    await expect(page.getByTestId("buying-headline")).not.toContainText("10 parts");
  });
});

test.describe("What if: can we promise it", () => {
  test("answers with odds, what limits the request and a ladder of quantities", async ({ page }) => {
    await open(page, "/whatif?tab=promise");
    await expect(page.getByTestId("promise-headline")).toContainText("% odds of shipping");
    await expect(page.getByTestId("ladder-row")).toHaveCount(5);
    await page.getByRole("button", { name: /increase baskets/i }).click();
    await expect(page.getByTestId("promise-headline")).toContainText("% odds of shipping 1,100");
  });
});

test.describe("Activity", () => {
  test("logs marking an action done and reopening it, with the open list before and after", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: /Show all/ }).click();
    const card = page.getByTestId("action").filter({ hasText: "already expired" });
    const reopen = card.getByRole("button", { name: "Reopen" });
    if (await reopen.count()) await reopen.click();
    await card.getByRole("button", { name: "Mark done" }).click();
    await expect(card).toHaveAttribute("data-done", "true");
    await card.getByRole("button", { name: "Reopen" }).click();
    await expect(card).toHaveAttribute("data-done", "false");
    await card.getByRole("button", { name: "Mark done" }).click();
    await expect(card).toHaveAttribute("data-done", "true");
    await page.getByRole("link", { name: "Activity" }).first().click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Activity");
    const rows = page.getByTestId("activity-row");
    await expect(rows.first()).toContainText("Done");
    await expect(rows.first()).toContainText("demo");
    await expect(rows.first()).toContainText(/\d+ → \d+ open/);
    await expect(rows.nth(1)).toContainText("Reopened");
  });
});
