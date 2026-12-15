import type { AnalyticsResponse } from "@shared/schemas/analytics";
import { TokenIcon } from "@web/components/ui/AssetIcon";
import { ButtonLink } from "@web/components/ui/Button";
import { Card, CardFooter, CardHeader } from "@web/components/ui/Card";
import { errorMessage } from "@web/components/ui/form-errors";
import { formatDateTime } from "@web/components/ui/format";
import { ArrowRightIcon, NavHomeIcon, PlusIcon, ReceiptIcon } from "@web/components/ui/icons";
import { StatCard } from "@web/components/ui/StatCard";
import { EmptyState, ErrorState, LoadingState } from "@web/components/ui/States";
import { SALE_CHANNEL, SaleStatusBadge } from "@web/components/ui/StatusBadge";
import { tableRowLinkClass, tableRowsClass, toolButtonClass } from "@web/components/ui/TableCard";
import {
  AnalyticsNotices,
  averagePoints,
  DailyChart,
  grossPoints,
  LowStockCard,
  orderPoints,
  PeriodHeader,
  TopProductsCard,
  TrendLine,
} from "@web/features/commerce/AnalyticsCards";
import { money, tokenIcon } from "@web/features/commerce/format";
import { change, previousLabel, type Range, rangeDates } from "@web/features/commerce/periods";
import { useAnalytics, useSales } from "@web/features/commerce/queries";
import { useState } from "react";
import { Link } from "react-router";
import { TodayCard } from "./TodayCard";
import { useMe } from "./useMe";

/** Overview: how the shop is doing, Shopify-style. Paid sales only, in the base currency. */
export function OverviewPage() {
  const me = useMe();
  const [range, setRange] = useState<Range>("7d");
  const { from, to } = rangeDates(range);
  const analytics = useAnalytics(from, to);

  return (
    <section className="flex flex-col gap-4">
      <PeriodHeader title="Overview" icon={NavHomeIcon} range={range} onRange={setRange} />
      <TodayCard />
      {me.data && !me.data.wallet && <LoadingState label="Creating your Solana wallet…" />}
      {analytics.isPending && <LoadingState rows={4} label="Loading sales…" />}
      {analytics.isError && (
        <ErrorState
          message={errorMessage(analytics.error)}
          onRetry={() => void analytics.refetch()}
        />
      )}
      {analytics.data && <Report data={analytics.data} range={range} />}
      {/* Recent sales beside Top products. Recent sales has its own request, so it shows even
          while the analytics are loading or failed. */}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <RecentSales />
        {analytics.data && <TopProductsCard data={analytics.data} />}
      </div>
      {analytics.data && <LowStockCard data={analytics.data} />}
    </section>
  );
}

function Report({ data, range }: { data: AnalyticsResponse; range: Range }) {
  const c = data.currency;
  const grossChange = change(data.totals.gross, data.previous.gross);
  return (
    <>
      <AnalyticsNotices data={data} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard
          className="col-span-2 lg:col-span-1"
          label="Gross sales"
          value={money(data.totals.gross, c)}
          note={grossChange ? `${grossChange} vs ${previousLabel(range)}` : undefined}
          chart={<TrendLine label="Gross sales per day" points={grossPoints(data)} />}
        />
        <StatCard
          label="Orders"
          value={String(data.totals.orders)}
          chart={<TrendLine label="Orders per day" points={orderPoints(data)} />}
        />
        <StatCard
          label="Average order"
          value={money(data.totals.averageOrder, c)}
          chart={<TrendLine label="Average order per day" points={averagePoints(data)} />}
        />
      </div>
      <DailyChart
        data={data}
        metric="gross"
        title="Sales"
        titleId="sales-chart-title"
        action={
          <Link to="/sales" className={toolButtonClass}>
            View sales
          </Link>
        }
      />
    </>
  );
}

function RecentSales() {
  const sales = useSales({ pageSize: 5 });
  return (
    <Card as="section" aria-labelledby="recent-title">
      <CardHeader titleId="recent-title" title="Recent sales" />
      {sales.isPending && <LoadingState bare rows={3} label="Loading sales…" />}
      {sales.isError && (
        <ErrorState bare message={errorMessage(sales.error)} onRetry={() => void sales.refetch()} />
      )}
      {sales.data?.items.length === 0 && (
        <EmptyState
          bare
          icon={<ReceiptIcon size={26} />}
          title="No sales yet"
          description="Ring one up at the till."
          action={
            <ButtonLink to="/sell">
              <PlusIcon size={18} />
              New sale
            </ButtonLink>
          }
        />
      )}
      {sales.data && sales.data.items.length > 0 && (
        <ul className={`mt-3 ${tableRowsClass}`}>
          {sales.data.items.map((s) => (
            <li key={s.id}>
              <Link to={`/sales/${s.id}`} className={tableRowLinkClass}>
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium text-sm tabular-nums">{s.number}</span>
                  <span className="text-neutral-500 text-xs">
                    {formatDateTime(s.occurredAt)} · {SALE_CHANNEL[s.channel]}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <span className="flex items-center gap-1.5 text-sm tabular-nums">
                    {s.asset && <TokenIcon symbol={tokenIcon(s.asset)} size={14} />}
                    {money(s.total, s.currency)}
                  </span>
                  <SaleStatusBadge status={s.status} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {sales.data && sales.data.items.length > 0 && (
        <CardFooter>
          <ButtonLink to="/sales" variant="secondary" className="min-h-12 w-full">
            View all sales
            <ArrowRightIcon size={18} />
          </ButtonLink>
        </CardFooter>
      )}
    </Card>
  );
}
