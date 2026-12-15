import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

const cols = [
  { header: "Name", kind: "text" as const },
  { header: "Total", kind: "value" as const },
];

describe("toCsv", () => {
  it("adds a BOM and uses CRLF line endings", () => {
    expect(toCsv(cols, [["Acme", "10.00"]])).toBe("﻿Name,Total\r\nAcme,10.00\r\n");
  });

  it("quotes commas, quotes and newlines (RFC 4180)", () => {
    const out = toCsv(cols, [['Lim, "Studio"\nKL', "1"]]);
    expect(out).toContain('"Lim, ""Studio""\nKL",1');
  });

  it.each(["=SUM(A1:A9)", "+60123", "-1+1", "@cmd", "\tx"])(
    "neutralises a formula in a text cell: %s",
    (value) => {
      const line = toCsv(cols, [[value, "1"]]).split("\r\n")[1] ?? "";
      expect(line.replace(/^"/, "").startsWith("'")).toBe(true);
    },
  );

  it("leaves value columns untouched so spreadsheets read numbers", () => {
    expect(toCsv(cols, [["x", "-5.00"]])).toContain("x,-5.00");
  });

  it("keeps non-Latin text and emoji, and writes nulls as empty cells", () => {
    expect(toCsv(cols, [["株式会社 🍜", null]])).toContain("株式会社 🍜,\r\n");
  });
});
