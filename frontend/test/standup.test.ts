import { describe, expect, it } from "vitest";
import { draftMessage, standupText } from "../src/lib/standup";
import type { Action, Brief } from "../src/api/types";

const action = (over: Partial<Action> = {}): Action => ({
  id: "call-sup-1", kind: "call-supplier", priority: 1, title: "Call Golden Oven Bakery", detail: "64% on time; 3 shipments are on the road and late.",
  who: { name: "Ana Souza", role: "Account manager", phone: "555-0100", email: "ana@example.com" }, route: "/suppliers/SUP-0002",
  valueAtRisk: 1234.5, valueBasis: "basket value", issueUid: "RD-CALL-SUP-1", issueStatus: null, ...over,
});
const brief = (actions: Action[]) => ({ asOf: "2026-12-11 09:00:00", actions }) as unknown as Brief;

describe("standup text", () => {
  it("lists the open actions with dollars, who to call and a draft", () => {
    const text = standupText(brief([action()]));
    expect(text).toContain("Monday brief, 2026-12-11");
    expect(text).toContain("1. Call Golden Oven Bakery ($1,235 at stake)");
    expect(text).toContain("Call: Ana Souza, Account manager, 555-0100");
    expect(text).toContain("Draft: Hi Ana, our shipments from you are arriving after the requested dates");
  });

  it("leaves out items already marked done and renumbers", () => {
    const text = standupText(brief([action({ issueStatus: "closed" }), action({ id: "b", title: "Move the lots before the damp air", kind: "humidity", valueAtRisk: 0, who: null })]));
    expect(text).not.toContain("Golden Oven");
    expect(text).toContain("1. Move the lots before the damp air\n");
    expect(text).not.toContain("at stake");
  });

  it("says so when nothing is urgent", () => {
    expect(standupText(brief([]))).toContain("Nothing is urgent.");
    expect(standupText(brief([action({ issueStatus: "closed" })]))).toContain("Nothing is urgent.");
  });

  it("drafts nothing when there is nobody to call", () => {
    expect(draftMessage(action({ who: null }))).toBeNull();
  });

  it("drafts a generic line for other kinds", () => {
    expect(draftMessage(action({ kind: "humidity", title: "Move the lots" }))).toBe("Hi Ana, move the lots. Can you help today?");
  });
});
