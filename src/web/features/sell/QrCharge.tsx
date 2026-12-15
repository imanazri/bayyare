import type { PayAsset } from "@shared/domain";
import type { SaleDto } from "@shared/schemas/sale";
import type { SwapToken } from "@shared/swap-tokens";
import { SWAP_TOKENS } from "@shared/swap-tokens";
import { PAY_TOKENS } from "@shared/tokens";
import { TokenIcon, tokenIconSrc } from "@web/components/ui/AssetIcon";
import { Button, ButtonLink } from "@web/components/ui/Button";
import { Callout } from "@web/components/ui/Callout";
import { CoinGeckoCredit } from "@web/components/ui/CoinGeckoCredit";
import { useConfirm } from "@web/components/ui/ConfirmDialog";
import { FullScreen } from "@web/components/ui/FullScreen";
import { errorMessage } from "@web/components/ui/form-errors";
import { formatRate } from "@web/components/ui/format";
import {
  AlertIcon,
  CheckIcon,
  ChevronLeftIcon,
  CloseIcon,
  ExternalIcon,
} from "@web/components/ui/icons";
import { Spinner } from "@web/components/ui/Spinner";
import { ErrorState } from "@web/components/ui/States";
import { SaleStatusBadge } from "@web/components/ui/StatusBadge";
import {
  assetLabel,
  countdown,
  money,
  swapTokenIcon,
  swapTokenLabel,
  tokenIcon,
} from "@web/features/commerce/format";
import { useSale, useSaleSync, useSwitchAsset, useVoidSale } from "@web/features/commerce/queries";
import { TaxRows } from "@web/features/commerce/TaxRows";
import { useProfile } from "@web/features/profile/useProfile";
import { EXPLORER_LOGO, explorerUrl, useExplorer } from "@web/lib/explorer";
import { cn } from "@web/lib/utils";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { PayChoice, type PayChoiceValue } from "./PayChoice";
import { QrCode } from "./QrCode";

/** Re-render every second while `active` (for the countdown). */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [active]);
  return now;
}

/**
 * The QR square: on tablets as big as the stage allows (the stage is a size container; 20rem is
 * the stage's other rows), capped at 32rem; on phones the screen's width.
 */
const QR_BOX =
  "aspect-square w-[min(100%,22rem)] md:w-[min(32rem,100cqw-5rem,100cqh-20rem)] md:min-w-56";

/**
 * Opacity only (shapes stay still): the screen fades in, then the stage's content, then the
 * panel's, so the eye lands on the QR first. Reduced motion keeps the screen's fade alone.
 */
const ENTER =
  "animate-in fade-in-0 fill-mode-both duration-240 ease-snappy motion-reduce:animate-none";
/** Something arriving in place (the QR over its placeholder, the amount): a short fade. */
const ARRIVE =
  "animate-in fade-in-0 duration-(--duration-snappy) ease-snappy motion-reduce:animate-none";

/** What the screen shows while the checkout is still making the sale: the cart, as it stands. */
export type QrPreview = {
  items: ReadonlyArray<{ name: string; qty: number; lineTotal: string }>;
  subtotal: string;
  tax: { name: string; rate: string; inclusive: boolean; amount: string } | null;
  total: string;
  currency: string;
  choice: PayChoiceValue;
};

/**
 * The open Solana QR sale, full screen as a counter split (docs/decisions.md, 2026-12-15): a dark
 * stage the customer scans (amount, QR, status) beside a panel for the merchant (the order, the
 * rate, the token, cancel).
 *
 * It opens the moment Show QR is tapped, with `preview` (the cart) and a QR placeholder while the
 * checkout runs; the sale then fills in where the placeholders were, so nothing moves. It stays
 * mounted while hidden and keeps polling, so a payment that lands while the merchant looks at the
 * cart still completes the sale. While it fades out it keeps showing what it last showed.
 */
