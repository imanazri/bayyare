import type { ManualChannel, PayAsset } from "@shared/domain";
import type { SwapToken } from "@shared/swap-tokens";
import { Button } from "@web/components/ui/Button";
import { Callout } from "@web/components/ui/Callout";
import { Card, CardBody, CardHeader } from "@web/components/ui/Card";
import { errorMessage } from "@web/components/ui/form-errors";
import { CartIcon, CashIcon, PlusIcon, QrCodeIcon, TrashIcon } from "@web/components/ui/icons";
import { Spinner } from "@web/components/ui/Spinner";
import { SALE_CHANNEL } from "@web/components/ui/StatusBadge";
import { money } from "@web/features/commerce/format";
import { TaxRows } from "@web/features/commerce/TaxRows";
import { ProductPhoto } from "@web/features/products/ProductPhoto";
import { cn } from "@web/lib/utils";
import { type ComponentType, type SVGProps, useId } from "react";
import { TextMorph } from "torph/react";
import { type Cart, type CartItem, cartUnits, lineTotalString } from "./cart";
import { PayChoice, type PayChoiceValue } from "./PayChoice";

export type ChargeMethod = "solana_qr" | ManualChannel;

type MethodIcon = ComponentType<SVGProps<SVGSVGElement> & { size?: number }>;

const METHODS: ReadonlyArray<{ value: ChargeMethod; label: string; Icon: MethodIcon }> = [
  { value: "solana_qr", label: SALE_CHANNEL.solana_qr, Icon: QrCodeIcon },
  { value: "cash", label: SALE_CHANNEL.cash, Icon: CashIcon },
];

/** The Charge button's icon for each method. */
const CHARGE_ICON: Record<ChargeMethod, MethodIcon> = {
  solana_qr: QrCodeIcon,
  cash: CashIcon,
  other: CashIcon,
};

const stepClass =
  "grid size-11 shrink-0 place-items-center rounded-control text-ink transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-ink disabled:pointer-events-none disabled:text-neutral-300";

/** − and + sit on one neutral surface (the quantity between them), so they read as one stepper. */
const qtyStepClass =
  "grid size-11 shrink-0 place-items-center rounded-control text-ink transition-colors hover:bg-neutral-200 focus-visible:outline-2 focus-visible:outline-ink disabled:pointer-events-none disabled:text-neutral-400";

const MinusIcon = () => (
  <svg width={18} height={18} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="5" y="11" width="14" height="2" rx="1" />
  </svg>
);

