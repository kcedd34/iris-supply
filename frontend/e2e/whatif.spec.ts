import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test.describe("What if: a receipt arrives", () => {
  test("starts with a usable receipt of the scarce part and shows what it changes", async ({ page }) => {
    await open(page, "/whatif");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("What if");
    await expect(page.getByTestId("verdict")).toContainText("shipped from 2026-12-14 until 2027-02-21");
    await expect(page.getByText("271 → 311")).toBeVisible();
    await expect(page.getByText("119 more orders")).toBeVisible();
    await expect(page.getByRole("heading", { name: "What still stops orders" })).toBeVisible();
  });

  test("the boundary day ships and one day less does not", async ({ page }) => {
    await open(page, "/whatif");
    await page.getByRole("button", { name: "Exactly 21 days left" }).click();
    await expect(page.getByText("It ships, on the boundary day only.")).toBeVisible();
    await expect(page.getByTestId("verdict")).toContainText("exactly 21 days left");
    await page.getByRole("button", { name: "20 days left" }).click();
    await expect(page.getByText("Hold this receipt: it cannot ship.")).toBeVisible();
    await expect(page.getByText("No change").first()).toBeVisible();
  });

  test("a part nobody is waiting for changes nothing", async ({ page }) => {
    await open(page, "/whatif");
    await page.getByLabel("Part").fill("Peppermint Bark");
    await page.getByRole("option", { name: /Peppermint Bark/ }).click();
    await expect(page.getByText("No change").first()).toBeVisible();
  });

  test("counting the shipments on the road lifts the baseline", async ({ page }) => {
    await open(page, "/whatif");
    await expect(page.getByText("271 → 311")).toBeVisible();
    await page.getByLabel(/Count the shipments already on the road/).check();
    await expect(page.getByText("271 → 311")).toBeHidden();
    await expect(page.getByTestId("receipt-result")).toContainText("350 →");
  });

  test("the receipt can be downloaded and carries its fingerprint", async ({ page }) => {
    await open(page, "/whatif");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download receipt" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^RCT-[0-9A-F]{10}\.json$/);
    const text = await (await import("node:fs/promises")).readFile((await file.path())!, "utf8");
    const body = JSON.parse(text);
    expect(body.receiptId).toBe(file.suggestedFilename().replace(".json", ""));
    expect(body.receipt.item).toBe("PART001");
  });

  test("lists the order lines that start to ship and can show them all", async ({ page }) => {
    await open(page, "/whatif");
    const card = page.locator("section.card").filter({ hasText: "Order lines that can ship because of the receipt" });
    await expect(card.getByRole("row")).toHaveCount(9);
    await card.getByRole("button", { name: /Show \d+ more/ }).click();
    expect(await card.getByRole("row").count()).toBeGreaterThan(9);
  });

  test("works at another moment", async ({ page }) => {
    await open(page, "/whatif", "2026-12-14 08:00:00");
    await expect(page.getByTestId("receipt-result")).toBeVisible();
    await expect(page).toHaveURL(/asOf=2026-12-14/);
  });
});

test.describe("What if: shipments run late", () => {
  test("says in one sentence when orders start to break", async ({ page }) => {
    await open(page, "/whatif?tab=delay");
    await expect(page.getByTestId("delay-headline")).toContainText("From 1 day late, 9 orders worth $500 can no longer ship on time.");
    await expect(page.getByRole("table", { name: "Value of orders lost by days of delay" })).toBeVisible();
    await expect(page.getByText("+14 days")).toBeVisible();
  });

  test("one supplier alone is absorbed by the others", async ({ page }) => {
    await open(page, "/whatif?tab=delay");
    await page.getByLabel("Who is late").fill("Prairie");
    await page.getByRole("option", { name: /Prairie Crunch Snacks/ }).click();
    await expect(page.getByTestId("delay-headline")).toContainText("Prairie Crunch Snacks can run 14 days late");
    await expect(page.getByText("Absorbed by other suppliers")).toHaveCount(6);
  });

  test("switching tabs keeps the page and the moment", async ({ page }) => {
    await open(page, "/whatif", "2026-12-14 08:00:00");
    await page.getByRole("tab", { name: "Shipments run late" }).click();
    await expect(page).toHaveURL(/tab=delay/);
    await expect(page.getByTestId("delay-result")).toBeVisible();
    await page.getByRole("tab", { name: "A receipt arrives" }).click();
    await expect(page.getByTestId("receipt-result")).toBeVisible();
  });
});
