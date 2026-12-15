import type { SaleChannel, SaleStatus } from "@shared/domain";
import type { SaleListItem } from "@shared/schemas/sale";
import { TokenIcon } from "@web/components/ui/AssetIcon";
import { ButtonLink } from "@web/components/ui/Button";
import { Card, CardFooter } from "@web/components/ui/Card";
import { errorMessage } from "@web/components/ui/form-errors";
import { formatDateTime } from "@web/components/ui/format";
import { NavInvoicesIcon, ReceiptIcon } from "@web/components/ui/icons";
import { Pagination } from "@web/components/ui/Pagination";
import { Picker, type PickerOption } from "@web/components/ui/Picker";
import { EmptyState, ErrorState, LoadingState } from "@web/components/ui/States";
import { SALE_CHANNEL, SALE_STATUS, SaleStatusBadge } from "@web/components/ui/StatusBadge";
import {
  TableHeader,
  TableNoMatches,
  tableRowLinkClass,
  tableRowsClass,
} from "@web/components/ui/TableCard";
import { AnalyticsNotices, PeriodHeader } from "@web/features/commerce/AnalyticsCards";
import { money, swapTokenIcon, tokenIcon } from "@web/features/commerce/format";
import { type Range, rangeDates } from "@web/features/commerce/periods";
import { useAnalytics, useSales } from "@web/features/commerce/queries";
import { useDebouncedValue } from "@web/lib/useDebouncedValue";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { SalesCharts } from "./SalesCharts";

const PAGE_SIZE = 10;
const TITLE_ID = "sales-title";

type ChannelFilter = SaleChannel | "all";
type StatusFilter = SaleStatus | "all";

const CHANNEL_OPTIONS: PickerOption[] = [
  { value: "all", label: "All channels" },
  ...(["solana_qr", "cash", "other"] as const).map((c) => ({
    value: c,
    label: SALE_CHANNEL[c],
  })),
];

const STATUS_OPTIONS: PickerOption[] = [
  { value: "all", label: "All statuses" },
  ...(["paid", "awaiting_payment", "review", "void", "expired"] as const).map((s) => ({
    value: s,
    label: SALE_STATUS[s].label,
  })),
];

const isChannel = (v: string): v is SaleChannel => v in SALE_CHANNEL;
const isStatus = (v: string): v is SaleStatus => v in SALE_STATUS;

/**
 * Sales: the period's analytics (tiles, orders per day, how customers paid), then every sale in
 * one list card with channel and status filters, search by number and pagination. The period
 * applies to the analytics only; the list always holds every sale.
 */
export function SalesPage() {
  const [range, setRange] = useState<Range>("7d");
  const { from, to } = rangeDates(range);
  const analytics = useAnalytics(from, to);
  return (
    <div className="flex flex-col gap-4">
      <PeriodHeader title="Sales" icon={NavInvoicesIcon} range={range} onRange={setRange} />
      {analytics.isPending && <LoadingState rows={3} label="Loading sales analytics…" />}
      {analytics.isError && (
        <ErrorState
          message={errorMessage(analytics.error)}
          onRetry={() => void analytics.refetch()}
        />
      )}
      {analytics.data && (
        <>
          <AnalyticsNotices data={analytics.data} />
          <SalesCharts data={analytics.data} range={range} />
        </>
      )}
      <SalesList />
    </div>
  );
}

