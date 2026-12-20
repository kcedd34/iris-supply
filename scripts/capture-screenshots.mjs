// Captures the screenshots shown in the README. Needs a running installation: BASE_URL=http://localhost:8080 node scripts/capture-screenshots.mjs
import { chromium, devices } from "../frontend/node_modules/@playwright/test/index.mjs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const base = process.env.BASE_URL ?? "http://localhost:8080";
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "docs-assets");
const browser = await chromium.launch();

// The interface asks for a sign-in: take a token as the demo manager and hand it to every page as its stored session.
const login = await (await fetch(`${base}/api/rushdesk/v1/auth/login`, {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ username: process.env.RUSHDESK_USER ?? "demo", password: process.env.RUSHDESK_PASSWORD ?? "demo" }),
})).json();
const session = JSON.stringify({ token: login.token, expiresAt: login.expiresAt, user: login.user });

async function shot(name, route, { scheme = "light", viewport = { width: 1440, height: 900 }, device, full = true, signedIn = true } = {}) {
  const ctx = await browser.newContext(device ? { ...device, colorScheme: scheme } : { viewport, colorScheme: scheme });
  if (signedIn) await ctx.addInitScript((value) => localStorage.setItem("rushdesk.session", value), session);
  const page = await ctx.newPage();
  await page.goto(`${base}/rushdesk/#${route}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(out, `${name}.png`), fullPage: full });
  await ctx.close();
}

await shot("brief", "/");
await shot("brief-dark", "/", { scheme: "dark", full: false });
await shot("suppliers", "/suppliers");
await shot("next-lot", "/lots");
await shot("humidity", "/humidity?asOf=2026-12-14%2008:00:00");
await shot("orders", "/orders");
await shot("what-if", "/whatif");
await shot("hold-a-lot", "/whatif?tab=hold");
await shot("which-truck", "/whatif?tab=trucks");
await shot("stop-buying", "/whatif?tab=buying");
await shot("can-we-promise", "/whatif?tab=promise&asOf=2026-12-14%2008:00:00");
await shot("activity", "/activity");
await shot("login", "/login", { signedIn: false, full: false });
await shot("what-if-delay", "/whatif?tab=delay");
await shot("production", "/production");
await shot("brief-phone", "/", { device: devices["Pixel 7"], full: false });
await browser.close();
console.log("screenshots written to docs-assets/");
