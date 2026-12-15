import { useLinkAccount, usePrivy } from "@privy-io/react-auth";
import { useExportWallet } from "@privy-io/react-auth/solana";
import type { ProfileDto } from "@shared/schemas/profile";
import { updateProfileInput } from "@shared/schemas/profile";
import { RoutedSheet } from "@web/components/layout/RoutedSheet";
import { CurrencyIcon, Flag } from "@web/components/ui/AssetIcon";
import { Button } from "@web/components/ui/Button";
import { CopyField } from "@web/components/ui/CopyValue";
import { CountrySelect } from "@web/components/ui/CountrySelect";
import { CurrencySelect } from "@web/components/ui/CurrencySelect";
import { TextField } from "@web/components/ui/Field";
import { errorMessage, issuesToFieldErrors } from "@web/components/ui/form-errors";
import { currencyName } from "@web/components/ui/format";
import { CheckCircleIcon, EditIcon, ExitIcon, ExternalIcon } from "@web/components/ui/icons";
import { ErrorState, LoadingState } from "@web/components/ui/States";
import { UserAvatar } from "@web/components/ui/UserAvatar";
import { useMe } from "@web/features/home/useMe";
import {
  EXPLORER_NAME,
  EXPLORERS,
  type Explorer,
  explorerUrl,
  setExplorer,
  useExplorer,
} from "@web/lib/explorer";
import { externalWalletName } from "@web/lib/wallet-label";
import { type ReactNode, useState } from "react";
import { OtherCoins } from "./OtherCoins";
import { StoreIconPicker, StoreIconTile } from "./StoreIcon";
import { TaxFields, type TaxForm, taxFormFrom, toTaxInput, withPreset } from "./TaxFields";
import { useProfile, useUpdateProfile } from "./useProfile";

const ICON = 18;

/**
 * Profile & settings, opened from the account menu over the current page. One column of sections
 * split by hairlines: the business, its sales tax, the receiving wallet, the block explorer, a
 * passkey, sign out.
 */
export function ProfileModal() {
  const profile = useProfile();
  return (
    <RoutedSheet title="Profile & settings">
      {profile.isPending && <LoadingState bare label="Loading your profile…" />}
      {profile.isError && (
        <ErrorState
          bare
          message={errorMessage(profile.error)}
          onRetry={() => void profile.refetch()}
        />
      )}
      {profile.data && (
        <div className="flex flex-col divide-y-[0.5px] divide-neutral-200">
          <You profile={profile.data} />
          <Tax profile={profile.data} />
          <Wallet address={profile.data.walletAddress} />
          <OtherCoinsSection profile={profile.data} />
          <ExplorerChoice />
          <Passkey />
          <SignOut />
        </div>
      )}
    </RoutedSheet>
  );
}

function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 py-5 first:pt-0 last:pb-0">
      {title && <h2 className="font-semibold text-sm">{title}</h2>}
      {children}
    </section>
  );
}

