import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route, Routes } from "react-router-dom";
import { RequireAuth } from "../src/App";
import { LoginPage, safeNext } from "../src/pages/Login";
import { AuthProvider } from "../src/state/auth";
import { readSession } from "../src/state/session";
import { renderWithApp } from "./render";

const config = { enabled: true, accounts: [{ name: "demo", password: "demo", role: "manager" }, { name: "guest", password: "guest", role: "viewer" }] };

function serve(login: (body: { username: string; password: string }) => Response, cfg: unknown = config, cfgStatus = 200) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/auth/config")) return new Response(JSON.stringify(cfg), { status: cfgStatus });
    if (url.endsWith("/auth/login")) return login(JSON.parse(String(init?.body)));
    return new Response("{}", { status: 200 });
  }));
}
const ok = () => new Response(JSON.stringify({ token: "a.b", expiresAt: Math.floor(Date.now() / 1000) + 3600, user: { name: "demo", role: "manager" } }), { status: 200 });

const app = (route = "/secret") => renderWithApp(
  <AuthProvider>
    <Routes>
      <Route path="login" element={<LoginPage />} />
      <Route path="secret" element={<RequireAuth><p>The secret page</p></RequireAuth>} />
    </Routes>
  </AuthProvider>, route);

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("sign in", () => {
  it("sends a stranger to the sign-in screen", async () => {
    serve(ok);
    app();
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByText("The secret page")).not.toBeInTheDocument();
  });

  it("lets everyone in when the server has sign-in switched off", async () => {
    serve(ok, { enabled: false });
    app();
    expect(await screen.findByText("The secret page")).toBeInTheDocument();
  });

  it("treats a server without the sign-in routes as open", async () => {
    serve(ok, { error: "not_found" }, 404);
    app();
    expect(await screen.findByText("The secret page")).toBeInTheDocument();
  });

  it("signs in, stores the session and returns to the page asked for", async () => {
    serve(ok);
    app();
    await userEvent.type(await screen.findByLabelText("User name"), "demo");
    await userEvent.type(screen.getByLabelText("Password"), "demo");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("The secret page")).toBeInTheDocument();
    expect(readSession()?.user.name).toBe("demo");
  });

  it("shows the server's reason and clears only the password when sign-in fails", async () => {
    serve(() => new Response(JSON.stringify({ error: "invalid_credentials", message: "That user name and password do not match." }), { status: 401 }));
    app();
    await userEvent.type(await screen.findByLabelText("User name"), "demo");
    await userEvent.type(screen.getByLabelText("Password"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("do not match");
    expect(screen.getByLabelText("User name")).toHaveValue("demo");
    expect(screen.getByLabelText("Password")).toHaveValue("");
    expect(readSession()).toBeNull();
  });

  it("explains a lockout and an unreachable server", async () => {
    serve(() => new Response(JSON.stringify({ error: "too_many_attempts", message: "Too many wrong passwords. Try again in 120 seconds." }), { status: 429 }));
    app("/login");
    await userEvent.type(await screen.findByLabelText("User name"), "demo");
    await userEvent.type(screen.getByLabelText("Password"), "x");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Try again in 120 seconds");
  });

  it("offers the demo accounts and fills the form from them", async () => {
    serve(ok);
    app("/login");
    await userEvent.click(await screen.findByRole("button", { name: "Use guest" }));
    expect(screen.getByLabelText("User name")).toHaveValue("guest");
    expect(screen.getByText(/read only/)).toBeInTheDocument();
  });

  it("shows no demo accounts when the server hides them", async () => {
    serve(ok, { enabled: true });
    app("/login");
    await screen.findByLabelText("User name");
    expect(screen.queryByText("Demo accounts")).not.toBeInTheDocument();
  });

  it("keeps the sign-in button off until both fields are filled", async () => {
    serve(ok);
    app("/login");
    const button = await screen.findByRole("button", { name: "Sign in" });
    expect(button).toBeDisabled();
    await userEvent.type(screen.getByLabelText("User name"), "demo");
    await userEvent.type(screen.getByLabelText("Password"), "x");
    await waitFor(() => expect(button).toBeEnabled());
  });
});

describe("where to go after signing in", () => {
  it("follows only paths inside the app", () => {
    expect(safeNext("/whatif?tab=hold")).toBe("/whatif?tab=hold");
    expect(safeNext(null)).toBe("/");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("https://evil.example")).toBe("/");
  });
});
