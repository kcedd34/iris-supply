import { mkdirSync, writeFileSync } from "node:fs";
import type { FullConfig } from "@playwright/test";

const base = process.env.BASE_URL ?? "http://localhost:8080";
export const AUTH_FILE = "e2e/.auth/manager.json";

/** Signs in once as the demo manager. Every test then starts signed in; the sign-in tests start from nothing. */
export default async function globalSetup(_: FullConfig) {
  const user = process.env.RUSHDESK_USER ?? "demo";
  const password = process.env.RUSHDESK_PASSWORD ?? "demo";
  const config = await (await fetch(`${base}/api/rushdesk/v1/auth/config`)).json().catch(() => ({ enabled: false }));
  const state = { cookies: [] as unknown[], origins: [] as unknown[] };
  if (config.enabled) {
    const response = await fetch(`${base}/api/rushdesk/v1/auth/login`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: user, password }),
    });
    if (!response.ok) throw new Error(`Could not sign in as ${user}: ${response.status} ${await response.text()}`);
    const body = await response.json();
    process.env.RUSHDESK_TOKEN = body.token;
    state.origins.push({
      origin: new URL(base).origin,
      localStorage: [{ name: "rushdesk.session", value: JSON.stringify({ token: body.token, expiresAt: body.expiresAt, user: body.user }) }],
    });
  }
  mkdirSync("e2e/.auth", { recursive: true });
  writeFileSync(AUTH_FILE, JSON.stringify(state));
}
