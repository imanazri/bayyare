// Product options (decisions.md, 2026-12-15 "Product options"): up to two groups per product
// (Size: S / M / L, Type: Hot / Iced), each choice optionally adding to the price. The till sends
// the picked choice names with the product id; the server prices the line from the DB.
import { Decimal, parseDecimal } from "./money/decimal";

export const OPTION_LIMITS = { groups: 2, choices: 10, name: 20 } as const;

/** sale_items.name is at most 80 characters (DB check). */
export const SALE_ITEM_NAME_MAX = 80;

export type OptionChoice = {
  name: string;
  /** Added to the product's price, a fiat decimal string ("0", "2.00"). */
  priceDelta: string;
};
export type OptionGroup = { name: string; choices: OptionChoice[] };

/**
 * The extra price of the picked choices, one per group in the product's order; null when they
 * don't match the product's groups (a missing, extra or unknown choice).
 */
export function optionsExtra(
  groups: readonly OptionGroup[],
  picks: readonly string[],
): Decimal | null {
  if (picks.length !== groups.length) return null;
  let extra = new Decimal(0);
  for (const [i, group] of groups.entries()) {
    const choice = group.choices.find((c) => c.name === picks[i]);
    if (!choice) return null;
    extra = extra.add(parseDecimal(choice.priceDelta));
  }
  return extra;
}

/** "T-shirt · L / Black", within the sale item limit: the product's part is shortened if needed. */
export function optionLineName(name: string, picks: readonly string[]): string {
  if (picks.length === 0) return name.slice(0, SALE_ITEM_NAME_MAX);
  const suffix = ` · ${picks.join(" / ")}`;
  const room = SALE_ITEM_NAME_MAX - suffix.length;
  const base = name.length <= room ? name : `${name.slice(0, Math.max(1, room - 1)).trimEnd()}…`;
  return `${base}${suffix}`;
}
