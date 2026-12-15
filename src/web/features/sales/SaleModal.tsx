import type { PaymentDto, SaleDto } from "@shared/schemas/sale";
import { RoutedSheet } from "@web/components/layout/RoutedSheet";
import { TokenIcon } from "@web/components/ui/AssetIcon";
import { Badge } from "@web/components/ui/Badge";
import { Button } from "@web/components/ui/Button";
import { Callout } from "@web/components/ui/Callout";
import { useConfirm } from "@web/components/ui/ConfirmDialog";
import { CopyButton } from "@web/components/ui/CopyValue";
import { DetailItem } from "@web/components/ui/DetailItem";
import { errorMessage } from "@web/components/ui/form-errors";
import { formatDateTime, shortenMiddle } from "@web/components/ui/format";
import { ExternalIcon } from "@web/components/ui/icons";
import { ErrorState, LoadingState } from "@web/components/ui/States";
import { SALE_CHANNEL, SaleStatusBadge } from "@web/components/ui/StatusBadge";
import {
  assetLabel,
  money,
  swapTokenIcon,
  swapTokenLabel,
  tokenIcon,
} from "@web/features/commerce/format";
import { useSale, useVoidSale } from "@web/features/commerce/queries";
import { TaxRows } from "@web/features/commerce/TaxRows";
import { EXPLORER_LOGO, EXPLORER_NAME, explorerUrl, useExplorer } from "@web/lib/explorer";
import type { ReactNode } from "react";
import { useParams } from "react-router";

/** Why a sale is in review (`sale.reviewReason`), in plain words. */
const REVIEW_REASON: Record<string, string> = {
  underpaid: "The customer paid less than the amount asked.",
  overpaid: "The customer paid more than the amount asked.",
  extra_payment: "A second payment arrived after the sale was paid.",
  paid_after_void: "A payment arrived after the sale was voided.",
};

/**
 * A QR sale can be voided while it's unpaid; a cash, card or other sale once it's logged (which
 * puts its stock back). A sale paid on Solana is final: refunds go from the merchant's wallet.
 */
function canVoid(sale: Pick<SaleDto, "channel" | "status">): boolean {
  return sale.channel === "solana_qr"
    ? sale.status === "awaiting_payment" || sale.status === "expired"
    : sale.status === "paid";
}

/** One sale (`/sales/:id`), as a routed modal over the list. */
export function SaleModal() {
  const { id } = useParams();
  const sale = useSale(id);
  const voidSale = useVoidSale(id ?? "");
  const { confirm, dialog } = useConfirm();
  const s = sale.data;

  async function onVoid() {
    if (!s) return;
    const ok = await confirm({
      title: `Void ${s.number}?`,
      body:
        s.channel === "solana_qr"
          ? "The QR stops taking payment."
          : "It drops out of your totals and its items go back into stock.",
      confirmLabel: "Void sale",
      tone: "danger",
    });
    if (ok) voidSale.mutate();
  }

  const footer = !s ? undefined : canVoid(s) ? (
    <>
      {voidSale.isError && (
        <p className="mr-auto text-danger-700 text-sm" role="alert">
          {errorMessage(voidSale.error)}
        </p>
      )}
      <Button variant="danger" onClick={() => void onVoid()} loading={voidSale.isPending}>
        Void sale
      </Button>
    </>
  ) : s.channel === "solana_qr" && s.status === "paid" ? (
    <p className="mr-auto text-neutral-500 text-sm">Paid on Solana. Refund from your wallet.</p>
  ) : undefined;

  return (
    <RoutedSheet
      title={s?.number ?? "Sale"}
      titleAddon={s ? <SaleStatusBadge status={s.status} /> : undefined}
      footer={footer}
    >
      {sale.isPending && <LoadingState bare label="Loading sale…" />}
      {sale.isError && !s && (
        <ErrorState bare message={errorMessage(sale.error)} onRetry={() => void sale.refetch()} />
      )}
      {s && <SaleDetails sale={s} />}
      {dialog}
    </RoutedSheet>
  );
}

function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 py-5 first:pt-0 last:pb-0">
      {title && <h3 className="font-semibold text-sm">{title}</h3>}
      {children}
    </section>
  );
}