/** Cart lines, a custom item, the total, and how the customer pays. */
export function CartPanel({
  cart,
  currency,
  subtotal,
  tax,
  total,
  onQty,
  onRemove,
  onClear,
  method,
  onMethod,
  asset,
  payToken,
  onAsset,
  payAssets,
  swapTokens,
  assetsLoading,
  walletMissing,
  onCharge,
  charging,
  chargeError,
  pendingQr,
  onShowQr,
  orderNumber,
  photoVersions,
  className,
}: {
  cart: Cart;
  /** The cart's currency, or the one a first custom item would take. Null until known. */
  currency: string | null;
  /** Preview of the store's tax on this cart (the server works it out again). */
  subtotal: string;
  tax: { name: string; rate: string; inclusive: boolean; amount: string } | null;
  /** Tax included. */
  total: string;
  onQty: (key: string, qty: number) => void;
  onRemove: (key: string) => void;
  onClear: () => void;
  method: ChargeMethod;
  onMethod: (m: ChargeMethod) => void;
  asset: PayAsset | null;
  /** The customer pays with this swap token, swapped into USDC (asset is then USDC). */
  payToken: SwapToken | null;
  onAsset: (choice: PayChoiceValue) => void;
  payAssets: readonly PayAsset[];
  swapTokens: readonly SwapToken[];
  assetsLoading: boolean;
  walletMissing: boolean;
  onCharge: () => void;
  charging: boolean;
  chargeError: unknown;
  /** An open QR sale the sheet was closed on. */
  pendingQr: { number: string | null } | null;
  onShowQr: () => void;
  /** The sale's number: the open QR sale's, or the one the next sale will most likely get. */
  orderNumber: string | null;
  /** Photo version by product id, from the catalogue (cart lines don't carry it). */
  photoVersions: ReadonlyMap<string, string | null>;
  className?: string;
}) {
  const empty = cart.lines.length === 0;
  const units = cartUnits(cart);
  const qr = method === "solana_qr";
  const qrBlocked = qr && (assetsLoading || walletMissing || asset === null);

  const shown = currency ? money(total, cart.currency ?? currency) : "—";
  const ChargeIcon = CHARGE_ICON[method];

  return (
    <Card as="section" aria-labelledby="sell-cart-title" className={className}>
      <CardHeader
        titleId="sell-cart-title"
        title={
          <span className="flex items-center gap-2 text-lg">
            <CartIcon size={20} className="shrink-0" />
            {empty ? "Cart" : `Cart · ${units} ${units === 1 ? "item" : "items"}`}
          </span>
        }
        description={
          orderNumber ? <span className="tabular-nums">Order {orderNumber}</span> : undefined
        }
        action={
          !empty && !pendingQr ? (
            <button
              type="button"
              onClick={onClear}
              aria-label="Clear cart"
              className={`${stepClass} -my-2 -mr-2 text-neutral-500 hover:text-danger-700`}
            >
              <TrashIcon size={20} />
            </button>
          ) : undefined
        }
      />

      {/* The lines scroll on their own on tablets; the total and Charge stay pinned below. */}
      {empty ? (
        <div className="flex flex-col items-center justify-center gap-2 px-card py-8 text-center text-neutral-500 text-sm md:flex-1">
          <CartIcon size={28} className="text-neutral-400" />
          Tap a product to add it.
        </div>
      ) : (
        <ul className="mt-3 divide-y-[0.5px] divide-neutral-200 border-neutral-200 border-y-[0.5px] md:min-h-0 md:flex-1 md:overflow-y-auto">
          {cart.lines.map((line) => (
            <CartRow
              key={line.key}
              line={line}
              currency={cart.currency ?? currency ?? ""}
              locked={pendingQr !== null}
              photoVersion={
                line.kind === "product" ? (photoVersions.get(line.productId) ?? null) : null
              }
              onQty={onQty}
              onRemove={onRemove}
            />
          ))}
        </ul>
      )}

      {/* Total and payment: split from the lines by a hairline, not another card. */}
      <CardBody className={cn("mt-auto shrink-0", !empty && "border-neutral-200 border-t-[0.5px]")}>
        <div className="flex flex-col gap-1">
          {!empty && currency && (
            <TaxRows subtotal={subtotal} tax={tax} currency={cart.currency ?? currency} />
          )}
          <div className="flex items-center justify-between gap-3">
            <span className="text-neutral-600 text-sm">Total</span>
            <span className="font-semibold text-3xl tabular-nums">
              <TextMorph>{shown}</TextMorph>
            </span>
          </div>
        </div>

        {pendingQr ? (
          <Callout
            tone="warning"
            title={
              pendingQr.number ? `Sale ${pendingQr.number} awaiting payment` : "Awaiting payment"
            }
            action={
              <Button onClick={onShowQr}>
                <QrCodeIcon size={18} />
                Show QR
              </Button>
            }
          />
        ) : (
          <>
            <MethodChoice value={method} onChange={onMethod} />
            {qr &&
              (assetsLoading ? (
                <p className="flex items-center gap-2 text-neutral-500 text-sm">
                  <Spinner size={16} />
                  Loading assets…
                </p>
              ) : payAssets.length === 0 ? (
                <Callout tone="warning" compact>
                  No assets are set up for Solana payments.
                </Callout>
              ) : (
                <PayChoice
                  payAssets={payAssets}
                  swapTokens={swapTokens}
                  value={asset ? { asset, payToken } : null}
                  onChange={onAsset}
                />
              ))}
            {qr && walletMissing && (
              <Callout tone="info" compact>
                Your wallet is still being created.
              </Callout>
            )}
            {chargeError ? (
              <p role="alert" className="text-danger-700 text-sm">
                {errorMessage(chargeError)}
              </p>
            ) : null}
            <Button
              className="min-h-14 w-full rounded-card text-base"
              onClick={onCharge}
              loading={charging}
              disabled={empty || qrBlocked}
            >
              {!charging && <ChargeIcon size={20} />}
              {qr ? "Show QR" : "Charge"}
              {!empty && currency && <span className="tabular-nums">{shown}</span>}
            </Button>
          </>
        )}
      </CardBody>
    </Card>
  );
}

