import { isTaxRate } from "@shared/money/tax";
import {
  type ProfileDto,
  type UpdateProfileInput,
  updateProfileInput,
} from "@shared/schemas/profile";
import { countryDefaults } from "@shared/tax-presets";
import { Button } from "@web/components/ui/Button";
import { CountrySelect } from "@web/components/ui/CountrySelect";
import { CurrencySelect } from "@web/components/ui/CurrencySelect";
import { TextField } from "@web/components/ui/Field";
import { errorMessage, issuesToFieldErrors } from "@web/components/ui/form-errors";
import { useCurrencies } from "@web/components/ui/useCurrencies";
import { StoreIconPicker } from "@web/features/profile/StoreIcon";
import {
  TaxFields,
  type TaxForm,
  taxFormFrom,
  toTaxInput,
  withPreset,
} from "@web/features/profile/TaxFields";
import { useUpdateProfile } from "@web/features/profile/useProfile";
import { type FormEvent, useId, useState } from "react";
import { StepLayout } from "./Onboarding";
import { StorePreview } from "./StorePreview";
import type { OnboardingStep } from "./step";

/**
 * Step 2: the store's icon, name, country, currency and sales tax, with the store as customers
 * will see it beside the form.
 */
export function StoreStep({
  profile,
  go,
}: {
  profile: ProfileDto;
  go: (step: OnboardingStep) => void;
}) {
  const update = useUpdateProfile();
  const currencies = useCurrencies();
  const formId = useId();
  const [name, setName] = useState(profile.businessName ?? "");
  const [icon, setIcon] = useState<string | null>(profile.storeIcon);
  const [country, setCountry] = useState(profile.country ?? "");
  const [currency, setCurrency] = useState(profile.baseCurrency);
  const [tax, setTax] = useState<TaxForm>(() => taxFormFrom(profile.tax));
  const [errors, setErrors] = useState<Record<string, string>>({});

  // A country fills in its currency (when supported) and its usual tax; all of it stays editable.
  function pickCountry(code: string) {
    setCountry(code);
    const suggested = countryDefaults(code);
    if (!suggested) return;
    if (currencies.data?.currencies.some((c) => c.code === suggested.currency)) {
      setCurrency(suggested.currency);
    }
    setTax((t) => withPreset(t, code));
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const input: UpdateProfileInput = {
      businessName: name,
      storeIcon: icon,
      baseCurrency: currency,
      country: country || null,
      tax: toTaxInput(tax),
    };
    const parsed = updateProfileInput.safeParse(input);
    if (!parsed.success) {
      setErrors(issuesToFieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    // First time: move on before the name lands, or the saved name would end onboarding here.
    // Coming back from a later step: move on only once it's saved.
    const first = profile.businessName === null;
    if (first) go("product");
    update.mutate(input, { onSuccess: () => !first && go("product") });
  }

  return (
    <StepLayout
      number={2}
      title="Set up your store"
      intro="Change any of this later in Profile."
      actions={
        <>
          <div aria-live="polite" className="mr-auto text-sm empty:hidden">
            {update.isError && <p className="text-danger-700">{errorMessage(update.error)}</p>}
          </div>
          <Button
            type="submit"
            form={formId}
            loading={update.isPending}
            className="min-h-12 px-6 text-base"
          >
            Continue
          </Button>
        </>
      }
      previewLabel="Store preview"
      preview={
        <StorePreview
          store={{
            name,
            icon,
            country,
            currency,
            tax:
              tax.enabled && tax.name.trim() && isTaxRate(tax.rate.trim())
                ? { name: tax.name.trim(), rate: tax.rate.trim(), inclusive: tax.inclusive }
                : null,
          }}
        />
      }
    >
      {/* A 4-column grid (TaxFields repeats it at the same width and gap, so its columns line up):
          the icon takes the first column, Currency and Registration no. share the halfway line, and
          Name and Rate split the first half. */}
      <form
        id={formId}
        onSubmit={submit}
        noValidate
        className="grid grid-cols-4 items-start gap-x-4 gap-y-5"
      >
        {/* Row 1: the square icon (one column) beside the name (three). */}
        <StoreIconPicker value={icon} onChange={setIcon} className="col-span-1" />
        <TextField
          className="col-span-3"
          label="Store name"
          hint="Customers see it when they scan to pay."
          value={name}
          onChange={setName}
          error={errors.businessName}
          autoComplete="organization"
          maxLength={60}
          required
          autoFocus
        />
        <div className="col-span-2 min-w-0">
          <CountrySelect
            label="Country"
            value={country}
            onChange={pickCountry}
            error={errors.country}
          />
        </div>
        <div className="col-span-2 min-w-0">
          <CurrencySelect
            label="Currency"
            value={currency}
            onChange={setCurrency}
            error={errors.baseCurrency}
          />
        </div>
        <div className="col-span-4 border-neutral-200 border-t-[0.5px] pt-5">
          <TaxFields value={tax} onChange={setTax} errors={errors} country={country} />
        </div>
      </form>
    </StepLayout>
  );
}
