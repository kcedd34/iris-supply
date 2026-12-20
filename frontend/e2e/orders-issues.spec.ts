import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test.describe("Orders and revenue", () => {
  test("shows late orders, revenue by product and the delivery record", async ({ page }) => {
    await open(page, "/orders");
    await expect(page.getByText("Late store orders").first()).toBeVisible();
    await expect(page.getByText("56%").first()).toBeVisible();
    await expect(page.getByText("Winter Wonderland Grand Basket")).toBeVisible();
    await expect(page.getByText("$79,641")).toBeVisible();
    expect(await page.getByRole("row").count()).toBeGreaterThan(20);
  });

  test("names the customers instead of their ids", async ({ page }) => {
    await open(page, "/orders");
    await expect(page.getByRole("cell", { name: "Riverbend Pharmacy" }).first()).toBeVisible();
  });
});

test.describe("Issues", () => {
  test("lists the humidity alerts raised in SCO", async ({ page }) => {
    await open(page, "/issues");
    await expect(page.getByText(/Humidity will be high from Sun Dec 13 18:00/)).toBeVisible();
    await expect(page.getByText("HUM-2026121318-LOC-WARE-001")).toBeVisible();
    await expect(page.getByText("High", { exact: true }).first()).toBeVisible();
  });

  test("the menu badge counts the open issues", async ({ page }) => {
    await open(page);
    // The count depends on how many actions earlier tests left closed, so it is compared with what the API says is open.
    const open_ = await page.evaluate(async () => {
      const { token } = JSON.parse(localStorage.getItem("rushdesk.session") ?? "{}");
      const res = await fetch("/api/rushdesk/v1/issues", { headers: { Authorization: `Bearer ${token}` } });
      return (await res.json()).open as number;
    });
    expect(open_).toBeGreaterThanOrEqual(4);
    await expect(page.getByRole("navigation", { name: "Main" }).getByLabel(/open/)).toHaveText(String(open_));
  });
});

test.describe("API page", () => {
  test("sends a real request to the next-lot API and shows the answer", async ({ page }) => {
    await open(page, "/api");
    await page.getByRole("button", { name: "Send request" }).click();
    await expect(page.getByLabel("Response")).toContainText('"lotLabel": "LOT-111F92EF"');
  });

  test("links the OpenAPI description", async ({ page, request }) => {
    await open(page, "/api");
    const href = await page.getByRole("link", { name: /OpenAPI description/ }).getAttribute("href");
    const response = await request.get(new URL(href!, page.url()).toString());
    expect(response.ok()).toBeTruthy();
    expect((await response.json()).openapi).toBe("3.0.3");
  });
});
