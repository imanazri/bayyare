import type { ProfileDto } from "@shared/schemas/profile";
import { PAY_TOKENS } from "@shared/tokens";
import { TokenIcon } from "@web/components/ui/AssetIcon";
import { Button } from "@web/components/ui/Button";
import { CopyField } from "@web/components/ui/CopyValue";
import { errorMessage } from "@web/components/ui/form-errors";
import { NETWORK_NAME } from "@web/components/ui/network";
import { Spinner } from "@web/components/ui/Spinner";
import { ErrorState } from "@web/components/ui/States";
import { tokenIcon } from "@web/features/commerce/format";
import { useProducts } from "@web/features/commerce/queries";
import { activeTax } from "@web/features/commerce/TaxRows";
import { useMe } from "@web/features/home/useMe";
import { OtherCoins } from "@web/features/profile/OtherCoins";
import { useUpdateProfile } from "@web/features/profile/useProfile";
import { externalWalletName } from "@web/lib/wallet-label";
import { useState } from "react";
import { BackButton, StepLayout } from "./Onboarding";
import { StorePreview } from "./StorePreview";
import type { OnboardingStep } from "./step";

/**
 * Step 4, the last: the wallet QR payments go to, and what customers can pay with. Privy makes an
 * embedded wallet at sign-in (useMe polls until it appears); wallet-login merchants use the
 * wallet they signed in with. "Start selling" saves the other-coins choice and opens the till.
 */
export function WalletStep({
  profile,
  go,
  finish,
}: {
  profile: ProfileDto;
  go: (step: OnboardingStep) => void;
  finish: () => void;
}) {
  const me = useMe();
  const products = useProducts({ status: "active" });
  const update = useUpdateProfile();
  const [otherCoins, setOtherCoins] = useState(profile.acceptSwapTokens);
  const wallet = me.data?.wallet ?? null;
  const external = externalWalletName(wallet ?? undefined);
  const payAssets = me.data?.payAssets ?? [];
  const swapTokens = me.data?.swapTokens ?? [];

  function start() {
    if (otherCoins === profile.acceptSwapTokens || swapTokens.length === 0) {
      finish();
      return;
    }
    update.mutate({ acceptSwapTokens: otherCoins }, { onSuccess: finish });
  }

  return (
    <StepLayout
      number={4}
      title={wallet || me.isError ? "Your store wallet is ready" : "Creating your wallet…"}
      intro={
        external
          ? `The ${external} wallet you signed in with. Customers pay into it directly.`
          : "Privy made it when you signed in. Customers pay into it directly, and only you can move the funds."
      }
      actions={
        <>
          <BackButton onClick={() => go("product")} disabled={update.isPending} />
          <div aria-live="polite" className="text-sm empty:hidden">
            {update.isError && <p className="text-danger-700">{errorMessage(update.error)}</p>}
          </div>
          <Button
            onClick={start}
            disabled={!wallet}
            loading={update.isPending}
            className="min-h-12 px-6 text-base"
          >
            Start selling
          </Button>
        </>
      }
      previewLabel="Store preview"
      preview={
        <StorePreview
          store={{
            name: profile.businessName ?? "",
            icon: profile.storeIcon,
            country: profile.country,
            currency: profile.baseCurrency,
            tax: activeTax(profile.tax),
          }}
          products={(products.data?.items ?? []).map((p) => ({
            key: p.id,
            id: p.id,
            name: p.name,
            unitPrice: p.unitPrice,
            currency: p.currency,
            imageVersion: p.imageVersion,
          }))}
          pay={{ assets: payAssets, swapTokens: otherCoins ? swapTokens : [] }}
        />
      }
    >
      {me.isError ? (
        <ErrorState bare message={errorMessage(me.error)} onRetry={() => void me.refetch()} />
      ) : wallet ? (
        <div className="flex flex-col gap-2">
          <CopyField
            filled
            label="Address"
            value={wallet.address}
            copyLabel="Copy wallet address"
            iconSize={18}
            action={
              <span className="flex items-center gap-1.5 text-neutral-600 text-sm">
                <TokenIcon symbol="sol" size={16} />
                {NETWORK_NAME}
              </span>
            }
          />
          {!external && (
            <p className="text-neutral-500 text-xs">Export your key any time from Profile.</p>
          )}
        </div>
      ) : (
        <p role="status" className="flex items-center gap-2 text-neutral-600 text-sm">
          <Spinner size={16} />
          This takes a few seconds.
        </p>
      )}

      {payAssets.length > 0 && (
        <div className="flex flex-col gap-1">
          <h2 className="text-label text-neutral-700">Customers can pay in</h2>
          <ul className="flex flex-col divide-y-[0.5px] divide-neutral-200">
            {payAssets.map((asset) => (
              <li key={asset} className="flex min-h-14 items-center gap-3">
                <TokenIcon symbol={tokenIcon(asset)} size={32} />
                <span className="flex min-w-0 flex-col">
                  <span className="font-semibold text-sm">{PAY_TOKENS[asset].symbol}</span>
                  <span className="text-neutral-500 text-xs">{PAY_TOKENS[asset].name}</span>
                </span>
              </li>
            ))}
            {swapTokens.length > 0 && (
              <li>
                <OtherCoins tokens={swapTokens} checked={otherCoins} onChange={setOtherCoins} />
              </li>
            )}
          </ul>
        </div>
      )}
    </StepLayout>
  );
}