function SalesList() {
  const [query, setQuery] = useState("");
  const [channel, setChannel] = useState<ChannelFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);
  const q = useDebouncedValue(query.trim());

  const sales = useSales({
    q: q || undefined,
    channel: channel === "all" ? undefined : channel,
    status: status === "all" ? undefined : status,
    page,
    pageSize: PAGE_SIZE,
  });
  const total = sales.data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  useEffect(() => {
    if (sales.data && page > pageCount) setPage(pageCount);
  }, [sales.data, page, pageCount]);

  const items = sales.data?.items ?? [];
  const from = items.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const filtered = channel !== "all" || status !== "all";
  const failed = sales.isError && !sales.data;

  return (
    <Card as="section" aria-labelledby={TITLE_ID}>
      <TableHeader
        titleId={TITLE_ID}
        title="All sales"
        extra={
          <div className="flex flex-wrap gap-2">
            <Picker
              compact
              panelAlign="start"
              label="Channel"
              value={channel}
              options={CHANNEL_OPTIONS}
              onChange={(v) => {
                setChannel(isChannel(v) ? v : "all");
                setPage(1);
              }}
            />
            <Picker
              compact
              panelAlign="start"
              label="Status"
              value={status}
              options={STATUS_OPTIONS}
              onChange={(v) => {
                setStatus(isStatus(v) ? v : "all");
                setPage(1);
              }}
            />
          </div>
        }
        search={{
          query,
          onQuery: (v) => {
            setQuery(v);
            setPage(1);
          },
          label: "Search sales by number",
          placeholder: "Sale number, e.g. 42",
        }}
      />

      {sales.isPending ? (
        <div className="border-neutral-200 border-t-[0.5px]">
          <LoadingState bare label="Loading sales…" rows={4} />
        </div>
      ) : failed ? (
        <div className="border-neutral-200 border-t-[0.5px] p-card">
          <ErrorState
            bare
            message={errorMessage(sales.error)}
            onRetry={() => void sales.refetch()}
          />
        </div>
      ) : items.length === 0 ? (
        <div className="border-neutral-200 border-t-[0.5px]">
          {q ? (
            <TableNoMatches query={q} onClear={() => setQuery("")} />
          ) : filtered ? (
            <EmptyState
              bare
              icon={<ReceiptIcon size={26} />}
              title="No matching sales"
              action={
                <button
                  type="button"
                  onClick={() => {
                    setChannel("all");
                    setStatus("all");
                    setPage(1);
                  }}
                  className="min-h-11 px-2 text-sm underline underline-offset-2"
                >
                  Clear filters
                </button>
              }
            />
          ) : (
            <EmptyState
              bare
              icon={<ReceiptIcon size={26} />}
              title="No sales yet"
              action={<ButtonLink to="/sell">New sale</ButtonLink>}
            />
          )}
        </div>
      ) : (
        <ul className={`${tableRowsClass} ${sales.isPlaceholderData ? "opacity-60" : ""}`}>
          {items.map((s) => (
            <li key={s.id}>
              <SaleRow sale={s} />
            </li>
          ))}
        </ul>
      )}

      {!sales.isPending && !failed && (
        <CardFooter>
          <Pagination
            page={Math.min(page, pageCount)}
            pageCount={pageCount}
            from={from}
            to={from === 0 ? 0 : from + items.length - 1}
            matches={total}
            onPage={setPage}
            noun="sales"
            nounOne="sale"
          />
        </CardFooter>
      )}
    </Card>
  );
}

function SaleRow({ sale: s }: { sale: SaleListItem }) {
  return (
    <Link to={`/sales/${s.id}`} className={tableRowLinkClass}>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate font-medium text-sm tabular-nums">{s.number}</span>
        <span className="truncate text-neutral-500 text-xs tabular-nums">
          {formatDateTime(s.occurredAt)}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1 text-right">
        <span className="font-medium text-sm tabular-nums">{money(s.total, s.currency)}</span>
        <span className="flex items-center gap-2">
          <span className="flex items-center gap-1 text-neutral-500 text-xs">
            {s.channel === "solana_qr" && s.asset && (
              <TokenIcon
                symbol={s.payToken ? swapTokenIcon(s.payToken) : tokenIcon(s.asset)}
                size={14}
              />
            )}
            {SALE_CHANNEL[s.channel]}
            {s.channel === "solana_qr" && s.asset && (
              <span className="sr-only">
                , {s.payToken ? `${s.payToken} to ${s.asset}` : s.asset}
              </span>
            )}
          </span>
          <SaleStatusBadge status={s.status} />
        </span>
      </span>
    </Link>
  );
}
