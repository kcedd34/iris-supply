const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const integer = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

export const money = (value: number | null | undefined): string => (value == null ? "-" : dollars.format(value));
export const count = (value: number | null | undefined): string => (value == null ? "-" : integer.format(value));
export const pct = (value: number | null | undefined, digits = 0): string => (value == null ? "-" : `${value.toFixed(digits)}%`);

/** "2026-12-11 09:00:00" -> Date in local time, without any timezone shift. */
export function parseStamp(text: string): Date {
  const [date, time = "00:00:00"] = text.replace("T", " ").split(" ");
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm = 0, ss = 0] = time.split(":").map(Number);
  return new Date(y, m - 1, d, hh, mm, ss);
}

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function day(text: string | null | undefined): string {
  if (!text) return "-";
  const d = parseStamp(text);
  return `${WEEKDAY[d.getDay()]} ${MONTH[d.getMonth()]} ${d.getDate()}`;
}

export function dayTime(text: string | null | undefined): string {
  if (!text) return "-";
  const d = parseStamp(text);
  return `${day(text)}, ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function shortDate(text: string | null | undefined): string {
  if (!text) return "-";
  const d = parseStamp(text);
  return `${MONTH[d.getMonth()]} ${d.getDate()}`;
}

/** "in 3 days", "today", "2 days ago" for a whole-day distance. */
export function relativeDays(days: number): string {
  if (days === 0) return "today";
  const n = Math.abs(Math.round(days));
  const unit = n === 1 ? "day" : "days";
  return days > 0 ? `in ${n} ${unit}` : `${n} ${unit} ago`;
}

export function hoursText(hours: number): string {
  if (hours < 48) return `${hours} h`;
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return rest ? `${days} d ${rest} h` : `${days} d`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${count(n)} ${n === 1 ? one : many}`;
}

/** The date part of a stamp as YYYY-MM-DD, for date inputs. */
export const dateOnly = (stamp: string): string => stamp.slice(0, 10);
