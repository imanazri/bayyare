import { NETWORK_NAME } from "@web/components/ui/network";
import { money } from "@web/features/commerce/format";
import { cn } from "@web/lib/utils";
import { type ReactNode, useRef } from "react";
import { CoinLogo } from "./CoinLogo";
import { COPY, EXAMPLE_SALE, FEATURES, SETTLE_COINS } from "./content";
import { gsap, useGsap } from "./motion";
import { QrSvg } from "./QrSvg";

// Features: the dark band that peeks in under the hero. The four areas in a 2×2 grid, split by
// hairlines; each one fades in once on scroll. Example figures are labelled "Example".

const ORIGIN = typeof window === "undefined" ? "" : window.location.origin;

export function LandingFeatures() {
  const root = useRef<HTMLElement>(null);
  useGsap(root, ({ reduced }) => {
    if (reduced) return;
    gsap.from(".feature", {
      opacity: 0,
      duration: 0.6,
      stagger: 0.08,
      ease: "power2.out",
      scrollTrigger: { trigger: root.current, start: "top 75%" },
    });
  });

  const vignettes: Record<(typeof FEATURES)[number]["key"], ReactNode> = {
    products: <ProductRows />,
    sell: <SellVignette />,
    overview: <OverviewVignette />,
    export: <ExportVignette />,
  };

  return (
    <section
      id="features"
      ref={root}
      aria-labelledby="features-title"
      className="bg-[#021609] px-5 py-24 text-white lg:px-[8.3%] lg:py-32"
    >
      <h2
        id="features-title"
        className="text-center font-semibold text-[clamp(2.25rem,1rem+3.6vw,4.5rem)] text-brand-400 leading-[1] tracking-[-0.045em]"
      >
        From cart to records
      </h2>
      <div className="mx-auto mt-16 grid max-w-6xl gap-x-12 gap-y-14 md:grid-cols-2">
        {FEATURES.map((f) => (
          <article
            key={f.key}
            className="feature flex flex-col gap-6 border-white/15 border-t pt-6"
          >
            <div>
              <h3 className="font-semibold text-2xl tracking-[-0.03em]">{f.title}</h3>
              <p className="mt-1 text-sm text-white/65">{f.body}</p>
            </div>
            <div className="mt-auto">{vignettes[f.key]}</div>
          </article>
        ))}
      </div>
    </section>
  );
}

function ProductRows() {
  const rows = [
    { name: "Iced latte", price: money("9.00", "myr"), stock: "24 in stock", low: false },
    { name: "Croissant", price: money("12.50", "myr"), stock: "Low · 3", low: true },
    { name: "Flat white", price: money("4.50", "myr"), stock: "Not tracked", low: false },
  ];
  return (
    <ul className="divide-y divide-white/10 border-white/10 border-y text-sm">
      {rows.map((r) => (
        <li key={r.name} className="flex items-center justify-between gap-3 py-3">
          <span className="font-medium">{r.name}</span>
          <span className="flex items-center gap-3">
            <span className="text-white/70 tabular-nums">{r.price}</span>
            <span
              className={cn(
                "rounded-pill px-2 py-0.5 text-xs",
                r.low ? "bg-brand-400 font-medium text-ink" : "bg-white/[0.08] text-white/70",
              )}
            >
              {r.stock}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function SellVignette() {
  return (
    <div className="flex items-center gap-5">
      <QrSvg
        value={ORIGIN}
        label="QR code for this site"
        className="size-24 shrink-0 rounded-md bg-white p-1.5 text-ink"
      />
      <div className="min-w-0">
        <p className="font-semibold text-lg tabular-nums">{EXAMPLE_SALE.usdcLabel}</p>
        <p className="text-sm text-white/65">
          {NETWORK_NAME} · ≈ {EXAMPLE_SALE.totalLabel} · {COPY.example}
        </p>
        <p className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          {SETTLE_COINS.map((c) => (
            <span
              key={c.symbol}
              className="flex items-center gap-1.5 rounded-pill bg-white/[0.08] py-1 pr-2.5 pl-1"
            >
              <CoinLogo coin={c} size={16} />
              {c.logo ? c.symbol : "Local stable"}
            </span>
          ))}
          <span className="text-white/50">or cash</span>
        </p>
      </div>
    </div>
  );
}

function OverviewVignette() {
  const days = [38, 52, 44, 70, 58, 86, 64];
  return (
    <div className="flex items-end justify-between gap-6">
      <div>
        <p className="font-semibold text-2xl tabular-nums">≈ {money("1284.50", "myr")}</p>
        <p className="text-white/65 text-xs">Gross sales · 7 days · {COPY.example}</p>
      </div>
      <div aria-hidden="true" className="flex h-24 items-end gap-1.5">
        {days.map((h, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed example series
            key={i}
            className="w-3 rounded-t-sm bg-brand-400 sm:w-4"
            style={{ height: `${h}%` }}
          />
        ))}
      </div>
    </div>
  );
}

function ExportVignette() {
  return (
    <div className="flex flex-col gap-4">
      <pre className="overflow-hidden font-sans text-[11px] text-white/65 leading-5">
        {`sale,paid_at,total,asset,amount
S-0042,2026-12-15,32.33,USDC,7.738894
S-0041,2026-12-15,12.50,cash,`}
      </pre>
      <p className="flex flex-wrap gap-2 text-[11px]">
        {["sales.csv", "items.csv", "payments.csv", "products.csv"].map((f) => (
          <span key={f} className="rounded-pill border border-white/20 px-2.5 py-1">
            {f}
          </span>
        ))}
      </p>
    </div>
  );
}
