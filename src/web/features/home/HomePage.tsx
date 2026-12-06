import { usePrivy } from "@privy-io/react-auth";
import type {
  ActivityItem,
  DashboardDto,
  OutstandingSummary,
  ReportedTotal,
} from "@shared/schemas/dashboard";
import { ButtonLink } from "@web/components/ui/Button";
import { Card } from "@web/components/ui/Card";
import { CopyValue } from "@web/components/ui/CopyValue";
import { DevnetBadge, networkLabel } from "@web/components/ui/DevnetBadge";
import { errorMessage } from "@web/components/ui/form-errors";
import { formatDateTime, formatFiat, formatUsdc, shortenMiddle } from "@web/components/ui/format";
import { EmptyState, ErrorState, LoadingState } from "@web/components/ui/States";
import { ExplorerLink } from "@web/features/payments/PaymentBits";
import { PAYMENT_STATUS } from "@web/features/payments/PaymentsList";
import { reasonLabel } from "@web/features/payments/payment-labels";
import { useProfile } from "@web/features/profile/useProfile";
import { Link } from "react-router";
import { useDashboard } from "./useDashboard";
import { useMe } from "./useMe";

const countFmt = new Intl.NumberFormat();
const plural = (n: number, one: string, many: string) =>
  `${countFmt.format(n)} ${n === 1 ? one : many}`;

/** Label + amount on one line when they fit; otherwise the amount wraps below, right-aligned.
 * Amounts are never truncated, and only break mid-number when one line can't hold them. */
const ROW = "flex flex-wrap items-baseline justify-between gap-x-3";
const ROW_LABEL = "min-w-0 flex-1 basis-32";
/** Shrink the headline balance for long values so it stays on one line at 320px. */
function balanceSize(usdc: string | null): string {
  const len = usdc ? formatUsdc(usdc).length : 0;
  return len > 16 ? "text-xl" : len > 12 ? "text-2xl" : "text-3xl";
}
const ROW_AMOUNT = "ml-auto text-right tabular-nums [overflow-wrap:anywhere]";

