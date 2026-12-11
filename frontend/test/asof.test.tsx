import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { AsOfProvider, cleanAsOf, useAsOf } from "../src/state/asof";

const wrap = (route: string) => ({ children }: { children: ReactNode }) => (
  <MemoryRouter initialEntries={[route]}><AsOfProvider>{children}</AsOfProvider></MemoryRouter>
);

describe("as-of state", () => {
  it("accepts dates and date-times and refuses everything else", () => {
    expect(cleanAsOf("2026-12-14")).toBe("2026-12-14");
    expect(cleanAsOf("2026-12-14T08:30")).toBe("2026-12-14 08:30");
    expect(cleanAsOf("2026-12-14 08:30:00")).toBe("2026-12-14 08:30:00");
    expect(cleanAsOf("tomorrow")).toBeUndefined();
    expect(cleanAsOf("2026-12-14; drop table")).toBeUndefined();
    expect(cleanAsOf(null)).toBeUndefined();
  });

  it("reads the moment from the URL", () => {
    const { result } = renderHook(() => useAsOf(), { wrapper: wrap("/suppliers?asOf=2026-12-14") });
    expect(result.current.asOf).toBe("2026-12-14");
  });

  it("keeps the moment in every link it builds", () => {
    const { result } = renderHook(() => useAsOf(), { wrapper: wrap("/?asOf=2026-12-14") });
    expect(result.current.to("/lots")).toBe("/lots?asOf=2026-12-14");
    expect(result.current.to("/lots", { item: "PART003", empty: undefined })).toBe("/lots?asOf=2026-12-14&item=PART003");
  });

  it("builds plain links when no moment is chosen", () => {
    const { result } = renderHook(() => useAsOf(), { wrapper: wrap("/") });
    expect(result.current.asOf).toBeUndefined();
    expect(result.current.to("/lots")).toBe("/lots");
  });

  it("sets and clears the moment", () => {
    const { result } = renderHook(() => useAsOf(), { wrapper: wrap("/") });
    act(() => result.current.setAsOf("2026-12-21 08:00:00"));
    expect(result.current.asOf).toBe("2026-12-21 08:00:00");
    act(() => result.current.setAsOf(undefined));
    expect(result.current.asOf).toBeUndefined();
  });

  it("refuses to be used without its provider", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => renderHook(() => useAsOf())).toThrow(/AsOfProvider/);
    spy.mockRestore();
  });
});
