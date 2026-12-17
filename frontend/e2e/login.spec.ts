import AxeBuilder from "@axe-core/playwright";
import { expect, test, request as pwRequest } from "@playwright/test";
import { open } from "./helpers";

const API = "/api/rushdesk/v1";
// These tests begin as a stranger: no stored session and no token on API calls.
test.use({ storageState: { cookies: [], origins: [] }, extraHTTPHeaders: {} });

async function signIn(page: import("@playwright/test").Page, user: string, password: string) {
  await page.getByLabel("User name").fill(user);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test.describe("Sign in", () => {
  test("a visitor is sent to the sign-in screen and returns to the page they asked for", async ({ page }) => {
    await page.goto("./#/whatif?tab=hold");
    await expect(page).toHaveURL(/#\/login\?next=%2Fwhatif%3Ftab%3Dhold/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sign in");
    await signIn(page, "demo", "demo");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("What if");
    await expect(page).toHaveURL(/#\/whatif\?tab=hold/);
    await expect(page.getByTestId("signed-in")).toContainText("Signed in as demo");
  });

  test("the demo accounts can be filled with one click", async ({ page }) => {
    await page.goto("./#/login");
    await page.getByRole("button", { name: "Use demo" }).click();
    await expect(page.getByLabel("User name")).toHaveValue("demo");
    await expect(page.getByLabel("Password", { exact: true })).toHaveValue("demo");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("heading", { name: /Good (morning|afternoon|evening), Sam/ })).toBeVisible();
  });

  test("a wrong password says so, clears the password and keeps the user name", async ({ page }) => {
    await page.goto("./#/login");
    await signIn(page, "demo", "not the password");
    await expect(page.getByRole("alert")).toContainText("do not match");
    await expect(page.getByLabel("User name")).toHaveValue("demo");
    await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
    await expect(page).toHaveURL(/#\/login/);
  });

  test("the password can be shown and hidden", async ({ page }) => {
    await page.goto("./#/login");
    const field = page.getByLabel("Password", { exact: true });
    await field.fill("abc");
    await expect(field).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Show" }).click();
    await expect(field).toHaveAttribute("type", "text");
  });

  test("the sign-in button waits for both fields", async ({ page }) => {
    await page.goto("./#/login");
    const button = page.getByRole("button", { name: "Sign in", exact: true });
    await expect(button).toBeDisabled();
    await page.getByLabel("User name").fill("demo");
    await expect(button).toBeDisabled();
    await page.getByLabel("Password", { exact: true }).fill("x");
    await expect(button).toBeEnabled();
  });

  test("a read-only account can look but not change anything", async ({ page }) => {
    await page.goto("./#/login");
    await signIn(page, "guest", "guest");
    await expect(page.getByTestId("signed-in")).toContainText("read only");
    const first = page.getByTestId("action").first();
    await expect(first.getByRole("button", { name: "Mark done" })).toBeDisabled();
    await page.getByRole("link", { name: "Humidity" }).first().click();
    await expect(page.getByRole("button", { name: "Refresh weather" })).toBeDisabled();
  });

  test("signing out closes the session and the API with it", async ({ page }) => {
    await page.goto("./#/login");
    await signIn(page, "demo", "demo");
    await expect(page.getByTestId("signed-in")).toBeVisible();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/#\/login/);
    expect(await page.evaluate(() => localStorage.getItem("rushdesk.session"))).toBeNull();
    await page.goto("./#/suppliers");
    await expect(page).toHaveURL(/#\/login/);
  });

  test("a session the server no longer accepts sends the user back to sign in", async ({ page }) => {
    await page.goto("./#/login");
    await page.evaluate(() => localStorage.setItem("rushdesk.session", JSON.stringify({ token: "forged.token", expiresAt: Math.floor(Date.now() / 1000) + 3600, user: { name: "demo", role: "manager" } })));
    await page.goto("./#/suppliers");
    await expect(page).toHaveURL(/#\/login/);
  });

  test("an expired session is dropped without asking the server", async ({ page }) => {
    await page.goto("./#/login");
    await page.evaluate(() => localStorage.setItem("rushdesk.session", JSON.stringify({ token: "x.y", expiresAt: 1, user: { name: "demo", role: "manager" } })));
    await page.goto("./#/");
    await expect(page).toHaveURL(/#\/login/);
  });

  test("an outside address in next is ignored", async ({ page }) => {
    await page.goto("./#/login?next=%2F%2Fevil.example");
    await signIn(page, "demo", "demo");
    await expect(page).toHaveURL(/#\/$/);
  });

  test("the session survives a reload", async ({ page }) => {
    await page.goto("./#/login");
    await signIn(page, "demo", "demo");
    await expect(page.getByTestId("signed-in")).toBeVisible();
    await page.reload();
    await expect(page.getByTestId("signed-in")).toBeVisible();
  });
});

test.describe("Sign in: the screen itself", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`has no serious accessibility problems, ${scheme} theme`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme: scheme, baseURL: test.info().project.use.baseURL });
      const page = await context.newPage();
      await open(page, "/login");
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      expect(result.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
      await context.close();
    });
  }

  test("fits a phone without sideways scrolling", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 780 }, baseURL: test.info().project.use.baseURL });
    const page = await context.newPage();
    await open(page, "/login");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
    await context.close();
  });
});

test.describe("Sign in: the API", () => {
  const base = process.env.BASE_URL ?? "http://localhost:8080";

  test("a call without a token is refused and the sign-in settings are public", async () => {
    const api = await pwRequest.newContext({ baseURL: base });
    expect((await api.get(`${API}/brief`)).status()).toBe(401);
    expect((await api.get(`${API}/health`)).status()).toBe(200);
    const config = await (await api.get(`${API}/auth/config`)).json();
    expect(config.enabled).toBe(true);
    await api.dispose();
  });

  test("a token opens the API, a read-only token cannot write", async () => {
    const api = await pwRequest.newContext({ baseURL: base });
    const login = async (username: string, password: string) =>
      (await (await api.post(`${API}/auth/login`, { data: { username, password } })).json()).token as string;
    const manager = await login("demo", "demo");
    const viewer = await login("guest", "guest");
    expect((await api.get(`${API}/brief`, { headers: { Authorization: `Bearer ${manager}` } })).status()).toBe(200);
    expect((await api.get(`${API}/brief`, { headers: { Authorization: `Bearer ${viewer}` } })).status()).toBe(200);
    expect((await api.post(`${API}/issues/NOPE/close`, { headers: { Authorization: `Bearer ${viewer}` } })).status()).toBe(403);
    expect((await api.post(`${API}/issues/NOPE/close`, { headers: { Authorization: `Bearer ${manager}` } })).status()).toBe(404);
    expect((await api.get(`${API}/brief`, { headers: { Authorization: `Bearer ${manager}x` } })).status()).toBe(401);
    await api.dispose();
  });
});
