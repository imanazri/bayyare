import { parseDecimal } from "@shared/money";
import { ButtonLink } from "@web/components/ui/Button";
import { Card, CardBody } from "@web/components/ui/Card";
import { PlusIcon } from "@web/components/ui/icons";
import { useLoopsArt } from "@web/components/ui/UserAvatar";
import { assetLabel, money } from "@web/features/commerce/format";
import { useAnalytics } from "@web/features/commerce/queries";
import { useMe } from "@web/features/home/useMe";
import { SkeletonBox } from "skullet/react";
import { TextMorph } from "torph/react";

const today = () => new Date().toISOString().slice(0, 10);

/** "+12% vs yesterday", or null when yesterday had no sales. */
function vsYesterday(current: string, previous: string): string | null {
  const prev = parseDecimal(previous);
  if (prev.isZero()) return null;
  const pct = parseDecimal(current).minus(prev).div(prev).mul(100).toDecimalPlaces(0);
  return `${pct.isNegative() ? "−" : "+"}${pct.abs().toFixed(0)}% vs yesterday`;
}

/**
 * The Overview's hero: today's paid sales (UTC day, like the rest of the Overview), how many
 * orders, what came in on Solana (actual asset amounts), and the way to the till. A dark card
 * (neutral-900) wearing the merchant's own Loops pattern (the sidebar avatar's) at the right, in
 * faint greyscale so its colour doesn't fight the dark, fading out toward the text.
 */
export function TodayCard() {
  const day = today();
  // Same key as the Overview's "Today" range, so the two share one request.
  const analytics = useAnalytics(day, day);
  const me = useMe();
  const art = useLoopsArt(me.data?.privyUserId ?? null);
  const data = analytics.data;
  const c = data?.currency ?? "";
  const change = data ? vsYesterday(data.totals.gross, data.previous.gross) : null;
  const received = (data?.byAsset ?? [])
    .filter((a) => parseDecimal(a.amount).gt(0))
    .map((a) => assetLabel(a.amount, a.asset));

  return (
    <Card as="section" aria-labelledby="today-title" className="relative overflow-visible!">
      {/* The pattern is a square at the right, the card's height; on phones, where the card is
          nearly square, it's cropped to a strip at the right edge so it stays clear of the text. */}
      <div
        aria-hidden="true"
        className="absolute inset-0 overflow-hidden rounded-[inherit] bg-neutral-900"
      >
        {art && (
          <img
            src={art.src}
            alt=""
            className="absolute inset-y-0 right-0 h-full w-[34%] max-w-none object-cover object-left opacity-35 grayscale [mask-image:linear-gradient(to_right,transparent,black_60%)] sm:w-auto sm:[mask-image:linear-gradient(to_right,transparent,black_40%)]"
          />
        )}
      </div>
      <CardBody className="relative gap-0">
        <h2 id="today-title" className="text-white/85 text-xs">
          Sales today
        </h2>
        {analytics.isPending ? (
          <div role="status" className="mt-2 flex flex-col gap-2">
            <span className="sr-only">Loading today's sales</span>
            <SkeletonBox width={180} height={36} />
            <SkeletonBox width={140} height={12} />
          </div>
        ) : !data ? (
          <p className="mt-2 flex items-center gap-2 text-white/85 text-sm">
            Today's sales couldn't load.
            <button
              type="button"
              onClick={() => void analytics.refetch()}
              className="min-h-11 rounded-control-sm px-1 text-white underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-white"
            >
              Retry
            </button>
          </p>
        ) : (
          <>
            <p className="mt-2 font-semibold text-4xl text-white tabular-nums leading-none">
              <TextMorph>{money(data.totals.gross, c)}</TextMorph>
            </p>
            <p className="mt-2 text-white/85 text-sm tabular-nums">
              {data.totals.orders} {data.totals.orders === 1 ? "order" : "orders"}
              {change ? ` · ${change}` : ""}
            </p>
            {received.length > 0 && (
              <p className="mt-1 text-white/85 text-xs tabular-nums">
                Received {received.join(" · ")}
              </p>
            )}
          </>
        )}
        <div className="mt-6 flex flex-wrap gap-2.5">
          <ButtonLink to="/sell" className="min-h-12 px-5 focus-visible:outline-white!">
            <PlusIcon size={18} />
            New sale
          </ButtonLink>
          <ButtonLink
            to="/sales"
            variant="secondary"
            className="min-h-12 px-5 focus-visible:outline-white!"
          >
            View sales
          </ButtonLink>
        </div>
      </CardBody>
    </Card>
  );
}
