import { authHeader, clearSession, SIGNED_OUT } from "../state/session";
import type { ApiError } from "./types";

export const API = "/api/rushdesk/v1";

export class HttpError extends Error {
  constructor(public status: number, public body: ApiError | null, message: string) {
    super(message);
  }
}

type Query = Record<string, string | number | boolean | undefined | null>;

/** The server refused the token: drop the session and tell the app, which goes back to the sign-in screen. */
function signedOut(): void {
  clearSession();
  window.dispatchEvent(new Event(SIGNED_OUT));
}

export function withQuery(path: string, query: Query = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `${path}?${text}` : path;
}

/** GET returning the JSON body. A 404 with a body that explains itself is returned, not thrown, when `tolerate` is set. */
export async function get<T>(path: string, query: Query = {}, tolerate = false): Promise<T> {
  const response = await fetch(`${API}${withQuery(path, query)}`, { headers: { Accept: "application/json", ...authHeader() } });
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (response.status === 401) signedOut();
  if (!response.ok && !(tolerate && response.status !== 401 && body && typeof body === "object" && "error" in body)) {
    const info = body as ApiError | null;
    throw new HttpError(response.status, info, info?.message ?? `Request failed (${response.status})`);
  }
  return body as T;
}

export async function post<T>(path: string, query: Query = {}): Promise<T> {
  const response = await fetch(`${API}${withQuery(path, query)}`, { method: "POST", headers: { Accept: "application/json", ...authHeader() } });
  const body = (await response.json().catch(() => null)) as T & Partial<ApiError> | null;
  if (response.status === 401) signedOut();
  if (!response.ok || !body) throw new HttpError(response.status, null, body?.message ?? `Request failed (${response.status})`);
  return body;
}

/** POST with a JSON body and no token, for signing in. A refusal is thrown with the server's own message. */
export async function postJson<T>(path: string, payload: unknown): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify(payload),
  });
  const body = (await response.json().catch(() => null)) as (T & Partial<ApiError>) | null;
  if (!response.ok || !body) throw new HttpError(response.status, body as ApiError | null, body?.message ?? `Request failed (${response.status})`);
  return body;
}
