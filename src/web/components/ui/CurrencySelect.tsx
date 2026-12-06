import { Select } from "./Field";
import { useCurrencies } from "./useCurrencies";

/** Native select of supported fiat currencies. Value is the lowercase ISO code ("" = none). */
export function CurrencySelect({
  label,
  value,
  onChange,
  error,
  hint,
  allowEmpty = false,
  emptyLabel = "No preference",
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
  hint?: string;
  allowEmpty?: boolean;
  emptyLabel?: string;
  disabled?: boolean;
}) {
  const currencies = useCurrencies();
  const list = currencies.data?.currencies ?? [];
  const known = list.some((c) => c.code === value);

  return (
    <Select
      label={label}
      value={value}
      onChange={onChange}
      error={
        error ?? (currencies.isError ? "Couldn't load currencies. Reload to retry." : undefined)
      }
      hint={hint}
      disabled={disabled || currencies.isPending}
    >
      {currencies.isPending && <option value={value}>Loading currencies…</option>}
      {(allowEmpty || (!value && !currencies.isPending)) && (
        <option value="">{allowEmpty ? emptyLabel : "Choose a currency"}</option>
      )}
      {/* Keep a saved value selectable even if it's missing from the current list. */}
      {value && !known && !currencies.isPending && (
        <option value={value}>{value.toUpperCase()}</option>
      )}
      {list.map((c) => (
        <option key={c.code} value={c.code}>
          {c.code.toUpperCase()} — {c.name}
        </option>
      ))}
    </Select>
  );
}
