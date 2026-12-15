import { describe, expect, it } from "vitest";
import { clampIso, isOutOfRange, localTodayIso, parseIsoDate, toIsoDate } from "./calendar";

describe("calendar helpers", () => {
  it("round-trips ISO dates without time-zone drift", () => {
    for (const iso of ["2026-01-01", "2026-12-31", "2024-02-29", "1999-07-04"]) {
      const d = parseIsoDate(iso);
      expect(d).not.toBeNull();
      expect(toIsoDate(d as Date)).toBe(iso);
    }
  });

  it("rejects malformed and overflowing dates", () => {
    expect(parseIsoDate("2026-02-30")).toBeNull();
    expect(parseIsoDate("2025-02-29")).toBeNull();
    expect(parseIsoDate("2026-13-01")).toBeNull();
    expect(parseIsoDate("26-1-1")).toBeNull();
    expect(parseIsoDate("")).toBeNull();
  });

  it("checks and clamps against open or closed bounds", () => {
    expect(isOutOfRange("2026-12-01", "2026-12-08")).toBe(true);
    expect(isOutOfRange("2026-12-08", "2026-12-08")).toBe(false);
    expect(isOutOfRange("2026-12-31", undefined, "2026-12-20")).toBe(true);
    expect(isOutOfRange("2026-12-31", "", "")).toBe(false);
    expect(clampIso("2026-12-01", "2026-12-08")).toBe("2026-12-08");
    expect(clampIso("2026-12-31", undefined, "2026-12-20")).toBe("2026-12-20");
  });

  it("formats the local calendar date, not the UTC one", () => {
    expect(localTodayIso(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});