function SaleDetails({ sale: s }: { sale: SaleDto }) {
  const reason = s.reviewReason ? REVIEW_REASON[s.reviewReason] : undefined;
  return (
    <div className="flex flex-col divide-y-[0.5px] divide-neutral-200">
      {s.status === "review" || s.reviewReason ? (
        <Section>
          <Callout tone="warning" title="Needs a check">
            {reason ?? "A payment didn't match this sale."} Settle any difference with the customer
            from your wallet.
          </Callout>
        </Section>
      ) : null}

      <Section>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <DetailItem label="Date">
            <span className="tabular-nums">{formatDateTime(s.occurredAt)}</span>
          </DetailItem>
          <DetailItem label="Channel">{SALE_CHANNEL[s.channel]}</DetailItem>
          {s.note && (
            <DetailItem label="Note" wide>
              {s.note}
            </DetailItem>
          )}
        </dl>
      </Section>

      <Section title="Items">
        <ul className="flex flex-col gap-3">
          {s.items.map((item, i) => (
            // Lines have no id of their own; their order is fixed.
            // biome-ignore lint/suspicious/noArrayIndexKey: see above
            <li key={i} className="flex items-start justify-between gap-4 text-sm">
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="[overflow-wrap:anywhere]">{item.name}</span>
                <span className="text-neutral-500 text-xs tabular-nums">
                  {item.qty} × {money(item.unitPrice, s.currency)}
                </span>
              </span>
              <span className="shrink-0 text-right tabular-nums">
                {money(item.lineTotal, s.currency)}
              </span>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-1 border-neutral-200 border-t-[0.5px] pt-3">
          <TaxRows subtotal={s.subtotal} tax={s.tax} currency={s.currency} />
          <p className="flex items-baseline justify-between gap-4 font-semibold">
            <span className="text-sm">Total</span>
            <span className="tabular-nums">{money(s.total, s.currency)}</span>
          </p>
          {s.tax?.registrationNo && (
            <p className="text-neutral-500 text-xs [overflow-wrap:anywhere]">
              {s.tax.name} reg. {s.tax.registrationNo}
            </p>
          )}
        </div>
      </Section>

      {s.channel === "solana_qr" && (
        <Section title={s.payments.length > 1 ? "Payments" : "Payment"}>
          {s.payments.length === 0 ? (
            <p className="text-neutral-500 text-sm">
              {s.request
                ? `No payment yet. Asked for ${assetLabel(s.request.amount, s.request.asset)}${s.request.payWith ? `, paid with ${s.request.payWith.token}` : ""}.`
                : "No payment yet."}
            </p>
          ) : (
            <ul className="flex flex-col divide-y-[0.5px] divide-neutral-200">
              {s.payments.map((p) => (
                <li key={p.id} className="py-3 first:pt-0 last:pb-0">
                  <Payment payment={p} />
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}
    </div>
  );
}

function Payment({ payment: p }: { payment: PaymentDto }) {
  const explorer = useExplorer();
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
      <DetailItem label="Amount">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <TokenIcon symbol={tokenIcon(p.asset)} size={16} />
          <span className="font-medium tabular-nums">{assetLabel(p.amount, p.asset)}</span>
          {p.status === "review" && <Badge tone="review">Needs review</Badge>}
        </span>
      </DetailItem>
      {p.paidWith && (
        // A swap payment: what the customer spent, swapped into the amount above.
        <DetailItem label="Customer paid">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <TokenIcon symbol={swapTokenIcon(p.paidWith.token)} size={16} />
            <span className="tabular-nums">
              {swapTokenLabel(p.paidWith.amount, p.paidWith.token)} →{" "}
              {assetLabel(p.amount, p.asset)}
            </span>
          </span>
        </DetailItem>
      )}
      <DetailItem label="Value at settlement (indicative)" empty="Not captured">
        {p.value && (
          <span className="tabular-nums">≈ {money(p.value.amount, p.value.currency)}</span>
        )}
      </DetailItem>
      <DetailItem label="Payer">
        <span className="flex items-center gap-2">
          <span className="font-mono tabular-nums" title={p.payer}>
            {shortenMiddle(p.payer)}
          </span>
          <CopyButton value={p.payer} label="Copy payer address" />
        </span>
      </DetailItem>
      <DetailItem label="Settled">
        <span className="tabular-nums">{formatDateTime(p.settledAt)}</span>
      </DetailItem>
      <DetailItem label="Transaction" wide>
        <a
          href={explorerUrl(explorer, "tx", p.signature)}
          target="_blank"
          rel="noreferrer"
          className="relative inline-flex items-center gap-1.5 font-mono underline underline-offset-2 before:absolute before:-inset-y-3 before:inset-x-0 before:content-[''] focus-visible:outline-2 focus-visible:outline-ink"
        >
          <img
            src={EXPLORER_LOGO[explorer]}
            alt={EXPLORER_NAME[explorer]}
            width={16}
            height={16}
            className="size-4 shrink-0 rounded-[3px]"
          />
          {shortenMiddle(p.signature, 6)}
          <ExternalIcon size={16} className="shrink-0" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </DetailItem>
    </dl>
  );
}
