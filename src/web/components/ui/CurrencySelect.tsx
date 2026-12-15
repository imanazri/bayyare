import { useMemo } from "react";
import { CurrencyIcon } from "./AssetIcon";
import { Picker, type PickerOption } from "./Picker";
import { useCurrencies } from "./useCurrencies";

/** Searchable picker of supported fiat currencies. Value is the lowercase ISO code ("" = none). */
/** Most-used currencies, listed first in the USDC price pickers (when CoinGecko supports them). */
export const POPULAR_CURRENCIES = ["usd", "eur", "jpy", "cny", "gbp"] as const;

export function CurrencySelect({
  label,
  value,
  onChange,
  error,
  hint,
  allowEmpty = false,
  emptyLabel = "No preference",
  disabled,
  compact = false,
  panelAlign,
  featured,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
  hint?: string;
  allowEmpty?: boolean;
  emptyLabel?: string;
  disabled?: boolean;
  /** Small trigger with a screen-reader-only label; `"prominent"` is the filled style (see Picker). */
  compact?: boolean | "prominent" | "chip";
  /** Compact only: which trigger edge the panel lines up with (see Picker). */
  panelAlign?: "start" | "end";
  /** Codes to list first, in this order (the rest keep their order). */
  featured?: readonly string[];
}) {
  const currencies = useCurrencies();

  const options = useMemo(() => {
    const all = currencies.data?.currencies ?? [];
    const rank = (code: string) => {
      const i = featured?.indexOf(code) ?? -1;
      return i === -1 ? Number.MAX_SAFE_INTEGER : i;
    };
    // Stable sort: featured codes first in their given order, everything else as the server sent it.
    const list = featured ? [...all].sort((a, b) => rank(a.code) - rank(b.code)) : all;
    const out: PickerOption[] = [];
    if (allowEmpty) out.push({ value: "", label: emptyLabel });
    // Keep a saved value selectable even if it's missing from the current list.
    if (value && !list.some((c) => c.code === value)) {
      out.push({ value, label: value.toUpperCase(), icon: <CurrencyIcon code={value} /> });
    }
    for (const c of list) {
      out.push({
        value: c.code,
        label: c.code.toUpperCase(),
        description: c.name,
        icon: <CurrencyIcon code={c.code} />,
      });
    }
    return out;
  }, [currencies.data, allowEmpty, emptyLabel, value, featured]);

  return (
    <Picker
      label={label}
      value={value}
      onChange={onChange}
      options={options}
      placeholder="Choose a currency"
      searchable
      searchPlaceholder="Search currency"
      emptyMessage="No currency matches"
      error={
        error ?? (currencies.isError ? "Couldn't load currencies. Reload to retry." : undefined)
      }
      hint={hint}
      disabled={disabled}
      loading={currencies.isPending}
      compact={compact}
      {...(panelAlign ? { panelAlign } : {})}
    />
  );
}
