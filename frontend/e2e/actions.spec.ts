import { expect, test } from "@playwright/test";
import { open } from "./helpers";

const expired = (page: import("@playwright/test").Page) => page.getByTestId("action").filter({ hasText: "already expired" });

/** Opens the brief with every action visible and the "expired stock" one not done, whatever an earlier run left. */
async function fresh(page: import("@playwright/test").Page) {
  await open(page);
  await page.getByRole("button", { name: /Show all/ }).click();
  const reopen = expired(page).getByRole("button", { name: "Reopen" });
  if (await reopen.count()) await reopen.click();
  await expect(expired(page).getByRole("button", { name: "Mark done" })).toBeVisible();
}

test.describe("Today's list", () => {
  test("is ordered by the money at stake and says what each figure covers", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: /Show all/ }).click();
    const amounts = await page.locator("[data-done=false] .ticket-money").allTextContents();
    const values = amounts.map((t) => Number(t.replace(/[$,]/g, "")));
    expect(values.length).toBeGreaterThan(3);
    expect(values).toEqual([...values].sort((a, b) => b - a));
    await expect(page.locator(".ticket-value").first()).toContainText("at stake");
  });

  test("marking an action done closes its issue in SCO and moves it to the bottom", async ({ page, request }) => {
    await fresh(page);
    const card = expired(page);
    await card.getByRole("button", { name: "Mark done" }).click();
    await expect(card).toHaveAttribute("data-done", "true");
    await expect(card.getByRole("button", { name: "Reopen" })).toBeVisible();
    // Done actions sink: no open action may come after a done one (which done action is last depends on their values).
    const states = await page.getByTestId("action").evaluateAll((els) => els.map((e) => e.getAttribute("data-done")));
    expect(states.indexOf("true")).toBeGreaterThan(-1);
    expect(states.slice(states.indexOf("true")).every((v) => v === "true")).toBe(true);
    const issues = await (await request.get("/api/rushdesk/v1/brief")).json();
    expect(issues.actions.find((a: { id: string }) => a.id === "expired").issueStatus).toBe("closed");
    await card.getByRole("button", { name: "Reopen" }).click();
    await expect(card).toHaveAttribute("data-done", "false");
    await card.getByRole("button", { name: "Mark done" }).click();   // leave it closed, so the open-issue count stays as it was
    await expect(card).toHaveAttribute("data-done", "true");
  });

  test("an action tracked in SCO appears on the Issues page", async ({ page }) => {
    await fresh(page);
    await expired(page).getByRole("button", { name: "Mark done" }).click();
    await expect(expired(page)).toHaveAttribute("data-done", "true");
    await expired(page).getByRole("button", { name: "Reopen" }).click();
    await expect(expired(page)).toHaveAttribute("data-done", "false");
    await open(page, "/issues");
    await expect(page.getByText("RD-EXPIRED")).toBeVisible();
    const row = page.getByRole("listitem").filter({ hasText: "RD-EXPIRED" });
    await row.getByRole("button", { name: "Mark done" }).click();
    await expect(page.getByText("RD-EXPIRED")).toBeHidden();
  });

  test("the API refuses to touch issues it did not raise", async ({ request }) => {
    const response = await request.post("/api/rushdesk/v1/issues/ISSUE-1/close");
    expect(response.status()).toBe(404);
    expect((await response.json()).error).toBe("issue_not_found");
  });
});
