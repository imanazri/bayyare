import { PayAsset } from "@shared/domain";
import { Decimal, fiatToAssetBaseUnits } from "@shared/money";
import { SWAP_TOKENS, SwapToken } from "@shared/swap-tokens";
import { PAY_TOKENS } from "@shared/tokens";
import { describe, expect, it } from "vitest";
import {
  EXAMPLE_SALE,
  EXAMPLE_USDC_PRICE,
  FEATURES,
  quoteCart,
  SETTLE_COINS,
  SWAP_COINS,
} from "./content";

describe("landing coins", () => {
  it("lists only the non-local settlement assets, then local stablecoins as one group", () => {
    const expected = PayAsset.filter((a) => {
      const peg = PAY_TOKENS[a].pegCurrency;
      return peg === null || peg === "usd";
    }).map((a) => PAY_TOKENS[a].symbol);
    expect(SETTLE_COINS.filter((c) => !c.local).map((c) => c.symbol)).toEqual(expected);
    expect(expected).toEqual(["USDC", "SOL"]);
    const local = SETTLE_COINS.filter((c) => c.local);
    expect(local).toHaveLength(1);
    expect(local[0]?.logo).toBeNull();
    // MYRC is offered as a local stablecoin, never named on the landing.
    expect(SETTLE_COINS.some((c) => c.symbol === "MYRC")).toBe(false);
  });

  it("lists exactly the swap registry, each with its own logo", () => {
    expect(SWAP_COINS.map((c) => c.symbol)).toEqual(SwapToken.map((t) => SWAP_TOKENS[t].symbol));
    for (const c of [...SWAP_COINS, ...SETTLE_COINS.filter((s) => !s.local)]) {
      expect(c.logo).toBe(`/tokens/logos/${c.symbol.toLowerCase()}.png`);
    }
  });
});

describe("landing example sale", () => {
  it("adds 6% tax on 2 × 9.00 + 12.50", () => {
    expect(EXAMPLE_SALE.subtotal).toBe("30.50");
    expect(EXAMPLE_SALE.tax).toBe("1.83");
    expect(EXAMPLE_SALE.total).toBe("32.33");
  });

  it("asks for the USDC amount rounded up to the base unit, at the fixed example rate", () => {
    // 32.33 / 4.1776 = 7.738893…, rounded up to 6 decimals.
    expect(EXAMPLE_SALE.usdcUnits).toBe(7_738_894n);
    expect(EXAMPLE_SALE.usdcUnits).toBe(
      fiatToAssetBaseUnits(new Decimal("32.33"), new Decimal(EXAMPLE_USDC_PRICE), "USDC"),
    );
    expect(EXAMPLE_SALE.usdcLabel).toMatch(/ USDC$/);
  });
});

describe("landing features", () => {
  it("covers the four areas of the app", () => {
    expect(FEATURES.map((f) => f.key)).toEqual(["products", "sell", "overview", "export"]);
  });
});

describe("quoteCart", () => {
  it("quotes an empty cart as zero and asks for no USDC", () => {
    const q = quoteCart([]);
    expect(q.count).toBe(0);
    expect(q.total).toBe("0.00");
    expect(q.usdcUnits).toBe(0n);
  });

  it("sums lines, adds 6% tax and rounds the USDC up", () => {
    const q = quoteCart([
      { id: "kopi", qty: 3 },
      { id: "chocolate", qty: 1 },
    ]);
    // 3 × 3.50 + 8.00 = 18.50; tax 1.11; total 19.61
    expect(q.count).toBe(4);
    expect(q.subtotal).toBe("18.50");
    expect(q.tax).toBe("1.11");
    expect(q.total).toBe("19.61");
    expect(q.usdcUnits).toBe(
      fiatToAssetBaseUnits(new Decimal("19.61"), new Decimal(EXAMPLE_USDC_PRICE), "USDC"),
    );
  });
});