export function HomePage() {
  const { logout } = usePrivy();
  const me = useMe();
  const profile = useProfile();
  const dash = useDashboard(Boolean(me.data?.wallet));

  return (
    <section className="flex flex-col gap-4">
      <header className="flex items-start justify-between gap-3">
        <h1 className="min-w-0 font-semibold text-2xl [overflow-wrap:anywhere]">
          {profile.data?.businessName ? profile.data.businessName : "Home"}
        </h1>
        <button
          type="button"
          onClick={() => logout()}
          className="min-h-11 shrink-0 px-2 text-neutral-500 text-sm focus-visible:outline-2 focus-visible:outline-neutral-900"
        >
          Sign out
        </button>
      </header>

      {profile.data && !profile.data.businessName && (
        <Card className="border-amber-200 bg-amber-50">
          <p className="font-semibold">Set up your business</p>
          <p className="mt-1 text-neutral-700 text-sm">
            Add your business name and home currency so your invoices look professional.
          </p>
          <ButtonLink to="/profile" className="mt-3 w-full">
            Set up profile
          </ButtonLink>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3">
        <ButtonLink to="/invoices/new">Get paid</ButtonLink>
        <ButtonLink to="/pay/bills/new" variant="secondary">
          Pay supplier
        </ButtonLink>
      </div>

      {me.isPending && <LoadingState label="Loading your wallet…" />}
      {me.isError && (
        <ErrorState message={errorMessage(me.error)} onRetry={() => void me.refetch()} />
      )}
      {me.data && !me.data.wallet && <LoadingState label="Creating your Solana wallet…" />}

      {me.data?.wallet && dash.isPending && <LoadingState label="Loading your dashboard…" />}
      {dash.isError && (
        <ErrorState message={errorMessage(dash.error)} onRetry={() => void dash.refetch()} />
      )}
      {dash.data && <Dashboard data={dash.data} email={me.data?.email ?? null} />}
    </section>
  );
}

function Dashboard({ data, email }: { data: DashboardDto; email: string | null }) {
  const cur = data.reportingCurrency;
  return (
    <>
      <WalletCard data={data} />

      {data.needsReview > 0 && (
        <Card className="border-orange-200 bg-orange-50">
          <p className="font-semibold text-orange-950">
            {plural(data.needsReview, "invoice or bill needs", "invoices or bills need")} review
          </p>
          <p className="mt-1 text-orange-900 text-sm">
            A transfer arrived late or didn't match its quote. Open the invoice or bill to see what
            happened; nothing is retried or refunded automatically.
          </p>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
        <TotalCard label="Income" total={data.income} currency={cur} kind="customer" />
        <TotalCard label="Expenses" total={data.expense} currency={cur} kind="supplier" />
      </div>
      <p className="-mt-2 px-1 text-neutral-500 text-xs">
        Verified USDC settlements only, valued in {cur.toUpperCase()} at the moment each one
        settled. Wallet top-ups and transfers aren't counted.
      </p>

      <OutstandingCard
        title="Waiting to be paid"
        summary={data.receivables}
        currency={cur}
        to="/invoices"
        noun={["invoice", "invoices"]}
      />
      <OutstandingCard
        title="Bills to pay"
        summary={data.payables}
        currency={cur}
        to="/pay"
        noun={["bill", "bills"]}
      />

      <RecentActivity items={data.recent} />

      {data.wallet && (
        <Card>
          <p className="text-neutral-500 text-xs uppercase tracking-wide">Your Solana wallet</p>
          <CopyValue value={data.wallet.address} label="Copy wallet address" />
          {email && (
            <p className="mt-2 text-neutral-500 text-xs [overflow-wrap:anywhere]">
              Signed in as {email}
            </p>
          )}
        </Card>
      )}
    </>
  );
}

function WalletCard({ data }: { data: DashboardDto }) {
  const w = data.wallet;
  if (!w) return null;
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-neutral-500 text-xs uppercase tracking-wide">USDC balance</p>
        <DevnetBadge network={w.network} />
      </div>
      <p
        className={`mt-1 font-semibold tabular-nums [overflow-wrap:anywhere] ${balanceSize(w.usdc)}`}
      >
        {w.usdc !== null ? formatUsdc(w.usdc) : "—"}{" "}
        <span className="font-medium text-base text-neutral-500">USDC</span>
      </p>
      {w.usdc === null ? (
        <p className="mt-1 text-neutral-500 text-sm">Balance unavailable right now.</p>
      ) : (
        <p className="mt-1 text-neutral-600 text-sm tabular-nums">
          {w.indicativeValue
            ? `≈ ${formatFiat(w.indicativeValue, data.reportingCurrency)} indicative`
            : `${data.reportingCurrency.toUpperCase()} value unavailable (no live price)`}
          {w.priceAsOf && (
            <span className="text-neutral-500 text-xs"> · price {formatDateTime(w.priceAsOf)}</span>
          )}
        </p>
      )}
      {w.sol !== null && /^0(\.0*)?$/.test(w.sol) && (
        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-amber-900 text-xs">
          You have no Devnet SOL, so you can't pay network fees yet. Receiving USDC still works.
        </p>
      )}
      {w.sol !== null && (
        <p className="mt-1 text-neutral-500 text-xs tabular-nums">
          {w.sol} SOL for network fees · {networkLabel(w.network)}
        </p>
      )}
      <Link
        to="/pay"
        className="mt-3 flex min-h-11 items-center justify-center rounded-xl border border-neutral-300 font-medium text-sm focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        Send test USDC (Devnet)
      </Link>
    </Card>
  );
}

function TotalCard({
  label,
  total,
  currency,
  kind,
}: {
  label: string;
  total: ReportedTotal;
  currency: string;
  kind: "customer" | "supplier";
}) {
  return (
    <Card className="min-w-0">
      <p className="text-neutral-500 text-xs uppercase tracking-wide">{label}</p>
      <p className="mt-1 font-semibold text-xl tabular-nums [overflow-wrap:anywhere]">
        {formatFiat(total.total, currency)}
      </p>
      <p className="mt-1 text-neutral-500 text-xs">
        {total.count === 0
          ? `No ${kind} payments yet`
          : plural(total.count, `${kind} payment`, `${kind} payments`)}
      </p>
      {total.unvalued > 0 && (
        <p className="mt-1 text-amber-800 text-xs">
          + {countFmt.format(total.unvalued)} without a {currency.toUpperCase()} valuation (not
          included)
        </p>
      )}
    </Card>
  );
}

function OutstandingCard({
  title,
  summary,
  currency,
  to,
  noun,
}: {
  title: string;
  summary: OutstandingSummary;
  currency: string;
  to: string;
  noun: [string, string];
}) {
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-semibold">{title}</h2>
        <Link
          to={to}
          className="-my-3 flex min-h-11 shrink-0 items-center text-neutral-600 text-sm underline focus-visible:outline-2 focus-visible:outline-neutral-900"
        >
          View all
        </Link>
      </div>
      {summary.count === 0 ? (
        <p className="mt-1 text-neutral-500 text-sm">No open {noun[1]}.</p>
      ) : (
        <>
          <p className="mt-1 text-neutral-600 text-sm">
            {plural(summary.count, `open ${noun[0]}`, `open ${noun[1]}`)}
            {summary.overdue > 0 && (
              <span className="font-medium text-red-700">
                {" "}
                · {countFmt.format(summary.overdue)} overdue
              </span>
            )}
          </p>
          <ul className="mt-2 flex flex-col gap-1">
            {summary.byCurrency.map((c) => (
              <li key={c.currency} className={`${ROW} text-sm`}>
                <span className="min-w-0 text-neutral-500">
                  {plural(c.count, noun[0], noun[1])}
                </span>
                <span className={`${ROW_AMOUNT} font-medium`}>
                  {formatFiat(c.total, c.currency)}
                </span>
              </li>
            ))}
          </ul>
          {summary.byCurrency.length > 1 || summary.byCurrency[0]?.currency !== currency ? (
            <p className="mt-2 border-neutral-100 border-t pt-2 text-neutral-600 text-sm">
              {summary.indicativeTotal
                ? `≈ ${formatFiat(summary.indicativeTotal, currency)} total, indicative at live reference prices`
                : `${currency.toUpperCase()} total unavailable (no live price)`}
            </p>
          ) : null}
          <p className="mt-1 text-neutral-500 text-xs">Settled in USDC on Solana when paid.</p>
        </>
      )}
    </Card>
  );
}

function RecentActivity({ items }: { items: ReadonlyArray<ActivityItem> }) {
  if (items.length === 0) {
    return (
      <EmptyState title="No payments yet">
        Settled invoices, bills and transfers will show up here.
      </EmptyState>
    );
  }
  return (
    <Card className="flex flex-col gap-1">
      <h2 className="font-semibold">Recent activity</h2>
      <ul className="divide-y divide-neutral-100">
        {items.map((a) => (
          <ActivityRow key={a.id} item={a} />
        ))}
      </ul>
    </Card>
  );
}

const TYPE_LABEL: Record<ActivityItem["type"], string> = {
  INVOICE_RECEIPT: "Invoice paid",
  BILL_PAYMENT: "Bill paid",
  EXTERNAL_TRANSFER: "Transfer",
};

function ActivityRow({ item: a }: { item: ActivityItem }) {
  const s = PAYMENT_STATUS[a.status];
  const isTransfer = a.type === "EXTERNAL_TRANSFER";
  const counterparty = isTransfer ? shortenMiddle(a.counterparty, 4) : a.counterparty;
  const invoiceHref =
    a.invoiceId &&
    (a.type === "INVOICE_RECEIPT" ? `/invoices/${a.invoiceId}` : `/pay/bills/${a.invoiceId}`);
  return (
    <li className="flex flex-col gap-0.5 py-3 text-sm">
      <div className={ROW}>
        <p className={`${ROW_LABEL} font-medium [overflow-wrap:anywhere]`}>
          {a.direction === "in" ? "From " : "To "}
          <span title={a.counterparty}>{counterparty}</span>
        </p>
        <p
          className={`${ROW_AMOUNT} font-semibold ${a.direction === "in" ? "text-green-800" : ""}`}
        >
          {a.direction === "in" ? "+" : "−"}
          {formatUsdc(a.usdcAmount)} USDC
        </p>
      </div>
      <div className="flex flex-wrap items-start justify-between gap-x-3 text-neutral-500">
        <p className="min-w-0">
          {TYPE_LABEL[a.type]}
          {a.invoiceNumber && invoiceHref && (
            <>
              {" · "}
              <Link
                to={invoiceHref}
                className="underline [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-neutral-900"
              >
                {a.invoiceNumber}
              </Link>
            </>
          )}
        </p>
        <p className="shrink-0 text-xs">{networkLabel(a.network)}</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 text-neutral-500 text-xs">
        <span>{formatDateTime(a.settledAt)}</span>
        {a.status !== "finalized" && (
          <span className={`rounded-full px-2 py-0.5 font-medium ${s.className}`}>{s.label}</span>
        )}
      </div>
      {a.status === "review" && (
        <p className="text-orange-900 text-xs">Needs review: {reasonLabel(a.reviewReason)}.</p>
      )}
      {!isTransfer && (
        <p className="text-neutral-600 text-xs">
          {a.reportingValue && a.reportingCurrency
            ? `≈ ${formatFiat(a.reportingValue, a.reportingCurrency)} at settlement (indicative)`
            : "No reporting valuation"}
        </p>
      )}
      <div className="-mb-2 text-xs">
        <ExplorerLink signature={a.signature} url={a.explorerUrl} />
      </div>
    </li>
  );
}
