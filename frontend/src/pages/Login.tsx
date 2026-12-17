import { useEffect, useRef, useState, type FormEvent } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { HttpError } from "../api/client";
import { useAuth } from "../state/auth";

const ROLE_TEXT = { manager: "can change things", viewer: "read only" } as const;

/** Only paths inside the app are followed after signing in. */
export const safeNext = (next: string | null): string => (next && next.startsWith("/") && !next.startsWith("//") ? next : "/");

export function LoginPage() {
  const { enabled, user, accounts, signIn } = useAuth();
  const [params] = useSearchParams();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => { first.current?.focus(); }, [enabled]);

  if (user) return <Navigate to={safeNext(params.get("next"))} replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await signIn(name, password);
    } catch (e) {
      setError(e instanceof HttpError ? e.message : "The server could not be reached. Try again in a moment.");
      setPassword("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="gate" id="main">
      <div className="gate-pass">
        <aside className="gate-stub" aria-hidden="true">
          <svg viewBox="0 0 32 32" className="gate-mark"><g transform="rotate(-7 16 17)"><path d="M10.5 2h11l5.5 5.5V28a2.5 2.5 0 0 1-2.5 2.5h-17A2.5 2.5 0 0 1 5 28V7.5L10.5 2Z" fill="#0F1E2E"/><circle cx="16" cy="8" r="2.1" fill="#FFC629"/><path d="M0 0v-12h7.2c2.9 0 4.6 1.5 4.6 3.9 0 1.9-1.1 3.2-3 3.7L12.5 0H9.3L5.7-4.2H3V0H0Zm3-6.6h4c1.3 0 2-.5 2-1.5s-.7-1.5-2-1.5H3v3Z" transform="translate(10.2 25.4) scale(1.12)" fill="#FFC629"/></g></svg>
          <span className="gate-where">CrunchCo<br />warehouse</span>
        </aside>
        <div className="gate-main">
          <h1>Sign in</h1>
          <p className="muted">Monday's list is waiting for you.</p>
          <form onSubmit={submit} className="stack" style={{ gap: 14 }} aria-describedby={error ? "login-error" : undefined}>
            <div className="field">
              <label htmlFor="login-user">User name</label>
              <input id="login-user" ref={first} className="input" autoComplete="username" autoCapitalize="none" spellCheck={false}
                value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="login-password">Password</label>
              <div className="gate-password">
                <input id="login-password" className="input" type={show ? "text" : "password"} autoComplete="current-password"
                  value={password} onChange={(e) => setPassword(e.target.value)} required />
                <button type="button" className="btn btn-sm" aria-pressed={show} onClick={() => setShow((v) => !v)}>{show ? "Hide" : "Show"}</button>
              </div>
            </div>
            <div aria-live="polite">
              {error && <p id="login-error" role="alert" className="gate-error">{error}</p>}
            </div>
            <button className="btn btn-primary" type="submit" disabled={busy || !name || !password}>{busy ? "Signing in…" : "Sign in"}</button>
          </form>
          {accounts.length > 0 && (
            <section className="gate-demo" aria-label="Demo accounts">
              <h2>Demo accounts</h2>
              <ul>
                {accounts.map((a) => (
                  <li key={a.name}>
                    <button type="button" className="btn btn-sm" onClick={() => { setName(a.name); setPassword(a.password); setError(""); }}>
                      Use {a.name}
                    </button>
                    <span className="small"><code>{a.name}</code> / <code>{a.password}</code>, {ROLE_TEXT[a.role]}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
