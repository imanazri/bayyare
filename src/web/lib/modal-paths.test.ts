import { describe, expect, it } from "vitest";
import { backgroundOf, modalFallbackPath } from "./modal-paths";

describe("modalFallbackPath", () => {
  it("puts the right page behind each modal", () => {
    expect(modalFallbackPath("/profile")).toBe("/");
    expect(modalFallbackPath("/profile/")).toBe("/");
    expect(modalFallbackPath("/products/new")).toBe("/products");
    expect(modalFallbackPath("/products/b0000000-0000-4000-8000-000000000001")).toBe("/products");
    expect(modalFallbackPath("/sales/abc")).toBe("/sales");
  });

  it("ignores every other URL", () => {
    for (const p of [
      "/",
      "/sell",
      "/sales",
      "/products",
      "/export",
      "/products/a/b",
      "/dev/components",
    ]) {
      expect(modalFallbackPath(p)).toBeNull();
    }
  });
});

describe("backgroundOf", () => {
  it("reads a stored background location and ignores anything else", () => {
    const bg = { pathname: "/", search: "", hash: "" };
    expect(backgroundOf({ backgroundLocation: bg })).toEqual(bg);
    expect(backgroundOf(null)).toBeNull();
    expect(backgroundOf({ backgroundLocation: "/" })).toBeNull();
    expect(backgroundOf("x")).toBeNull();
  });
});
