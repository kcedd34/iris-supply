import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test.describe("API page", () => {
  test("lists every readable endpoint from the OpenAPI description", async ({ page }) => {
    await open(page, "/api");
    await expect(page.getByRole("heading", { name: "Every endpoint" })).toBeVisible();
    expect(await page.getByTestId("endpoint").count()).toBeGreaterThanOrEqual(15);
    await expect(page.getByText("/v1/simulate/hold").first()).toBeVisible();
    await expect(page.getByText(/These routes change SCO/)).toContainText("POST /v1/humidity/refresh");
  });

  test("sends a request with the values typed in and shows the answer", async ({ page }) => {
    await open(page, "/api");
    const endpoint = page.getByTestId("endpoint").filter({ hasText: "/v1/items/{id}/next-lot" });
    await endpoint.locator("summary").click();
    await endpoint.getByLabel(/^id/).fill("PART003");
    await expect(endpoint.locator("pre").first()).toContainText("/api/rushdesk/v1/items/PART003/next-lot");
    await endpoint.getByRole("button", { name: "Send request" }).click();
    await expect(page.getByLabel("Response of /v1/items/{id}/next-lot")).toContainText("LOT-111F92EF");
  });

  test("a request that fails is explained, not hidden", async ({ page }) => {
    await open(page, "/api");
    const endpoint = page.getByTestId("endpoint").filter({ hasText: "/v1/items/{id}/next-lot" });
    await endpoint.locator("summary").click();
    await endpoint.getByLabel(/^id/).fill("NOPE");
    await endpoint.getByRole("button", { name: "Send request" }).click();
    await expect(page.getByLabel("Response of /v1/items/{id}/next-lot")).toContainText("item_not_found");
  });
});
