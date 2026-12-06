import { usePrivy } from "@privy-io/react-auth";
import type { ProfileDto } from "@shared/schemas/profile";
import { updateProfileInput } from "@shared/schemas/profile";
import { Button } from "@web/components/ui/Button";
import { Card } from "@web/components/ui/Card";
import { CopyValue } from "@web/components/ui/CopyValue";
import { CurrencySelect } from "@web/components/ui/CurrencySelect";
import { DevnetBadge } from "@web/components/ui/DevnetBadge";
import { TextArea, TextField } from "@web/components/ui/Field";
import { errorMessage, issuesToFieldErrors } from "@web/components/ui/form-errors";
import { PageHeader } from "@web/components/ui/PageHeader";
import { ErrorState, LoadingState } from "@web/components/ui/States";
import { useState } from "react";
import { useProfile, useUpdateProfile } from "./useProfile";

export function ProfilePage() {
  const { logout } = usePrivy();
  const profile = useProfile();

  return (
    <section className="flex flex-col gap-4">
      <PageHeader title="Profile" />

      {profile.isPending && <LoadingState label="Loading your profile…" />}
      {profile.isError && (
        <ErrorState message={errorMessage(profile.error)} onRetry={() => void profile.refetch()} />
      )}
      {profile.data && (
        <>
          <ProfileForm profile={profile.data} />
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-neutral-500 text-xs uppercase tracking-wide">Your Solana wallet</p>
              <DevnetBadge />
            </div>
            {profile.data.walletAddress ? (
              <CopyValue value={profile.data.walletAddress} label="Copy wallet address" />
            ) : (
              <p className="mt-1 text-neutral-500 text-sm">Wallet not created yet.</p>
            )}
            <p className="mt-2 text-neutral-500 text-xs">
              Customers pay you in USDC to this wallet. Only you can approve transfers out of it.
            </p>
            {profile.data.email && (
              <p className="mt-2 text-neutral-500 text-xs [overflow-wrap:anywhere]">
                Signed in as {profile.data.email}
              </p>
            )}
          </Card>
        </>
      )}

      <Button variant="secondary" onClick={() => void logout()}>
        Log out
      </Button>
    </section>
  );
}

function ProfileForm({ profile }: { profile: ProfileDto }) {
  const update = useUpdateProfile();
  const [businessName, setBusinessName] = useState(profile.businessName ?? "");
  const [address, setAddress] = useState(profile.billingDetails.address ?? "");
  const [email, setEmail] = useState(profile.billingDetails.email ?? "");
  const [taxId, setTaxId] = useState(profile.billingDetails.taxId ?? "");
  const [reportingCurrency, setReportingCurrency] = useState(profile.reportingCurrency);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    const input = {
      businessName,
      billingDetails: { address, email, taxId },
      reportingCurrency,
    };
    const parsed = updateProfileInput.safeParse(input);
    if (!parsed.success) {
      setErrors(issuesToFieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    update.mutate(input, { onSuccess: () => setSaved(true) });
  }

  return (
    <Card>
      <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
        <h2 className="font-semibold">Business details</h2>
        <TextField
          label="Business name"
          value={businessName}
          onChange={setBusinessName}
          error={errors.businessName}
          autoComplete="organization"
          required
        />
        <TextArea
          label="Billing address (optional)"
          value={address}
          onChange={setAddress}
          error={errors["billingDetails.address"]}
          autoComplete="street-address"
        />
        <TextField
          label="Billing email (optional)"
          type="email"
          value={email}
          onChange={setEmail}
          error={errors["billingDetails.email"]}
          autoComplete="email"
        />
        <TextField
          label="Tax ID (optional)"
          value={taxId}
          onChange={setTaxId}
          error={errors["billingDetails.taxId"]}
        />
        <CurrencySelect
          label="Reporting currency"
          value={reportingCurrency}
          onChange={setReportingCurrency}
          error={errors.reportingCurrency}
          hint="Your home currency for reports. Payments still settle in USDC."
        />
        <Button type="submit" disabled={update.isPending}>
          {update.isPending ? "Saving…" : "Save"}
        </Button>
        <div aria-live="polite" className="text-sm">
          {saved && !update.isPending && <p className="text-green-800">Saved.</p>}
          {update.isError && <p className="text-red-700">{errorMessage(update.error)}</p>}
        </div>
      </form>
    </Card>
  );
}
