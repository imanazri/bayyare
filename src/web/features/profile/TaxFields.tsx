import type { TaxSettings, TaxSettingsInput } from "@shared/schemas/profile";
import { countryDefaults } from "@shared/tax-presets";
import { TextField } from "@web/components/ui/Field";
import { SegmentedControl } from "@web/components/ui/SegmentedControl";
import { Switch } from "@web/components/ui/Switch";

/** The tax part of a form, as typed (strings), before the shared schema checks it. */
export type TaxForm = {
  enabled: boolean;
  name: string;
  rate: string;
  inclusive: boolean;
  registrationNo: string;
};

export function taxFormFrom(t: TaxSettings): TaxForm {
  return {
    enabled: t.enabled,
    name: t.name ?? "",
    rate: t.rate ?? "",
    inclusive: t.inclusive,
    registrationNo: t.registrationNo ?? "",
  };
}

export const toTaxInput = (f: TaxForm): TaxSettingsInput => ({ ...f });

/**
 * The country's suggested tax name, rate and price display, keeping the merchant's on/off choice
 * and registration number. Unchanged when the country has no suggestion.
 */
export function withPreset(f: TaxForm, country: string): TaxForm {
  const tax = countryDefaults(country)?.tax;
  if (!tax) return f;
  return { ...f, name: tax.name, rate: tax.rate ?? "", inclusive: tax.inclusive };
}

const MODES = [
  { value: "added", label: "Added at checkout" },
  { value: "included", label: "Included in prices" },
] as const;

/**
 * Charge tax (off by default), then its name, rate, registration number and whether prices
 * include it. `errors` uses the profile schema's paths ("tax.rate"…).
 */
export function TaxFields({
  value,
  onChange,
  errors,
  country,
}: {
  value: TaxForm;
  onChange: (next: TaxForm) => void;
  errors: Record<string, string>;
  /** Uppercase alpha-2, for the suggestion's wording and note. */
  country: string;
}) {
  const preset = country ? countryDefaults(country)?.tax : undefined;
  const set = <K extends keyof TaxForm>(key: K, v: TaxForm[K]) => onChange({ ...value, [key]: v });

  return (
    // 4 columns at the parent form's gap, so the fields line up with the rows above.
    <div className="grid grid-cols-4 items-start gap-x-4 gap-y-5">
      <Switch
        className="col-span-4"
        checked={value.enabled}
        onChange={(on) => set("enabled", on)}
        description={`Turn on if you're registered for ${preset?.name ?? "sales tax"}.`}
      >
        Charge tax
      </Switch>
      {value.enabled && (
        <>
          <TextField
            className="col-span-2 sm:col-span-1"
            label="Name"
            value={value.name}
            onChange={(v) => set("name", v)}
            error={errors["tax.name"]}
            placeholder="SST"
            autoComplete="off"
            maxLength={20}
            required
          />
          <TextField
            className="col-span-2 sm:col-span-1"
            label="Rate (%)"
            value={value.rate}
            onChange={(v) => set("rate", v)}
            error={errors["tax.rate"]}
            inputMode="decimal"
            placeholder="6"
            autoComplete="off"
            inputClassName="tabular-nums"
            required
          />
          <TextField
            label="Registration no."
            className="col-span-4 sm:col-span-2"
            value={value.registrationNo}
            onChange={(v) => set("registrationNo", v)}
            error={errors["tax.registrationNo"]}
            hint="Optional. Shown on receipts."
            autoComplete="off"
            spellCheck={false}
            maxLength={40}
            inputClassName="font-mono"
          />
          <div className="col-span-4 flex flex-col gap-2">
            <SegmentedControl
              label="How prices work"
              options={MODES}
              value={value.inclusive ? "included" : "added"}
              onChange={(m) => set("inclusive", m === "included")}
            />
            <p className="text-neutral-500 text-xs">
              {preset?.note ? `${preset.note} ` : ""}Check with your accountant.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
