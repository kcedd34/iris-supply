import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PrintSheet } from "../src/pages/Brief";
import { brief } from "./fixtures";

describe("the printed brief", () => {
  it("lists the open actions with a box to tick, who to call and room for notes", () => {
    render(<PrintSheet data={brief()} />);
    const sheet = screen.getByTestId("print-sheet");
    expect(sheet).toHaveTextContent("Monday brief, 2026-12-11");
    expect(sheet.querySelectorAll("li")).toHaveLength(2);
    expect(sheet.querySelectorAll(".print-box")).toHaveLength(2);
    expect(sheet.querySelectorAll(".print-note")).toHaveLength(2);
    expect(sheet).toHaveTextContent("Call Prairie Crunch Snacks");
    expect(sheet).toHaveTextContent("$15,505 at stake");
    expect(sheet).toHaveTextContent("Call Sam Prairie".replace("Sam Prairie", brief().actions[0].who!.name));
  });

  it("leaves out what is already done", () => {
    const data = brief();
    data.actions[0] = { ...data.actions[0], issueStatus: "closed" };
    render(<PrintSheet data={data} />);
    expect(screen.getByTestId("print-sheet").querySelectorAll("li")).toHaveLength(1);
    expect(screen.queryByText("Call Prairie Crunch Snacks")).not.toBeInTheDocument();
  });

  it("says so when nothing is urgent", () => {
    const data = brief();
    data.actions = [];
    render(<PrintSheet data={data} />);
    expect(screen.getByText("Nothing is urgent.")).toBeInTheDocument();
  });

  it("is hidden from the screen reader and the screen, and shown only to the printer", () => {
    render(<PrintSheet data={brief()} />);
    const sheet = screen.getByTestId("print-sheet");
    expect(sheet).toHaveAttribute("aria-hidden", "true");
    expect(sheet).toHaveClass("print-only");
  });
});
