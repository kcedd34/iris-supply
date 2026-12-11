import { count, day, dayTime, hoursText, money, parseStamp, pct, plural, relativeDays, shortDate, dateOnly } from "../src/lib/format";

describe("format", () => {
  it("formats money without cents and tolerates missing values", () => {
    expect(money(53339.42)).toBe("$53,339");
    expect(money(null)).toBe("-");
    expect(money(0)).toBe("$0");
  });

  it("formats counts and percentages", () => {
    expect(count(61599)).toBe("61,599");
    expect(count(undefined)).toBe("-");
    expect(pct(58.94)).toBe("59%");
    expect(pct(58.94, 1)).toBe("58.9%");
    expect(pct(null)).toBe("-");
  });

  it("reads a database stamp without shifting the time zone", () => {
    const d = parseStamp("2026-12-11 09:30:15");
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 11, 11, 9, 30]);
    expect(parseStamp("2026-12-11T00:00:00").getHours()).toBe(0);
    expect(parseStamp("2026-12-11").getDate()).toBe(11);
  });

  it("writes days the way a warehouse says them", () => {
    expect(day("2026-12-11 09:00:00")).toBe("Fri Dec 11");
    expect(dayTime("2026-12-13 18:00:00")).toBe("Sun Dec 13, 18:00");
    expect(shortDate("2027-01-03")).toBe("Jan 3");
    expect(day(null)).toBe("-");
    expect(dayTime(undefined)).toBe("-");
  });

  it("describes distances", () => {
    expect(relativeDays(0)).toBe("today");
    expect(relativeDays(1)).toBe("in 1 day");
    expect(relativeDays(-3)).toBe("3 days ago");
    expect(hoursText(12)).toBe("12 h");
    expect(hoursText(37)).toBe("37 h");
    expect(hoursText(55)).toBe("2 d 7 h");
    expect(hoursText(72)).toBe("3 d");
  });

  it("pluralises", () => {
    expect(plural(1, "lot")).toBe("1 lot");
    expect(plural(5, "lot")).toBe("5 lots");
    expect(plural(2, "damp spell")).toBe("2 damp spells");
    expect(plural(0, "shipment")).toBe("0 shipments");
  });

  it("keeps the date part for inputs", () => {
    expect(dateOnly("2026-12-11 09:00:00")).toBe("2026-12-11");
  });
});