export function QrCharge({
  saleId,
  preview,
  open,
  payAssets,
  swapTokens,
  onHide,
  onPaid,
  onNewSale,
  onVoided,
  onDone,
}: {
  /** Null while the checkout is making the sale (then `preview` is set), or when there's none. */
  saleId: string | null;
  preview: QrPreview | null;
  open: boolean;
  payAssets: readonly PayAsset[];
  /** Swap tokens the customer may pay with instead (into USDC). */
  swapTokens: readonly SwapToken[];
  /** Back to the cart; the sale stays open. */
  onHide: () => void;
  /** Paid while hidden: the page shows the sale's receipt in the cart. */
  onPaid: (sale: SaleDto) => void;
  /** New sale on the Paid screen: close it and start an empty till. */
  onNewSale: (sale: SaleDto) => void;
  /** Cancelled (or the sale can't be loaded): back to the cart, cart kept. */
  onVoided: () => void;
  /** Leave a sale that needs review and start a new one. */
  onDone: () => void;
}) {
  const saleQ = useSale(saleId ?? undefined);
  const sale = saleId ? saleQ.data : undefined;
  const live = sale?.status === "awaiting_payment" || sale?.status === "expired";
  const sync = useSaleSync(saleId ?? undefined, live);
  const switchAsset = useSwitchAsset(saleId ?? "");
  const voidSale = useVoidSale(saleId ?? "");
  const profile = useProfile();
  const { confirm, dialog } = useConfirm();
  const now = useNow(open && live);

  // Paid on screen: the lime Paid screen stays (the customer sees it too) until New sale. Paid
  // while hidden: hand back to the page at once. Voided (here, elsewhere, or before a reload):
  // hand back at once. Once per sale.
  const handedBack = useRef<string | null>(null);
  const handBack = (s: SaleDto, next: (s: SaleDto) => void = onPaid) => {
    if (handedBack.current === s.id) return;
    handedBack.current = s.id;
    next(s);
  };
  const status = sale?.status;
  // biome-ignore lint/correctness/useExhaustiveDependencies: fire on status changes only
  useEffect(() => {
    if (!sale) return;
    if (sale.status === "void") {
      onVoided();
      return;
    }
    if (sale.status === "paid" && !open) handBack(sale);
  }, [status]);

  const request = sale?.request ?? null;
  const left = request ? countdown(request.expiresAt, now) : null;
  const expired =
    !!sale &&
    live &&
    (request === null ||
      request.status === "expired" ||
      sale.status === "expired" ||
      left === null);
  const confirming = sync.data?.onChain === "confirming" && !expired;
  const review = sale?.status === "review";
  const paid = sale?.status === "paid";
  const making = !sale && preview !== null;
  const requested: PayChoiceValue | null = request
    ? { asset: request.asset, payToken: request.payWith?.token ?? null }
    : null;
  const shown: PayChoiceValue | null =
    switchAsset.isPending && switchAsset.variables
      ? { asset: switchAsset.variables.asset, payToken: switchAsset.variables.payToken ?? null }
      : (requested ?? preview?.choice ?? null);
  const swap = request?.payWith ?? null;
  const switching = switchAsset.isPending;
  // The live request's link, exactly when its QR is on screen (same cases as `qr` below).
  const payLink =
    sale && !switching && !paid && !review && request && !expired ? request.solanaPayUrl : null;

  async function cancelSale() {
    const ok = await confirm({
      title: "Cancel this sale?",
      body: confirming
        ? "A payment is confirming. Cancelling now may leave it to refund by hand."
        : "The QR stops working. The cart stays.",
      confirmLabel: "Cancel sale",
      cancelLabel: "Keep",
      tone: "danger",
    });
    if (!ok) return;
    voidSale.mutate(undefined, { onSuccess: () => onVoided() });
  }

  const newQr = (choice: PayChoiceValue) => {
    voidSale.reset();
    switchAsset.mutate(choice);
  };

  const actionError = switchAsset.error ?? voidSale.error;
  const shopName = profile.data?.businessName ?? null;
  const order = sale ?? preview;

  // ── The customer's side: what to pay, the QR, and whether it has arrived. ──────────────────────
  let qr: ReactNode;
  if (!sale || switching) {
    qr = (
      <QrPlaceholder
        label={
          shown
            ? `Generating ${(shown.payToken ?? shown.asset).toUpperCase()} QR…`
            : "Generating QR…"
        }
      />
    );
  } else if (review) {
    qr = (
      <div className="flex size-full flex-col items-center justify-center gap-2 rounded-lg bg-neutral-100 p-4 text-center">
        <AlertIcon size={28} className="text-warning-600" />
        <p className="font-medium text-sm">Payment needs review</p>
      </div>
    );
  } else if (request && !expired) {
    qr = (
      // Keyed by the link, so a new QR fades in over its placeholder rather than popping in.
      <div key={request.solanaPayUrl} className={cn(ARRIVE, "size-full")}>
        <QrCode
          value={request.solanaPayUrl}
          label={
            swap
              ? `Solana Pay QR code to pay about ${swapTokenLabel(swap.estimate, swap.token)}, ${assetLabel(request.amount, request.asset)} to the shop`
              : `Solana Pay QR code for ${assetLabel(request.amount, request.asset)}`
          }
          image={tokenIconSrc(swap ? swapTokenIcon(swap.token) : tokenIcon(request.asset))}
        />
      </div>
    );
  } else {
    qr = (
      <div className="flex size-full flex-col items-center justify-center gap-3 rounded-lg bg-neutral-100 p-4 text-center">
        <p className="font-medium text-sm">QR expired</p>
        <Button
          onClick={() => newQr(requested ?? { asset: payAssets[0] ?? "USDC", payToken: null })}
          disabled={!request && payAssets.length === 0}
        >
          New QR
        </Button>
      </div>
    );
  }

  const amount =
    !sale || switching || !request ? (
      <AmountPlaceholder
        total={order ? money(order.total, order.currency) : null}
        swap={Boolean(shown?.payToken)}
      />
    ) : (
      // The sale total in the shop's currency first, then what the customer's wallet pays,
      // smaller and muted. Keyed apart from the QR and the wallet link (they share the URL), so
      // a new QR replaces this line instead of leaving the old one behind.
      <div
        key={`amount:${request.solanaPayUrl}`}
        className={cn(ARRIVE, "flex flex-col items-center gap-1.5 text-center")}
      >
        <p className="font-semibold text-3xl tabular-nums [overflow-wrap:anywhere] md:text-4xl">
          {money(sale.total, sale.currency)}
        </p>
        {swap ? (
          // The token amount is an estimate (fresh prices when the wallet scans); the shop always
          // gets the exact USDC amount.
          <>
            <p className="flex flex-wrap items-center justify-center gap-x-2 text-lg text-neutral-300 tabular-nums [overflow-wrap:anywhere]">
              <TokenIcon symbol={swapTokenIcon(swap.token)} size={20} />≈{" "}
              {swapTokenLabel(swap.estimate, swap.token)}
            </p>
            <p className="text-neutral-400 text-sm tabular-nums">
              Shop receives {assetLabel(request.amount, request.asset)}
            </p>
          </>
        ) : (
          <p className="flex flex-wrap items-center justify-center gap-x-2 text-lg text-neutral-300 tabular-nums [overflow-wrap:anywhere]">
            <TokenIcon symbol={tokenIcon(request.asset)} size={20} />
            {assetLabel(request.amount, request.asset)}
          </p>
        )}
      </div>
    );

  let statusLine: ReactNode = null;
  if (sale && !review) {
    statusLine = (
      <>
        <p role="status" className="flex items-center justify-center gap-2 text-neutral-300">
          {expired ? (
            <span aria-hidden="true" className="size-2 rounded-pill bg-neutral-500" />
          ) : (
            <Spinner size={16} className={confirming ? "text-success-400" : "text-neutral-400"} />
          )}
          <span className={confirming ? "text-success-400" : undefined}>
            {confirming
              ? "Payment seen, confirming…"
              : expired
                ? "Not paid. Show a new QR to try again."
                : "Waiting for payment"}
          </span>
        </p>
        {!expired && (
          <p className="text-neutral-400 text-xs">
            {swap
              ? "Scan with Phantom or Solflare on Devnet."
              : "Scan with a Solana wallet on Devnet."}
          </p>
        )}
      </>
    );
  }

  const stage = (
    <div className="relative flex min-w-0 flex-col gap-4 bg-neutral-950 p-6 text-white md:[container-type:size]">
      <div className="flex min-h-tap items-center justify-between gap-3">
        <span className="min-w-0 truncate text-neutral-400">{shopName}</span>
        {/* Phones: the panel is below the fold, so the way back sits up here too. */}
        <button
          type="button"
          onClick={onHide}
          aria-label="Back to cart"
          className="grid size-tap shrink-0 place-items-center rounded-control text-neutral-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-white md:hidden"
        >
          <CloseIcon />
        </button>
      </div>

      <div className={cn(ENTER, "flex flex-1 flex-col items-center justify-center gap-4 delay-60")}>
        {amount}
        {/* The code stays dark on white (wallets read it best); the tile is its quiet zone. */}
        <div className="rounded-[1.75rem] bg-white p-4 text-ink">
          <div className={QR_BOX}>{qr}</div>
        </div>
        {/* Solana Pay: on mobile, offer the same request as a direct link beside the QR. Touch
            screens only; a desktop has no wallet app to hand the solana: link to. */}
        {payLink && (
          <a
            key={payLink}
            href={payLink}
            className={cn(
              ARRIVE,
              "hidden min-h-tap items-center rounded-control px-4 font-medium text-sm text-white ring-1 ring-white/25 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white pointer-coarse:inline-flex",
            )}
          >
            Open in wallet
          </a>
        )}
      </div>

      <div className={cn(ENTER, "flex min-h-11 flex-col items-center gap-1 text-center delay-60")}>
        {statusLine}
      </div>
    </div>
  );

  // ── The merchant's side: the order, the rate, the token, and the way out. ─────────────────────
  // Cart and Cancel sale (or Done). Tablets show them at the panel's foot; phones pin them to the
  // bottom of the screen, outside the animated panel (its transform would anchor a fixed bar).
  const actions: ReactNode = (
    <>
      <Button variant="secondary" onClick={onHide}>
        <ChevronLeftIcon />
        Cart
      </Button>
      {review ? (
        <Button onClick={onDone}>New sale</Button>
      ) : (
        <Button
          variant="danger"
          onClick={() => void cancelSale()}
          loading={voidSale.isPending}
          disabled={!live}
        >
          Cancel sale
        </Button>
      )}
    </>
  );

  let panel: ReactNode;
  if (!order) {
    panel = (
      <div aria-hidden="true" className="flex flex-col gap-4 p-6">
        <span className="h-7 w-32 rounded-control bg-neutral-100 motion-safe:animate-pulse" />
        <span className="h-4 w-full rounded-full bg-neutral-100 motion-safe:animate-pulse" />
        <span className="h-4 w-2/3 rounded-full bg-neutral-100 motion-safe:animate-pulse" />
      </div>
    );
  } else {
    const fromCoinGecko = sale && request && !switching && !review;
    panel = (
      <div
        className={cn(
          ENTER,
          "flex flex-col gap-5 p-6 pb-28 delay-120 md:pb-6 md:portrait:grid md:portrait:grid-cols-2 md:portrait:gap-x-8 md:landscape:min-h-0 md:landscape:overflow-y-auto",
        )}
      >
        <div className="flex flex-col gap-4">
          <div className="flex min-h-7 items-center justify-between gap-2">
            {sale ? (
              <>
                <h2 className="font-semibold text-xl tabular-nums">Sale {sale.number}</h2>
                <SaleStatusBadge status={sale.status} />
              </>
            ) : (
              <h2 className="font-semibold text-neutral-500 text-xl">New sale</h2>
            )}
          </div>

          {/* A long order scrolls in place on a portrait tablet, so the QR keeps its room. */}
          <ul className="flex flex-col gap-2 md:portrait:max-h-40 md:portrait:overflow-y-auto">
            {order.items.map((item, i) => (
              // Lines have no id of their own; their order is fixed.
              // biome-ignore lint/suspicious/noArrayIndexKey: see above
              <li key={i} className="flex items-baseline justify-between gap-4">
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {item.name} <span className="text-neutral-500 tabular-nums">× {item.qty}</span>
                </span>
                <span className="shrink-0 tabular-nums">
                  {money(item.lineTotal, order.currency)}
                </span>
              </li>
            ))}
          </ul>

          <div className="flex flex-col gap-2 border-neutral-200 border-t-[0.5px] pt-3">
            <TaxRows subtotal={order.subtotal} tax={order.tax} currency={order.currency} />
            <p className="flex items-baseline justify-between gap-4 font-semibold">
              <span>Total</span>
              <span className="tabular-nums">{money(order.total, order.currency)}</span>
            </p>
          </div>

          {fromCoinGecko && (
            <div
              className={cn(
                ARRIVE,
                "flex flex-col gap-2 border-neutral-200 border-t-[0.5px] pt-3 text-sm",
              )}
            >
              <dl className="flex items-baseline justify-between gap-4">
                <dt className="text-neutral-500">Rate</dt>
                <dd className="flex flex-col items-end text-right tabular-nums">
                  <span>
                    1 {PAY_TOKENS[request.asset].symbol} ={" "}
                    {request.atPar
                      ? `${formatRate("1", sale.currency)} (at par)`
                      : formatRate(request.price, sale.currency)}
                  </span>
                  {swap && (
                    <span>
                      1 {SWAP_TOKENS[swap.token].symbol} ≈ {formatRate(swap.priceUsd, "USD")}
                    </span>
                  )}
                </dd>
              </dl>
              <CoinGeckoCredit className="self-end" />
            </div>
          )}
          {/* While the QR is being made (or remade), hold the rate's place so Pay with doesn't
              jump when it arrives: same lines, same heights. */}
          {!fromCoinGecko && !review && (
            <div
              aria-hidden="true"
              className="flex flex-col gap-2 border-neutral-200 border-t-[0.5px] pt-3 text-sm"
            >
              <div className="flex items-center justify-between gap-4">
                <span className="text-neutral-500">Rate</span>
                <span className="flex flex-col items-end">
                  <span className="flex h-5 items-center">
                    <span className="h-3.5 w-36 rounded-full bg-neutral-100 motion-safe:animate-pulse" />
                  </span>
                  {shown?.payToken && (
                    <span className="flex h-5 items-center">
                      <span className="h-3.5 w-28 rounded-full bg-neutral-100 motion-safe:animate-pulse" />
                    </span>
                  )}
                </span>
              </div>
              <span className="flex h-4 items-center self-end">
                <span className="h-3 w-36 rounded-full bg-neutral-100 motion-safe:animate-pulse" />
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4 md:landscape:flex-1">
          {review && sale ? (
            <Callout
              tone="warning"
              role="alert"
              title="Needs review"
              action={
                <ButtonLink to={`/sales/${sale.id}`} variant="secondary">
                  Open sale
                </ButtonLink>
              }
            >
              {sale.reviewReason ?? "A payment arrived that doesn't match this QR."} Check it before
              handing over the goods.
            </Callout>
          ) : (
            <>
              {(payAssets.length > 1 || swapTokens.length > 0) && (
                <div className="flex flex-col gap-2">
                  <p aria-hidden="true" className="text-neutral-500 text-sm">
                    Pay with
                  </p>
                  <PayChoice
                    payAssets={payAssets}
                    swapTokens={swapTokens}
                    value={shown}
                    onChange={newQr}
                    disabled={making || switching || voidSale.isPending || confirming}
                  />
                </div>
              )}
              <dl className="flex min-h-tap items-center justify-between gap-3 border-neutral-200 border-y-[0.5px] text-sm">
                <dt className="text-neutral-500">Expires in</dt>
                <dd className="font-medium tabular-nums">
                  {making ? "—" : expired ? "Expired" : (left ?? "—")}
                </dd>
              </dl>
            </>
          )}

          {actionError ? (
            <p role="alert" className="text-danger-700 text-sm">
              {errorMessage(actionError)}
            </p>
          ) : null}

          <div className="hidden grid-cols-2 gap-3 md:grid md:landscape:mt-auto">{actions}</div>
        </div>
      </div>
    );
  }

  const failed = saleId !== null && (saleQ.isError || (!saleQ.isPending && !sale));
  const newSale = (s: SaleDto) => handBack(s, onNewSale);
  const content = failed ? (
    <div className="grid size-full place-items-center overflow-y-auto p-6">
      <div className="flex w-full max-w-sm flex-col gap-3">
        <ErrorState bare message={errorMessage(saleQ.error)} onRetry={() => void saleQ.refetch()} />
        <Button variant="secondary" onClick={onVoided}>
          Back to cart
        </Button>
      </div>
    </div>
  ) : paid && sale ? (
    <PaidScreen sale={sale} onNewSale={() => newSale(sale)} />
  ) : (
    <div className="flex size-full flex-col overflow-y-auto md:grid md:overflow-hidden md:portrait:grid-rows-[minmax(0,1fr)_auto] md:landscape:grid-cols-[minmax(0,1fr)_24rem] md:landscape:grid-rows-1">
      {stage}
      {panel}
      {order && (
        <div className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-2 gap-3 border-neutral-200 border-t-[0.5px] bg-white px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] md:hidden">
          {actions}
        </div>
      )}
    </div>
  );

  // While it fades out, the page has usually cleared the sale already: keep the last open frame.
  const lastOpen = useRef<ReactNode>(null);
  if (open) lastOpen.current = content;

  return (
    <>
      <FullScreen
        open={open}
        onClose={paid && sale ? () => newSale(sale) : onHide}
        title={paid ? "Paid" : "Scan to pay"}
      >
        {open ? content : lastOpen.current}
      </FullScreen>
      {dialog}
    </>
  );
}

/**
 * The sale is paid: the whole screen turns lime (the landing's Paid screen, for real), so the
 * customer and the merchant both see it from across the counter. It stays until New sale.
 * Shows what arrived (the asset amount and the network), the indicative total, and any stock
 * running low.
 */
function PaidScreen({ sale, onNewSale }: { sale: SaleDto; onNewSale: () => void }) {
  const payment = sale.payments.find((p) => p.status === "finalized") ?? null;
  const explorer = useExplorer();
  const newSaleRef = useRef<HTMLButtonElement>(null);
  // Keyboard users land on the next action.
  useEffect(() => {
    newSaleRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div className={cn(ARRIVE, "flex size-full flex-col overflow-y-auto bg-brand-400 text-ink")}>
      <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6 pt-10 pb-6 text-center md:gap-8">
        <span
          aria-hidden="true"
          className="grid size-24 shrink-0 place-items-center rounded-full bg-ink text-brand-400 md:size-32"
        >
          <CheckIcon className="size-12 md:size-16" />
        </span>
        <div role="status" className="flex flex-col items-center gap-3">
          {/* The dialog's title is the heading ("Paid"); this is its display size. */}
          <p className="font-semibold text-[clamp(5rem,20vw,12rem)] leading-[0.85] tracking-[-0.045em]">
            Paid
          </p>
          {payment && (
            <p className="font-semibold text-2xl tabular-nums [overflow-wrap:anywhere] md:text-3xl">
              {payment.paidWith
                ? `${swapTokenLabel(payment.paidWith.amount, payment.paidWith.token)} → `
                : ""}
              {assetLabel(payment.amount, payment.asset)}
            </p>
          )}
          <p className="text-ink/65 text-lg tabular-nums">
            Sale {sale.number} · ≈ {money(sale.total, sale.currency)}
          </p>
        </div>
        {sale.lowStock.length > 0 && (
          <div className="flex w-full max-w-sm flex-col gap-1 border-ink/20 border-t-[0.5px] pt-4 text-left text-sm">
            <p className="font-medium">Low stock</p>
            <ul className="flex flex-col gap-0.5 text-ink/65">
              {sale.lowStock.map((p) => (
                <li key={p.id} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate">{p.name}</span>
                  <span className="shrink-0 tabular-nums">
                    {p.stockQty < 0 ? "Oversold" : `${p.stockQty} left`}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div className="flex flex-col items-center gap-2 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <Button
          ref={newSaleRef}
          variant="ink"
          className="h-14 w-full max-w-sm text-lg"
          onClick={onNewSale}
        >
          New sale
        </Button>
        {payment && (
          <a
            href={explorerUrl(explorer, "tx", payment.signature)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-tap items-center gap-1.5 font-medium text-sm underline decoration-ink/30 underline-offset-4 hover:decoration-ink focus-visible:outline-2 focus-visible:outline-ink"
          >
            <img
              src={EXPLORER_LOGO[explorer]}
              alt=""
              width={16}
              height={16}
              className="size-4 shrink-0 rounded-[3px]"
            />
            View transaction
            <ExternalIcon size={16} />
          </a>
        )}
      </div>
    </div>
  );
}

/**
 * Stands in for the QR while it's being made: a QR-shaped ghost (three corner eyes and faint
 * modules, pulsing in colour only) with a spinner and what's happening over its middle. The same
 * square as the real QR, so nothing moves when it arrives.
 */
function QrPlaceholder({ label }: { label: string }) {
  const eye = "absolute size-[22%] rounded-[22%] border-[6px] border-neutral-200";
  const dots =
    "absolute bg-[radial-gradient(var(--color-neutral-200)_1.6px,transparent_1.8px)] bg-size-[10px_10px]";
  return (
    <div
      role="status"
      className="relative size-full overflow-hidden rounded-lg bg-white ring-1 ring-neutral-200"
    >
      <div aria-hidden="true" className="absolute inset-[6%] motion-safe:animate-pulse">
        <span className={`${eye} top-0 left-0`} />
        <span className={`${eye} top-0 right-0`} />
        <span className={`${eye} bottom-0 left-0`} />
        {/* Faint dotted modules around the eyes. */}
        <span className={`${dots} inset-[28%_0_0_28%]`} />
        <span className={`${dots} inset-[0_28%_72%_28%]`} />
        <span className={`${dots} inset-[28%_72%_28%_0]`} />
      </div>
      <div className="absolute inset-0 grid place-items-center">
        <span className="flex items-center gap-2 rounded-pill bg-white px-3 py-1.5 font-medium text-neutral-700 text-sm shadow-card ring-1 ring-neutral-200">
          <Spinner size={16} className="text-neutral-500" />
          {label}
        </span>
      </div>
    </div>
  );
}

/** The amount's place on the dark stage while a QR is being made (no stale amount). */
/**
 * Holds the amount's place while the QR is made, line for line: the sale total (already known,
 * so it shows for real), then the crypto line as a bar the height of the text it stands in for,
 * and for a swap token the "Shop receives" line too. Nothing moves when the amounts arrive.
 */
function AmountPlaceholder({ total, swap }: { total: string | null; swap: boolean }) {
  const bar = "rounded-full bg-neutral-800 motion-safe:animate-pulse";
  return (
    <div aria-hidden="true" className="flex flex-col items-center gap-1.5 text-center">
      {total ? (
        <p className="font-semibold text-3xl tabular-nums [overflow-wrap:anywhere] md:text-4xl">
          {total}
        </p>
      ) : (
        <span className="flex h-9 items-center md:h-10">
          <span className={cn(bar, "h-7 w-40 rounded-control md:h-8")} />
        </span>
      )}
      <span className="flex h-7 items-center gap-2">
        <span className={cn(bar, "size-5")} />
        <span className={cn(bar, "h-4 w-24")} />
      </span>
      {swap && (
        <span className="flex h-5 items-center">
          <span className={cn(bar, "h-3 w-40")} />
        </span>
      )}
    </div>
  );
}
