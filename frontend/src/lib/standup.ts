import type { Action, Brief } from "../api/types";
import { dateOnly, money } from "./format";

/** A short message Sam can send to the person to call. It only drafts: nothing is sent from the app. */
export function draftMessage(action: Action): string | null {
  if (!action.who) return null;
  const first = action.who.name.split(" ")[0] || action.who.name;
  if (action.kind === "call-supplier") {
    return `Hi ${first}, our shipments from you are arriving after the requested dates and the holiday orders are waiting on them. `
      + "Can you confirm today when the open shipments will reach us and what you can move forward? Thank you.";
  }
  return `Hi ${first}, ${action.title.charAt(0).toLowerCase()}${action.title.slice(1)}. Can you help today?`;
}

/** The "Do these first" list as plain text for a standup, an email or a chat message. Closed items are left out. */
export function standupText(data: Brief): string {
  const open = data.actions.filter((a) => a.issueStatus !== "closed");
  const lines = [`Monday brief, ${dateOnly(data.asOf)}`, ""];
  if (!open.length) {
    lines.push("Nothing is urgent.");
    return lines.join("\n");
  }
  open.forEach((a, i) => {
    lines.push(`${i + 1}. ${a.title}${a.valueAtRisk > 0 ? ` (${money(a.valueAtRisk)} at stake)` : ""}`);
    lines.push(`   ${a.detail}`);
    if (a.who) lines.push(`   Call: ${a.who.name}${a.who.role ? `, ${a.who.role}` : ""}${a.who.phone ? `, ${a.who.phone}` : ""}`);
    const draft = draftMessage(a);
    if (draft) lines.push(`   Draft: ${draft}`);
    lines.push("");
  });
  return lines.join("\n").trimEnd() + "\n";
}