/**
 * How the customer pays, as segment tabs on one track: Solana QR or Cash. The picked tab is dark
 * grey, not lime: lime is for the one primary action (Show QR / Charge). ("Other" is API-only.)
 */
function MethodChoice({
  value,
  onChange,
}: {
  value: ChargeMethod;
  onChange: (m: ChargeMethod) => void;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-2 text-neutral-600 text-sm">Pay with</legend>
      <div className="grid grid-cols-2 rounded-control bg-neutral-100 p-1 shadow-segment-track">
        {METHODS.map((m) => (
          <label
            key={m.value}
            className={cn(
              "flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 font-medium text-sm transition-colors duration-(--duration-snappy) motion-reduce:transition-none has-focus-visible:outline-2 has-focus-visible:outline-ink",
              m.value === value
                ? "bg-neutral-800 text-white shadow-segment"
                : "text-neutral-700 hover:bg-neutral-200/70 hover:text-ink",
            )}
          >
            <input
              type="radio"
              className="sr-only"
              name={name}
              value={m.value}
              checked={m.value === value}
              onChange={() => onChange(m.value)}
            />
            <m.Icon size={18} className="shrink-0" />
            <span className="truncate">{m.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function CartRow({
  line,
  currency,
  locked,
  photoVersion,
  onQty,
  onRemove,
}: {
  line: CartItem;
  currency: string;
  locked: boolean;
  photoVersion: string | null;
  onQty: (key: string, qty: number) => void;
  onRemove: (key: string) => void;
}) {
  return (
    <li className="flex gap-3 px-card py-2.5">
      <ProductPhoto
        product={{
          id: line.kind === "product" ? line.productId : null,
          // Initials from the product's own name, not the " · XL" choices after it.
          name: line.name.split(" · ")[0] ?? line.name,
          imageVersion: photoVersion,
        }}
        // As tall as the content beside it: the name and price lines (36 px), the gap (4 px) and
        // the 44 px stepper.
        className="size-21 rounded-control"
        initialsClassName="text-base"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {/* What and how much: name and unit price left, line total right. */}
        <div className="flex items-baseline justify-between gap-3">
          <div className="flex min-w-0 flex-col">
            <span className="truncate font-medium text-sm leading-5" title={line.name}>
              {line.name}
            </span>
            <span className="text-neutral-500 text-xs leading-4 tabular-nums">
              {money(line.unitPrice, currency)} each{line.kind === "custom" ? " · custom" : ""}
            </span>
          </div>
          <span className="shrink-0 font-medium text-sm tabular-nums">
            {money(lineTotalString(line, currency), currency)}
          </span>
        </div>
        {/* Quantity controls, then remove. */}
        <div className="flex items-center justify-between">
          <div className="flex items-center rounded-control bg-neutral-100">
            <button
              type="button"
              className={qtyStepClass}
              aria-label={`One less ${line.name}`}
              disabled={locked || line.qty <= 1}
              onClick={() => onQty(line.key, line.qty - 1)}
            >
              <MinusIcon />
            </button>
            <span
              className="min-w-8 text-center font-medium text-sm tabular-nums"
              aria-live="polite"
            >
              <span className="sr-only">Quantity </span>
              {line.qty}
            </span>
            <button
              type="button"
              className={qtyStepClass}
              aria-label={`One more ${line.name}`}
              disabled={locked}
              onClick={() => onQty(line.key, line.qty + 1)}
            >
              <PlusIcon size={18} />
            </button>
          </div>
          <button
            type="button"
            className={`${stepClass} -mr-2 text-neutral-500 hover:text-danger-700`}
            aria-label={`Remove ${line.name}`}
            disabled={locked}
            onClick={() => onRemove(line.key)}
          >
            <TrashIcon size={18} />
          </button>
        </div>
      </div>
    </li>
  );
}
