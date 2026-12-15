import { describe, expect, it } from "vitest";
import { INITIAL_TILL, type TillState, tillReducer } from "./till";

describe("tillReducer", () => {
  it("adds products and bumps quantities on the till", () => {
    let s = tillReducer({ screen: "till", cart: [] }, { type: "add", id: "kopi" });
    s = tillReducer(s, { type: "add", id: "kopi" });
    s = tillReducer(s, { type: "add", id: "berry" });
    expect(s.cart).toEqual([
      { id: "kopi", qty: 2 },
      { id: "berry", qty: 1 },
    ]);
  });

  it("only shows a QR for a non-empty cart", () => {
    const empty: TillState = { screen: "till", cart: [] };
    expect(tillReducer(empty, { type: "showQr" })).toBe(empty);
    expect(tillReducer(INITIAL_TILL, { type: "showQr" }).screen).toBe("qr");
  });

  it("goes till → QR → paid → a new, empty sale", () => {
    let s = tillReducer(INITIAL_TILL, { type: "showQr" });
    expect(tillReducer(s, { type: "cancel" }).screen).toBe("till");
    s = tillReducer(s, { type: "pay" });
    expect(s.screen).toBe("paid");
    s = tillReducer(s, { type: "newSale" });
    expect(s).toEqual({ screen: "till", cart: [] });
  });

  it("ignores actions that don't belong to the current screen", () => {
    const qr = tillReducer(INITIAL_TILL, { type: "showQr" });
    expect(tillReducer(qr, { type: "add", id: "kopi" })).toBe(qr);
    expect(tillReducer(qr, { type: "clear" })).toBe(qr);
    expect(tillReducer(INITIAL_TILL, { type: "pay" })).toBe(INITIAL_TILL);
    expect(tillReducer(INITIAL_TILL, { type: "newSale" })).toBe(INITIAL_TILL);
  });
});
