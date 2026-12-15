import { describe, expect, it } from "vitest";
import { change, rangeDates, share } from "./periods";

const NOW = Date.parse("2026-12-15T10:00:00Z");

describe("rangeDates", () => {
  it("gives inclusive UTC days", () => {
    expect(rangeDates("today", NOW)).toEqual({ from: "2026-12-15", to: "2026-12-15" });
    expect(rangeDates("7d", NOW)).toEqual({ from: "2026-12-09", to: "2026-12-15" });
    expect(rangeDates("30d", NOW)).toEqual({ from: "2026-11-16", to: "2026-12-15" });
    expect(rangeDates("month", NOW)).toEqual({ from: "2026-12-01", to: "2026-12-15" });
  });
});

describe("change", () => {
  it("compares with the previous period", () => {
    expect(change("110", "100")).toBe("+10%");
    expect(change("95", "100")).toBe("−5%");
    expect(change("50", "0")).toBeNull();
  });
});

describe("share", () => {
  it("is a whole-number percent with a bar width", () => {
    expect(share("1", "3")).toEqual({ text: "33%", width: "33.33" });
    expect(share("0", "0")).toEqual({ text: "0%", width: "0" });
    expect(share("10.00", "10.00")).toEqual({ text: "100%", width: "100" });
  });
});
