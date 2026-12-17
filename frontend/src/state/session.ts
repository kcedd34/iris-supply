/** The signed-in session. It lives in localStorage so a reload keeps it; the server never keeps one. */
export type Role = "manager" | "viewer";
export interface Session { token: string; expiresAt: number; user: { name: string; role: Role } }

const KEY = "rushdesk.session";
export const SIGNED_OUT = "rushdesk:signed-out";

export function readSession(now: number = Date.now()): Session | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as Session;
    if (!session.token || !session.user || session.expiresAt * 1000 <= now) {
      localStorage.removeItem(KEY);
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

export function saveSession(session: Session): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(session));
  } catch {
    /* without storage the user signs in again after a reload */
  }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}

export const authHeader = (): Record<string, string> => {
  const session = readSession();
  return session ? { Authorization: `Bearer ${session.token}` } : {};
};
