// Records Sam's Monday morning in the real application as a captioned screen video (no slides, no mock data).
// Usage: BASE_URL=http://localhost:8080 node scripts/record-video.mjs [outputDir]
// The result is a .webm under 5 minutes. Add a voice-over if you prefer; the captions carry the story without one.
import { chromium } from "../frontend/node_modules/@playwright/test/index.mjs";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const base = process.env.BASE_URL ?? "http://localhost:8080";
const out = process.argv[2] ?? "docs/video";
const USER = process.env.RUSHDESK_USER ?? "demo";
const PASS = process.env.RUSHDESK_PASSWORD ?? "demo";
const LIMIT_MS = 295_000;
// CAPTIONS=0 records the same take, with the same pauses, without the on-screen captions (for a voice-over).
const CAPTIONS = process.env.CAPTIONS !== "0";
const FILE = CAPTIONS ? "rushdesk-monday-morning.webm" : "rushdesk-monday-morning-no-captions.webm";
mkdirSync(out, { recursive: true });
// The browser writes the video to a native temporary folder: on some mounted drives (WSL /mnt) the file comes out cut short.
const work = mkdtempSync(join(tmpdir(), "rushdesk-video-"));

// Start from a clean list: reopen anything an earlier take left marked done.
{
  const api = `${base}/api/rushdesk/v1`;
  const login = await (await fetch(`${api}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: USER, password: PASS }) })).json();
  const headers = { Authorization: `Bearer ${login.token}` };
  const brief = await (await fetch(`${api}/brief?asOf=${encodeURIComponent("2026-12-14 08:00:00")}`, { headers })).json();
  for (const a of brief.actions.filter((x) => x.issueStatus === "closed")) await fetch(`${api}/issues/${encodeURIComponent(a.issueUid)}/reopen`, { method: "POST", headers });
}

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 }, recordVideo: { dir: work, size: { width: 1280, height: 720 } }, colorScheme: "light",
});
const page = await context.newPage();
const started = Date.now();
const wait = (ms) => page.waitForTimeout(ms);

await page.addInitScript(() => {
  addEventListener("DOMContentLoaded", () => {
    const dot = document.createElement("div");
    dot.style.cssText = "position:fixed;z-index:99999;width:22px;height:22px;border-radius:50%;background:rgba(255,198,41,.85);border:2px solid #0f1e2e;pointer-events:none;left:-40px;top:-40px;transform:translate(-50%,-50%);transition:transform .08s";
    const bar = document.createElement("div");
    bar.id = "caption";
    bar.style.cssText = "position:fixed;z-index:99998;left:50%;bottom:26px;transform:translateX(-50%);max-width:1000px;padding:12px 22px;background:#0f1e2e;color:#fff;border-left:8px solid #ffc629;border-radius:6px;font:600 21px/1.3 'Archivo Variable',system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.4);display:none";
    document.body.append(dot, bar);
    addEventListener("mousemove", (e) => { dot.style.left = e.clientX + "px"; dot.style.top = e.clientY + "px"; }, true);
    addEventListener("mousedown", () => { dot.style.transform = "translate(-50%,-50%) scale(.7)"; }, true);
    addEventListener("mouseup", () => { dot.style.transform = "translate(-50%,-50%) scale(1)"; }, true);
  });
});

// Every caption is logged with the second it appears, so the written script always matches the video.
const log = [];
let scene = "Start";
const part = (name) => { scene = name; };
const clock = () => (Date.now() - started) / 1000;

/** Shows a caption, keeps it on screen long enough to read and clears it. */
async function say(text, ms = Math.max(2800, text.length * 55)) {
  log.push({ at: clock(), scene, text, ms });
  if (CAPTIONS) await page.evaluate((t) => { const c = document.getElementById("caption"); if (c) { c.textContent = t; c.style.display = "block"; } }, text);
  await wait(ms);
}
const quiet = () => page.evaluate(() => { const c = document.getElementById("caption"); if (c) c.style.display = "none"; });

async function click(locator, pause = 700) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 24 });
  await wait(250);
  await locator.click();
  await wait(pause);
}
async function type(locator, text) {
  await click(locator, 200);
  await locator.pressSequentially(text, { delay: 90 });
}
const go = async (route) => { await page.goto(`${base}/rushdesk/#${route}`); await page.waitForLoadState("networkidle"); await wait(600); };

// 1. The gate
part("The sign-in");
await page.goto(`${base}/rushdesk/`);
await page.waitForLoadState("networkidle");
await say("Monday morning, December 14. Sam runs the warehouse at CrunchCo, and the holiday rush is on.");
await say("Sam starts with three questions: who do I call, which lot do I pack, and what moves before the damp air arrives?", 4200);
await click(page.getByRole("button", { name: "Use demo" }), 500);
await click(page.getByRole("button", { name: "Sign in", exact: true }), 1500);
await page.waitForLoadState("networkidle");
await quiet();

// 2. The brief, biggest money first
part("The brief");
await go("/?asOf=2026-12-14%2008%3A00%3A00");
await say("The brief says it in one sentence: two suppliers are late too often, and the air is damp right now.", 4200);
await page.getByRole("heading", { name: "Do these first" }).evaluate((h) => h.scrollIntoView({ block: "start", behavior: "smooth" }));
await wait(900);
await say("Below it, Do these first. Each ticket is an action, with the dollars at stake. The biggest problem is on top.", 4200);
await say("Each ticket also says by when to decide: before the next order has to ship, or before the damp air arrives.", 4200);
// A closed ticket sinks to the bottom of the list, so it is found again by its title.
const title = await page.getByTestId("action").filter({ hasText: "Call " }).first().locator(".ticket-title").innerText();
const card = page.getByTestId("action").filter({ hasText: title });
await click(card.getByRole("button", { name: "Mark done" }), 1200);
await say("Mark done closes the matching issue in Supply Chain Orchestrator. Reopen undoes it.", 3200);
await click(card.getByRole("button", { name: "Reopen" }), 800);
await click(page.getByTestId("copy-standup"), 800);
await say("Copy as text turns the list into a standup message, with who to call and a draft for the supplier.", 3800);
await click(page.getByText("How these numbers are computed"), 700);
await say("Every number can be traced: how many deliveries were on time, and what counts as late.", 3600);
await quiet();

// 3. Who do I call
part("Who do I call");
await go("/suppliers");
await say("Who do I call? Prairie Crunch Snacks is at 60% on time and Golden Oven Bakery at 64%. The other four are at 90% or better.", 4600);
await click(page.getByRole("row").nth(2), 1500);
await say("Click a supplier: the contact, the weekly trend and the shipments still on the road are right there.", 4200);
await quiet();

// 4. Which lot
part("Which lot");
await go("/lots");
await say("Which lot do I pack? The packer asks for Butter Sugar Cookies and gets one lot, with the aisle and the bay.", 4200);
const box = page.getByRole("combobox", { name: "Item" });
await click(box, 300);
await box.pressSequentially("butter", { delay: 120 });
await wait(500);
await page.keyboard.press("Enter");
await wait(1500);
await say("Lots that expire inside three weeks are skipped, and the page counts them.", 3600);
await quiet();

// 5. Damp air
part("Damp air");
await go("/humidity?asOf=2026-12-14%2008%3A00%3A00");
await say("What moves before the damp air arrives? A 37-hour spell with a 96% peak is running.", 4000);
const lots = page.getByRole("button", { name: /Show \d+ lots at risk/ }).first();
if (await lots.count()) await click(lots, 1200);
await say("Each spell is an SCO issue that names the lots at risk, by the zone they sit in.", 3600);
await quiet();

// 6. What if
part("What if");
await go("/whatif");
await say("Before deciding, Sam tests it. A receipt of candy canes arrives: 119 more orders can ship.", 4200);
const minimum = page.getByTestId("minimum");
if (await minimum.count()) await say((await minimum.innerText()).replace(/\s+/g, " "), 5200);
await click(page.getByRole("button", { name: "Exactly 21 days left" }), 1200);
await say("With exactly 21 days left it ships on its arrival day only.", 3200);
await click(page.getByRole("button", { name: "20 days left" }), 1200);
await say("One day less and it must be held. Nothing is written to SCO.", 3200);
await click(page.getByRole("tab", { name: "Hold a lot" }), 1200);
await say("A damaged pallet? Hold a lot shows which orders lose their cover, and which lot to inspect first.", 4400);
await click(page.getByRole("button", { name: /Hold lot LOT-/ }).first(), 1500);
await say("Holding this one stops 16 order lines. Sam knows which stores to call before it happens.", 4000);
await click(page.getByRole("tab", { name: "Fix the shortage" }), 1500);
await say("If every shipment runs a week late, 56 lines cannot ship. Fix the shortage names the part and who can still deliver it.", 4800);
await click(page.getByRole("tab", { name: "Which truck first" }), 1500);
await say((await page.getByTestId("trucks-headline").innerText()).replace(/\s+/g, " "), 6500);
await say("Every shipment on the road is tested alone. The ones lower on the list free fewer orders, so Sam chases in this order.", 4800);
await click(page.getByRole("tab", { name: "Stop buying" }), 1500);
await say("And what can wait? Parts the shelf already covers still have purchase lines that have not shipped. Those can be pushed out.", 5200);
await click(page.locator("details > summary").first(), 1200);
await say("Shipments on the road are not counted as cover, because they can slip. Nothing is cancelled in SCO.", 4200);
await page.getByTestId("buying-callsheet").evaluate((t) => t.scrollIntoView({ block: "center", behavior: "smooth" }));
await wait(900);
await say("Who to call: the suppliers holding the most value that can be pushed out. Safe to stop means the stock still covers it if the shelf-life rule gets a week stricter.", 6000);
await go("/whatif?tab=promise&asOf=2026-12-14%2008%3A00%3A00");
await page.getByTestId("promise-headline").waitFor();
await say("A store asks for 1,000 baskets by Friday. Can Sam promise it? " + (await page.getByTestId("promise-headline").innerText()).replace(/\s+/g, " "), 8200);
await click(page.getByRole("button", { name: /increase baskets/i }), 300);
await click(page.getByRole("button", { name: /increase baskets/i }), 300);
await click(page.getByRole("button", { name: /increase baskets/i }), 600);
await page.getByTestId("promise-headline").filter({ hasText: "1,300" }).waitFor();
await wait(900);
await say("Ask for 300 more and the odds fall. " + (await page.getByTestId("promise-headline").innerText()).replace(/\s+/g, " ").split(": ")[0] + ".", 5200);
await say("Every late shipment is delayed as its own supplier has been late before, 80 times over. Nothing is written to SCO.", 4600);
await quiet();

// 7. Decide
part("What changed, and the decision");
await go("/activity");
await say("Everything Sam marked done is logged here: who did it, and what it did to the open list, before and after.", 5000);
await go("/production");
await say("Is the data behind this brief healthy? Production errors shows errors and warnings by host.", 4000);
await go("/?asOf=2026-12-14%2008%3A00%3A00");
await click(page.getByTestId("print-brief").first(), 600).catch(() => {});
await say("Sam's decision: call Prairie Crunch Snacks, pack lot LOT-111F92EF, and move the cookies away from the dock doors.", 5200);
await say("RushDesk runs on Supply Chain Orchestrator: KPI, next-lot API, humidity alerts and a dashboard, in one place.", 4200);
await quiet();

const elapsed = Date.now() - started;
const stamp = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
let table = "", last = "";
for (const row of log) {
  if (row.scene !== last) { table += `\n### ${row.scene}\n\n| Time | Caption on screen, and the line to read aloud |\n|---|---|\n`; last = row.scene; }
  table += `| ${stamp(row.at)} | ${row.text.replace(/\|/g, "/")} |\n`;
}
if (CAPTIONS) writeFileSync(join(out, "video-script.md"), `# RushDesk video: script synchronized with the recording\n\nTotal length ${stamp(elapsed / 1000)}. Generated by \`scripts/record-video.mjs\`: each row is the second its caption appears, so a voice-over that reads the rows in order stays in step. A caption stays on screen about as long as it takes to read it aloud.\n${table}`);
await context.close();
await browser.close();
const file = readdirSync(work).filter((f) => f.endsWith(".webm")).map((f) => join(work, f)).sort().pop();
copyFileSync(file, join(out, FILE));
console.log(`recorded ${(elapsed / 1000).toFixed(0)} s -> ${join(out, FILE)}`);
if (elapsed > LIMIT_MS) { console.error("The video is longer than 5 minutes: shorten the pauses."); process.exit(1); }
