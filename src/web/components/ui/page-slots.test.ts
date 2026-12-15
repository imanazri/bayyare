import { describe, expect, it } from "vitest";
import { pageSlots } from "./page-slots";

const show = (page: number, count: number) =>
  pageSlots(page, count)
    .map((s) => (s.kind === "page" ? String(s.page) : "…"))
    .join(" ");

describe("pageSlots", () => {
  it("lists every page when there are 7 or fewer", () => {
    expect(show(1, 1)).toBe("1");
    expect(show(3, 7)).toBe("1 2 3 4 5 6 7");
  });

  it("keeps first, last and the current page's neighbours, in 7 slots", () => {
    expect(show(1, 20)).toBe("1 2 3 4 5 … 20");
    expect(show(4, 20)).toBe("1 2 3 4 5 … 20");
    expect(show(5, 20)).toBe("1 … 4 5 6 … 20");
    expect(show(10, 20)).toBe("1 … 9 10 11 … 20");
    expect(show(16, 20)).toBe("1 … 15 16 17 … 20");
    expect(show(17, 20)).toBe("1 … 16 17 18 19 20");
    expect(show(20, 20)).toBe("1 … 16 17 18 19 20");
  });

  it("never hides a single page behind a gap", () => {
    expect(show(4, 8)).toBe("1 2 3 4 5 … 8");
    expect(show(5, 8)).toBe("1 … 4 5 6 7 8");
  });

  it("always yields 7 slots above 7 pages, and clamps an out-of-range page", () => {
    for (let p = 1; p <= 30; p++) expect(pageSlots(p, 30)).toHaveLength(7);
    expect(show(99, 10)).toBe(show(10, 10));
    expect(show(0, 10)).toBe(show(1, 10));
  });
});
