// Captures the screenshots shown in the README. Needs a running installation: BASE_URL=http://localhost:8080 node scripts/capture-screenshots.mjs
import { chromium, devices } from "../frontend/node_modules/@playwright/test/index.mjs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const base = process.env.BASE_URL ?? "http://localhost:8080";
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "docs-assets");
const browser = await chromium.launch();

async function shot(name, route, { scheme = "light", viewport = { width: 1440, height: 900 }, device, full = true } = {}) {
  const ctx = await browser.newContext({ ...(device ?? {}), viewport: device ? undefined : viewport, colorScheme: scheme });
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
await shot("what-if-delay", "/whatif?tab=delay");
await shot("production", "/production");
await shot("brief-phone", "/", { device: devices["Pixel 7"], full: false });
await browser.close();
console.log("screenshots written to docs-assets/");
