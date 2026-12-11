import type { SupplierStatus } from "../api/types";
import type { Tone } from "../ui/Primitives";

export function toneOf(status: SupplierStatus): Tone {
  return status === "poor" ? "poor" : status === "watch" ? "watch" : status === "good" ? "good" : "none";
}
