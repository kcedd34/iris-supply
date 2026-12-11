import type { ApiError } from "./types";

export const API = "/api/rushdesk/v1";

export class HttpError extends Error {
  constructor(public status: number, public body: ApiError | null, message: string) {
    super(message);
  }
}

type Query = Record<string, string | number | boolean | undefined | null>;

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
  const response = await fetch(`${API}${withQuery(path, query)}`, { headers: { Accept: "application/json" } });
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!response.ok && !(tolerate && body && typeof body === "object" && "error" in body)) {
    const info = body as ApiError | null;
    throw new HttpError(response.status, info, info?.message ?? `Request failed (${response.status})`);
  }
  return body as T;
}

export async function post<T>(path: string, query: Query = {}): Promise<T> {
  const response = await fetch(`${API}${withQuery(path, query)}`, { method: "POST", headers: { Accept: "application/json" } });
  const body = (await response.json().catch(() => null)) as T & Partial<ApiError> | null;
  if (!response.ok || !body) throw new HttpError(response.status, null, body?.message ?? `Request failed (${response.status})`);
  return body;
}
