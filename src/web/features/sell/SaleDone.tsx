import type { SaleDto } from "@shared/schemas/sale";
import { Button } from "@web/components/ui/Button";
import { Callout } from "@web/components/ui/Callout";
import { Card, CardBody, CardFooter, CardHeader } from "@web/components/ui/Card";
import { CheckCircleIcon, ExternalIcon } from "@web/components/ui/icons";
import { SALE_CHANNEL, SaleStatusBadge } from "@web/components/ui/StatusBadge";
import { assetLabel, money, swapTokenLabel } from "@web/features/commerce/format";
import { taxLabel } from "@web/features/commerce/TaxRows";
import { EXPLORER_LOGO, explorerUrl, useExplorer } from "@web/lib/explorer";
import { useEffect, useRef } from "react";

/** A paid (or logged) sale: number, total, how it was paid, and any stock running low. */
export function SaleDone({
  sale,
  onNewSale,
  className,
}: {
  sale: SaleDto;
  onNewSale: () => void;
  className?: string;
}) {
  const payment = sale.payments.find((p) => p.status === "finalized") ?? null;
  const explorer = useExplorer();
  const newSaleRef = useRef<HTMLButtonElement>(null);
  // The cart this replaced had focus; move it here so keyboard users land on the next action.
  useEffect(() => {
    newSaleRef.current?.focus();
  }, []);

  return (
    <Card as="section" aria-labelledby="sell-done-title" className={className}>
      <CardHeader
        titleId="sell-done-title"
        title={
          <span className="flex items-center gap-2">
            <CheckCircleIcon className="text-success-700" />
            Sale {sale.number}
          </span>
        }
        action={<SaleStatusBadge status={sale.status} />}
      />
      <CardBody>
        <div role="status" className="flex flex-col gap-1">
          <p className="text-neutral-500 text-sm">{SALE_CHANNEL[sale.channel]}</p>
          <p className="font-semibold text-3xl tabular-nums">{money(sale.total, sale.currency)}</p>
          {sale.tax && (
            <p className="text-neutral-600 text-sm tabular-nums">
              Incl. {taxLabel(sale.tax)} · {money(sale.tax.amount, sale.currency)}
            </p>
          )}
          {payment && (
            <p className="text-neutral-600 text-sm tabular-nums">
              {payment.paidWith
                ? `${swapTokenLabel(payment.paidWith.amount, payment.paidWith.token)} → `
                : ""}
              {assetLabel(payment.amount, payment.asset)}
            </p>
          )}
        </div>
        {payment && (
          <a
            href={explorerUrl(explorer, "tx", payment.signature)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-tap w-fit items-center gap-1.5 font-medium text-brand-900 text-sm underline decoration-neutral-300 underline-offset-4 hover:decoration-ink focus-visible:outline-2 focus-visible:outline-ink"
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
        {sale.lowStock.length > 0 && (
          <Callout tone="warning" title="Low stock">
            <ul className="flex flex-col gap-0.5">
              {sale.lowStock.map((p) => (
                <li key={p.id} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate">{p.name}</span>
                  <span className="shrink-0 tabular-nums">
                    {p.stockQty < 0 ? "Oversold" : `${p.stockQty} left`}
                  </span>
                </li>
              ))}
            </ul>
          </Callout>
        )}
      </CardBody>
      <CardFooter>
        <Button ref={newSaleRef} className="w-full" onClick={onNewSale}>
          New sale
        </Button>
      </CardFooter>
    </Card>
  );
}
