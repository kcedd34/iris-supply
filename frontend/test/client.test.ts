import { HttpError, get, post, withQuery } from "../src/api/client";
import { mockApi } from "./fixtures";

describe("api client", () => {
  it("builds query strings and skips empty values", () => {
    expect(withQuery("/x", { a: 1, b: "", c: undefined, d: null, e: "two words" })).toBe("/x?a=1&e=two+words");
    expect(withQuery("/x")).toBe("/x");
  });

  it("returns the body of a successful call", async () => {
    mockApi({ "/v1/meta": () => ({ ok: true }) });
    await expect(get("/meta")).resolves.toEqual({ ok: true });
  });

  it("throws the server's message on failure", async () => {
    mockApi({ "/v1/brief": () => new Response(JSON.stringify({ error: "x", message: "It broke" }), { status: 500 }) });
    await expect(get("/brief")).rejects.toMatchObject({ status: 500, message: "It broke" });
    await expect(get("/brief")).rejects.toBeInstanceOf(HttpError);
  });

  it("can hand back a 404 that explains itself", async () => {
    mockApi({ "/v1/items/X/next-lot": () => new Response(JSON.stringify({ error: "no_eligible_lot", message: "None" }), { status: 404 }) });
    await expect(get("/items/X/next-lot", {}, true)).resolves.toMatchObject({ error: "no_eligible_lot" });
    await expect(get("/items/X/next-lot")).rejects.toBeInstanceOf(HttpError);
  });

  it("copes with an empty or invalid body", async () => {
    mockApi({ "/v1/a": () => new Response("", { status: 500 }), "/v1/b": () => new Response("<html>", { status: 502 }) });
    await expect(get("/a")).rejects.toMatchObject({ status: 500 });
    await expect(get("/b")).rejects.toMatchObject({ status: 502 });
  });

  it("posts and reads the answer", async () => {
    const { calls } = mockApi({ "/v1/humidity/refresh": () => ({ created: 1, message: "" }) });
    await expect(post("/humidity/refresh", { asOf: "2026-12-14" })).resolves.toMatchObject({ created: 1 });
    expect(calls[0]).toEqual({ url: "/api/rushdesk/v1/humidity/refresh?asOf=2026-12-14", method: "POST" });
  });
});
