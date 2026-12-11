import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { HumidityChart } from "../src/charts/HumidityChart";
import { ExpiryBars } from "../src/charts/ExpiryBars";
import { TrendChart } from "../src/charts/TrendChart";
import { Combobox } from "../src/ui/Combobox";
import { Bar, Callout, Empty, ErrorBox, Stat, StatusChip, statusText } from "../src/ui/Primitives";
import { Stepper } from "../src/ui/Stepper";
import { HttpError } from "../src/api/client";
import { MemoryRouter } from "react-router-dom";
import { toneOf } from "../src/lib/risk";
import { humidity } from "./fixtures";

describe("primitives", () => {
  it("shows a supplier status as words, not only colour", () => {
    render(<StatusChip status="poor" />);
    expect(screen.getByText("Late too often")).toBeInTheDocument();
    expect(statusText("good")).toBe("On track");
    expect(statusText("weird")).toBe("weird");
  });

  it("clamps a bar between zero and full", () => {
    const { container, rerender } = render(<Bar value={150} />);
    expect((container.querySelector("span") as HTMLElement).style.width).toBe("100%");
    rerender(<Bar value={-5} />);
    expect((container.querySelector("span") as HTMLElement).style.width).toBe("0%");
    rerender(<Bar value={30} max={60} />);
    expect((container.querySelector("span") as HTMLElement).style.width).toBe("50%");
  });

  it("renders a stat as a link when it has a target", () => {
    render(<MemoryRouter><Stat label="Late" value="3" to="/orders" /></MemoryRouter>);
    expect(screen.getByRole("link", { name: /Late/ })).toHaveAttribute("href", "/orders");
  });

  it("announces errors", async () => {
    const retry = vi.fn();
    render(<ErrorBox error={new HttpError(500, null, "Server said no")} retry={retry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Server said no");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalled();
  });

  it("explains an empty state", () => {
    render(<Empty title="Nothing is urgent">All good.</Empty>);
    expect(screen.getByText("Nothing is urgent")).toBeInTheDocument();
  });

  it("uses a status role for information and an alert for trouble", () => {
    render(<><Callout>Hello</Callout><Callout tone="bad">Broken</Callout></>);
    expect(screen.getByRole("status")).toHaveTextContent("Hello");
    expect(screen.getByRole("alert")).toHaveTextContent("Broken");
  });

  it("maps statuses to tones", () => {
    expect([toneOf("poor"), toneOf("watch"), toneOf("good"), toneOf("unknown")]).toEqual(["poor", "watch", "good", "none"]);
  });
});

describe("combobox", () => {
  const options = [
    { value: "PART001", label: "Candy Canes (12 ct)", hint: "PART001" },
    { value: "PART003", label: "Butter Sugar Cookies (12 ct)", hint: "PART003" },
    { value: "PART004", label: "Gingerbread Cookies (10 ct)", hint: "PART004" },
  ];
  function Harness({ onPick }: { onPick: (v: string) => void }) {
    const [value, setValue] = useState<string | undefined>("PART001");
    return <Combobox label="Item" options={options} value={value} onChange={(v) => { setValue(v); onPick(v); }} />;
  }

  it("shows the chosen option", () => {
    render(<Harness onPick={() => undefined} />);
    expect(screen.getByRole("combobox", { name: "Item" })).toHaveValue("Candy Canes (12 ct)");
  });

  it("filters while typing and picks with Enter", async () => {
    const onPick = vi.fn();
    render(<Harness onPick={onPick} />);
    const box = screen.getByRole("combobox", { name: "Item" });
    await userEvent.click(box);
    await userEvent.type(box, "cookies");
    expect(within(screen.getByRole("listbox")).getAllByRole("option")).toHaveLength(2);
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(onPick).toHaveBeenCalledWith("PART004");
  });

  it("tells the user when nothing matches", async () => {
    render(<Harness onPick={() => undefined} />);
    const box = screen.getByRole("combobox", { name: "Item" });
    await userEvent.click(box);
    await userEvent.type(box, "zzz");
    expect(screen.getByText("Nothing matches.")).toBeInTheDocument();
  });

  it("closes on Escape and picks with the mouse", async () => {
    const onPick = vi.fn();
    render(<Harness onPick={onPick} />);
    const box = screen.getByRole("combobox", { name: "Item" });
    await userEvent.click(box);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    await userEvent.click(box);
    await userEvent.click(screen.getByRole("option", { name: /Butter Sugar/ }));
    expect(onPick).toHaveBeenCalledWith("PART003");
  });
});

describe("stepper", () => {
  it("steps and stays inside its limits", async () => {
    const onChange = vi.fn();
    function Harness() {
      const [v, setV] = useState(21);
      return <Stepper label="Days" value={v} min={0} max={30} step={7} onChange={(n) => { setV(n); onChange(n); }} />;
    }
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Increase Days" }));
    expect(onChange).toHaveBeenLastCalledWith(28);
    await userEvent.click(screen.getByRole("button", { name: "Increase Days" }));
    expect(onChange).toHaveBeenLastCalledWith(30);
    await userEvent.click(screen.getByRole("button", { name: "Decrease Days" }));
    expect(onChange).toHaveBeenLastCalledWith(23);
  });

  it("accepts typed numbers and ignores nonsense", async () => {
    const onChange = vi.fn();
    function Harness() {
      const [v, setV] = useState(5);
      return <Stepper label="Qty" value={v} onChange={(n) => { setV(n); onChange(n); }} />;
    }
    render(<Harness />);
    const input = screen.getByLabelText("Qty");
    await userEvent.clear(input);
    expect(onChange).toHaveBeenLastCalledWith(1);
    await userEvent.type(input, "2");
    expect(onChange).toHaveBeenLastCalledWith(12);
  });
});

describe("charts", () => {
  it("describes the humidity chart for a screen reader", () => {
    const h = humidity();
    render(<HumidityChart series={h.series} high={80} critical={90} asOf={h.asOf} spells={h.spells} />);
    const chart = screen.getByRole("img");
    expect(chart).toHaveAccessibleName(/peak 83 percent/);
    expect(chart).toHaveAccessibleName(/Limits at 80 and 90 percent/);
  });

  it("draws observed and forecast lines and the limits", () => {
    const h = humidity();
    const { container } = render(<HumidityChart series={h.series} high={80} critical={90} asOf={h.asOf} spells={[]} />);
    expect(container.querySelectorAll("path")).toHaveLength(2);
    expect(screen.getByText("alert 80%")).toBeInTheDocument();
    expect(screen.getByText("critical 90%")).toBeInTheDocument();
  });

  it("says so when there are no readings", () => {
    render(<HumidityChart series={[]} high={80} critical={90} asOf="2026-12-11 09:00:00" spells={[]} />);
    expect(screen.getByText("No readings loaded yet.")).toBeInTheDocument();
  });

  it("needs two weeks before it draws a trend", () => {
    const { rerender } = render(<TrendChart points={[{ weekOf: "2026-11-16", onTimePct: 60, deliveries: 10 }]} watch={90} warning={80} />);
    expect(screen.getByText("Not enough weeks to draw a trend.")).toBeInTheDocument();
    rerender(<TrendChart points={[{ weekOf: "2026-11-16", onTimePct: 60, deliveries: 10 }, { weekOf: "2026-11-23", onTimePct: 90, deliveries: 12 }]} watch={90} warning={80} />);
    expect(screen.getByRole("img")).toHaveAccessibleName(/latest week 90 percent/);
  });

  it("stacks expired and expiring units per item and reports clicks", async () => {
    const onPick = vi.fn();
    render(<ExpiryBars items={[{ item: "PART003", name: "Butter Sugar Cookies", expired: 10, expiring: 30, lots: 3, nextExpiry: "2026-12-14" }]} onPick={onPick} />);
    expect(screen.getByRole("img", { name: "10 expired and 30 expiring soon" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Butter Sugar Cookies" }));
    expect(onPick).toHaveBeenCalledWith("PART003");
  });

  it("has a calm empty state for expiry bars", () => {
    render(<ExpiryBars items={[]} />);
    expect(screen.getByText("Nothing is expiring in this window.")).toBeInTheDocument();
  });
});
