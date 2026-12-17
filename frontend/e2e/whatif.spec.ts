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

test.describe("What if: fix the shortage", () => {
  test("a week of slips blocks lines and the page names the part and the suppliers", async ({ page }) => {
    await open(page, "/whatif?tab=shortage");
    await expect(page.getByTestId("shortage-headline")).toContainText("56 order lines worth $2,744 cannot ship");
    await expect(page.getByText("Candy Canes (12 ct) (PART001)")).toBeVisible();
    await expect(page.getByTestId("part-verdict")).toContainText("still covers 18 of these lines ($885)");
    await expect(page.getByRole("table").first()).toContainText("On time");
  });

  test("a shorter slip leaves nothing the suppliers can still save", async ({ page }) => {
    await open(page, "/whatif?tab=shortage");
    for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Decrease Shipments on the road run late (days)" }).click();
    await expect(page.getByTestId("shortage-headline")).toContainText("23 order lines");
    await expect(page.getByTestId("part-verdict")).toContainText("No supplier can deliver this part in time");
  });

  test("no slip means nothing is short", async ({ page }) => {
    await open(page, "/whatif?tab=shortage");
    for (let i = 0; i < 7; i++) await page.getByRole("button", { name: "Decrease Shipments on the road run late (days)" }).click();
    await expect(page.getByTestId("shortage-headline")).toContainText("Nothing is short");
  });

  test("a supplier row opens the receipt simulator with the part, units and arrival filled in", async ({ page }) => {
    await open(page, "/whatif?tab=shortage");
    await page.getByRole("link", { name: /Test a receipt from/ }).first().click();
    await expect(page.getByRole("tab", { name: "A receipt arrives" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByLabel("Arrives on")).toHaveValue("2026-12-16");
    await expect(page.getByRole("textbox", { name: "Units received" })).toHaveValue("94");
  });
});

test.describe("Brief: copy as text", () => {
  test("the list can be copied for a standup", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page, "/");
    // The clipboard exists only on a secure origin (https or localhost). On plain http the text is downloaded instead.
    const secure = await page.evaluate(() => window.isSecureContext);
    const download = secure ? null : page.waitForEvent("download");
    await page.getByTestId("copy-standup").click();
    await expect(page.getByTestId("copy-standup")).toHaveText("Copied");
    let text: string;
    if (download) {
      const file = await download;
      expect(file.suggestedFilename()).toBe("monday-brief.txt");
      text = await (await import("node:fs/promises")).readFile((await file.path())!, "utf8");
    } else {
      text = await page.evaluate(() => navigator.clipboard.readText());
    }
    expect(text).toContain("Monday brief, 2026-12-11");
    expect(text).toContain("at stake");
  });
});

test.describe("What if: hold a lot", () => {
  test("ranks the lots of a part by what a hold would cost", async ({ page }) => {
    await open(page, "/whatif?tab=hold");
    await expect(page.getByTestId("hold-headline")).toContainText("Inspect LOT-BC683E3B first");
    await expect(page.getByTestId("hold-row")).toHaveCount(6);
    await expect(page.getByTestId("hold-row").first()).toContainText("LOT-BC683E3B");
  });

  test("prices holding one lot and goes back to the list", async ({ page }) => {
    await open(page, "/whatif?tab=hold");
    await page.getByRole("button", { name: "Hold lot LOT-BC683E3B" }).click();
    await expect(page.getByTestId("hold-headline")).toContainText("stops 16 order lines");
    await expect(page.getByRole("heading", { name: "Order lines that lose their cover" })).toBeVisible();
    await page.getByRole("button", { name: "Back to all lots" }).click();
    await expect(page.getByTestId("hold-row")).toHaveCount(6);
  });

  test("a lot the orders do not lean on costs nothing", async ({ page }) => {
    await open(page, "/whatif?tab=hold&lot=LOT-1C9129BD");
    await expect(page.getByTestId("hold-headline")).toContainText("costs no order");
  });

  test("another part has its own ranking", async ({ page }) => {
    await open(page, "/whatif?tab=hold");
    await page.getByLabel("Part").fill("Candy Canes");
    await page.getByRole("option", { name: /Candy Canes/ }).click();
    await expect(page.getByTestId("hold-headline")).toContainText("first");
    await expect(page.getByTestId("hold-row").first()).toBeVisible();
  });
});