/** The business name shown on QR payment requests, and the currency prices and reports use. */
function You({ profile }: { profile: ProfileDto }) {
  const me = useMe();
  const [editing, setEditing] = useState(false);
  if (editing) return <ProfileForm profile={profile} onDone={() => setEditing(false)} />;
  return (
    <Section>
      <div className="flex items-center gap-3">
        {profile.storeIcon ? (
          <StoreIconTile
            icon={profile.storeIcon}
            name={profile.businessName ?? ""}
            className="size-12"
            emojiClassName="text-2xl"
          />
        ) : (
          <UserAvatar seed={me.data?.privyUserId ?? null} className="size-12" />
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="font-semibold [overflow-wrap:anywhere]">
            {profile.businessName || <span className="text-neutral-500">No name yet</span>}
          </p>
          {profile.email && (
            <p className="text-neutral-500 text-sm [overflow-wrap:anywhere]">{profile.email}</p>
          )}
        </div>
        <Button variant="secondary" onClick={() => setEditing(true)} className="shrink-0">
          <EditIcon size={ICON} />
          Edit
        </Button>
      </div>
      <p className="flex items-center gap-2 text-sm">
        <CurrencyIcon code={profile.baseCurrency} size={ICON} />
        <span className="text-neutral-500">Prices in</span>
        <span className="min-w-0">
          {profile.baseCurrency.toUpperCase()} · {currencyName(profile.baseCurrency)}
        </span>
      </p>
    </Section>
  );
}

function ProfileForm({ profile, onDone }: { profile: ProfileDto; onDone: () => void }) {
  const update = useUpdateProfile();
  const [businessName, setBusinessName] = useState(profile.businessName ?? "");
  const [storeIcon, setStoreIcon] = useState(profile.storeIcon);
  const [baseCurrency, setBaseCurrency] = useState(profile.baseCurrency);
  const [errors, setErrors] = useState<Record<string, string>>({});

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const input = { businessName, storeIcon, baseCurrency };
    const parsed = updateProfileInput.safeParse(input);
    if (!parsed.success) {
      setErrors(issuesToFieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    update.mutate(parsed.data, { onSuccess: onDone });
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4 pb-5">
      {/* The square icon beside the name, as in onboarding. */}
      <div className="grid grid-cols-[5rem_minmax(0,1fr)] items-start gap-4">
        <StoreIconPicker value={storeIcon} onChange={setStoreIcon} />
        <TextField
          label="Business name"
          hint="Customers see it when they scan to pay."
          value={businessName}
          onChange={setBusinessName}
          error={errors.businessName}
          autoComplete="organization"
          required
        />
      </div>
      <CurrencySelect
        label="Base currency"
        hint="New products and the Overview use it."
        value={baseCurrency}
        onChange={setBaseCurrency}
        error={errors.baseCurrency}
      />
      <div className="flex flex-wrap items-center justify-end gap-2">
        <div aria-live="polite" className="mr-auto text-sm empty:hidden">
          {update.isError && <p className="text-danger-700">{errorMessage(update.error)}</p>}
        </div>
        <Button variant="secondary" onClick={onDone} disabled={update.isPending}>
          Cancel
        </Button>
        <Button type="submit" loading={update.isPending}>
          Save
        </Button>
      </div>
    </form>
  );
}

/** The store's country and its one sales tax rate, applied to every sale at checkout. */
function Tax({ profile }: { profile: ProfileDto }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <TaxEditor profile={profile} onDone={() => setEditing(false)} />;
  const t = profile.tax;
  const regionName = (code: string) =>
    new Intl.DisplayNames(undefined, { type: "region" }).of(code) ?? code;
  return (
    <Section title="Tax">
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          {t.enabled && t.name && t.rate ? (
            <>
              <p className="font-medium">
                {t.name} {t.rate}%{" "}
                <span className="font-normal text-neutral-500">
                  · {t.inclusive ? "included in prices" : "added at checkout"}
                </span>
              </p>
              {t.registrationNo && (
                <p className="text-neutral-500 [overflow-wrap:anywhere]">
                  Reg. no. <span className="font-mono">{t.registrationNo}</span>
                </p>
              )}
            </>
          ) : (
            <p className="text-neutral-500">Not charged</p>
          )}
          {profile.country && (
            <p className="flex items-center gap-2 text-neutral-500">
              <Flag code={profile.country} size={ICON} />
              {regionName(profile.country)}
            </p>
          )}
        </div>
        <Button variant="secondary" onClick={() => setEditing(true)} className="shrink-0">
          <EditIcon size={ICON} />
          Edit
        </Button>
      </div>
    </Section>
  );
}

function TaxEditor({ profile, onDone }: { profile: ProfileDto; onDone: () => void }) {
  const update = useUpdateProfile();
  const [country, setCountry] = useState(profile.country ?? "");
  const [tax, setTax] = useState<TaxForm>(() => taxFormFrom(profile.tax));
  const [errors, setErrors] = useState<Record<string, string>>({});

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const input = { country: country || null, tax: toTaxInput(tax) };
    const parsed = updateProfileInput.safeParse(input);
    if (!parsed.success) {
      setErrors(issuesToFieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    update.mutate(input, { onSuccess: onDone });
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4 py-5">
      <h2 className="font-semibold text-sm">Tax</h2>
      <CountrySelect
        label="Country"
        value={country}
        onChange={(code) => {
          setCountry(code);
          setTax((t) => withPreset(t, code));
        }}
        error={errors.country}
      />
      <TaxFields value={tax} onChange={setTax} errors={errors} country={country} />
      <p className="text-neutral-500 text-xs">New sales use it. Past sales keep theirs.</p>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <div aria-live="polite" className="mr-auto text-sm empty:hidden">
          {update.isError && <p className="text-danger-700">{errorMessage(update.error)}</p>}
        </div>
        <Button variant="secondary" onClick={onDone} disabled={update.isPending}>
          Cancel
        </Button>
        <Button type="submit" loading={update.isPending}>
          Save
        </Button>
      </div>
    </form>
  );
}

function Wallet({ address }: { address: string | null }) {
  const { exportWallet } = useExportWallet();
  // Wallet-login users keep their keys in Phantom/Solflare: nothing to export here.
  const external = externalWalletName(useMe().data?.wallet);
  const explorer = useExplorer();
  const [error, setError] = useState<string | null>(null);

  async function run() {
    if (!address) return;
    setError(null);
    try {
      // Privy shows the key in its own secure window; this app never sees it.
      await exportWallet({ address });
    } catch (err) {
      setError(errorMessage(err, "Couldn't open the export window. Try again."));
    }
  }

  return (
    <Section title="Receiving wallet">
      <p className="text-neutral-500 text-sm">
        {external ? `The ${external} wallet you signed in with. ` : ""}Solana QR payments go
        straight here.
      </p>
      {address ? (
        <CopyField
          label="Address"
          value={address}
          copyLabel="Copy wallet address"
          iconSize={ICON}
          action={
            <a
              href={explorerUrl(explorer, "address", address)}
              target="_blank"
              rel="noreferrer"
              className="relative inline-flex shrink-0 items-center gap-1 font-medium text-sm underline underline-offset-2 before:absolute before:-inset-y-3 before:inset-x-0 before:content-[''] focus-visible:outline-2 focus-visible:outline-ink"
            >
              Explorer
              <ExternalIcon size={ICON} className="shrink-0" />
              <span className="sr-only"> ({EXPLORER_NAME[explorer]}, opens in a new tab)</span>
            </a>
          }
        />
      ) : (
        <p className="text-neutral-500 text-sm">Wallet not created yet.</p>
      )}
      {address && !external && (
        <div className="flex flex-col items-start gap-2">
          <p className="text-neutral-500 text-sm">
            Anyone with your private key controls your funds. Never share it.
          </p>
          <Button variant="secondary" onClick={() => void run()}>
            Export private key
          </Button>
          {error && (
            <p className="text-danger-700 text-sm" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </Section>
  );
}

/** Whether customers may pay with other Solana coins (settled to the merchant in USDC). */
function OtherCoinsSection({ profile }: { profile: ProfileDto }) {
  const tokens = useMe().data?.swapTokens ?? [];
  const update = useUpdateProfile();
  if (tokens.length === 0) return null;
  return (
    <Section>
      <OtherCoins
        tokens={tokens}
        checked={
          update.isPending ? Boolean(update.variables?.acceptSwapTokens) : profile.acceptSwapTokens
        }
        onChange={(on) => update.mutate({ acceptSwapTokens: on })}
        disabled={update.isPending}
      />
      {update.isError && (
        <p role="alert" className="text-danger-700 text-sm">
          {errorMessage(update.error)}
        </p>
      )}
    </Section>
  );
}

const EXPLORER_LOGO: Record<Explorer, string> = {
  solana: "/tokens/solana.svg",
  solscan: "/brand/solscan.png",
};

function ExplorerChoice() {
  const explorer = useExplorer();
  return (
    <Section title="Block explorer">
      <fieldset className="-mx-1 flex flex-col">
        <legend className="sr-only">Block explorer</legend>
        {EXPLORERS.map((o) => (
          <label
            key={o.value}
            className="flex min-h-tap cursor-pointer items-center gap-3 rounded-control px-1 hover:bg-neutral-50 has-focus-visible:outline-2 has-focus-visible:outline-ink"
          >
            <img
              src={EXPLORER_LOGO[o.value]}
              alt=""
              width={ICON}
              height={ICON}
              className="size-[18px] shrink-0 rounded-[4px]"
            />
            <span className="min-w-0 flex-1 font-medium text-sm">{o.label}</span>
            <input
              type="radio"
              name="block-explorer"
              value={o.value}
              checked={explorer === o.value}
              onChange={() => setExplorer(o.value)}
              className="grid size-5 shrink-0 cursor-pointer appearance-none rounded-full border border-neutral-400 bg-white transition-colors checked:border-brand-600 checked:bg-ink checked:shadow-[inset_0_0_0_4px_var(--color-brand-500)] focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2"
            />
          </label>
        ))}
      </fieldset>
    </Section>
  );
}

/**
 * A passkey (Face ID, Touch ID, the device lock) to sign in without an emailed code. Privy keeps
 * it, bound to this site's domain, so one saved on the live site doesn't work on localhost.
 * Needs "Passkey" on in the Privy dashboard's login methods.
 */
function Passkey() {
  const { user } = usePrivy();
  const [error, setError] = useState<string | null>(null);
  const { linkPasskey } = useLinkAccount({
    onSuccess: () => setError(null),
    onError: (code) => {
      // Closing the device prompt isn't an error worth showing.
      if (String(code) !== "exited_link_flow") setError("Couldn't add a passkey. Try again.");
    },
  });
  const saved = user?.linkedAccounts.some((a) => a.type === "passkey") ?? false;
  return (
    <Section title="Sign-in">
      {saved ? (
        <p className="flex items-center gap-2 text-sm">
          <CheckCircleIcon size={ICON} className="shrink-0 text-success-600" />
          Passkey saved. Sign in with it instead of an email code.
        </p>
      ) : (
        <>
          <p className="text-neutral-600 text-sm">
            Sign in with Face ID or Touch ID instead of an email code.
          </p>
          <Button variant="secondary" className="self-start" onClick={() => linkPasskey()}>
            Add a passkey
          </Button>
        </>
      )}
      {error && (
        <p role="alert" className="text-danger-600 text-sm">
          {error}
        </p>
      )}
    </Section>
  );
}

function SignOut() {
  const { logout } = usePrivy();
  return (
    <Section>
      <button
        type="button"
        onClick={() => void logout()}
        className="-mx-1 flex min-h-tap items-center gap-3 rounded-control px-1 text-left font-medium text-sm hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-ink"
      >
        <ExitIcon size={ICON} className="shrink-0 text-neutral-500" />
        Sign out
      </button>
    </Section>
  );
}
