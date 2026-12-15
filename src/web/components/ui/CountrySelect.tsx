import { COUNTRY_CODES } from "@shared/countries";
import { useMemo } from "react";
import { Flag } from "./AssetIcon";
import { Picker, type PickerOption } from "./Picker";

/** Searchable country picker with flags. Value is the uppercase ISO 3166-1 alpha-2 code ("" = none). */
export function CountrySelect({
  label,
  value,
  onChange,
  error,
  hint,
  allowEmpty = false,
  emptyLabel = "Not set",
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
  const options = useMemo(() => {
    const names = new Intl.DisplayNames(undefined, { type: "region" });
    const out: PickerOption[] = COUNTRY_CODES.map((code) => ({
      value: code,
      label: names.of(code) ?? code,
      description: code,
      icon: <Flag code={code} />,
    })).sort((a, b) => a.label.localeCompare(b.label));
    // Keep a saved value selectable even if it isn't in the list.
    if (value && !out.some((o) => o.value === value)) out.unshift({ value, label: value });
    if (allowEmpty) out.unshift({ value: "", label: emptyLabel });
    return out;
  }, [allowEmpty, emptyLabel, value]);

  return (
    <Picker
      label={label}
      value={value}
      onChange={onChange}
      options={options}
      placeholder="Choose a country"
      searchable
      searchPlaceholder="Search country or code"
      emptyMessage="No country matches"
      error={error}
      hint={hint}
      disabled={disabled}
    />
  );
}
