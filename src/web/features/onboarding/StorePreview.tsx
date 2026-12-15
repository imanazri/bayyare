import type { PayAsset } from "@shared/domain";
import type { OptionGroup } from "@shared/product-options";
import type { SwapToken } from "@shared/swap-tokens";
import { PAY_TOKENS } from "@shared/tokens";
import { TokenIcon } from "@web/components/ui/AssetIcon";
import { PlusIcon } from "@web/components/ui/icons";
import { money, swapTokenIcon, tokenIcon } from "@web/features/commerce/format";
import { taxLabel } from "@web/features/commerce/TaxRows";
import { ProductPhoto } from "@web/features/products/ProductPhoto";
import { StoreIconTile } from "@web/features/profile/StoreIcon";
import { cn } from "@web/lib/utils";
import { createContext, useContext } from "react";

/**
 * Set by StepLayout on phones and portrait tablets, where the preview sits inside the form panel:
 * only the store's header shows, flat (the panel is the card, so nothing in it may be one).
 */
export const PreviewEmbedded = createContext(false);

export type PreviewStore = {
  name: string;
  icon: string | null;
  /** Uppercase alpha-2, or "" / null when not set. */
  country: string | null;
  currency: string;
  tax: { name: string; rate: string; inclusive: boolean } | null;
};

export type PreviewProduct = {
  key: string;
  name: string;
  unitPrice: string;
  currency: string;
  /** A saved product's photo comes from its id; a draft's from `src`. */
  id?: string | null;
  imageVersion?: string | null;
  src?: string | null;
  /** Shown under the price: "Size · Regular / Large". */
  options?: readonly OptionGroup[];
};

const MAX_TILES = 4;
const PRICE = /^\d+(\.\d+)?$/;

/**
 * What the merchant has set up so far, as customers and the till will see it: the store's icon,
 * name and terms, then (divided by hairlines) its products and how customers pay. Not a card: the
 * product tiles are the cards, so nothing nests.
 */
export function StorePreview({
  store,
  products,
  pay,
}: {
  store: PreviewStore;
  /** Empty shows a dashed spot for the first one. */
  products?: PreviewProduct[];
  pay?: { assets: readonly PayAsset[]; swapTokens: readonly SwapToken[] };
}) {
  const terms = [
    store.country ? countryName(store.country) : null,
    store.currency.toUpperCase(),
  ].filter(Boolean);
  const shown = products?.slice(0, MAX_TILES) ?? [];
  const more = (products?.length ?? 0) - shown.length;
  const embedded = useContext(PreviewEmbedded);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-4">
        <StoreIconTile
          icon={store.icon}
          name={store.name || "S"}
          className={embedded ? "size-14 bg-neutral-100" : "size-16 bg-white shadow-card"}
          emojiClassName={embedded ? "text-2xl" : "text-3xl"}
        />
        <div className="flex min-w-0 flex-col gap-0.5">
          <p
            className={cn(
              "font-semibold text-xl leading-tight [overflow-wrap:anywhere]",
              !store.name.trim() && "text-neutral-400",
            )}
          >
            {store.name.trim() || "Your store"}
          </p>
          <p className="text-neutral-500 text-sm">{terms.join(" · ")}</p>
          {store.tax && (
            <p className="text-neutral-500 text-sm">
              {store.tax.inclusive
                ? `Prices include ${taxLabel(store.tax)}`
                : `${taxLabel(store.tax)} added at checkout`}
            </p>
          )}
        </div>
      </div>

      {products && !embedded && (
        <div className="flex flex-col gap-3 border-neutral-200 border-t-[0.5px] pt-6">
          <p className="text-label text-neutral-700">Products</p>
          <div className="grid grid-cols-2 gap-4">
            {shown.length === 0 ? (
              <div className="flex aspect-[4/5] flex-col items-center justify-center gap-2 rounded-card border border-neutral-300 border-dashed px-3 text-center text-neutral-500 text-sm">
                <PlusIcon size={20} />
                Your first product
              </div>
            ) : (
              shown.map((p) => <PreviewTile key={p.key} product={p} />)
            )}
          </div>
          {more > 0 && <p className="text-neutral-500 text-xs">+{more} more</p>}
        </div>
      )}

      {pay && !embedded && (
        <div className="flex flex-col gap-3 border-neutral-200 border-t-[0.5px] pt-6">
          <p className="text-label text-neutral-700">Customers pay with</p>
          <ul className="flex flex-wrap gap-2">
            {pay.assets.map((a) => (
              <PayChip key={a} icon={<TokenIcon symbol={tokenIcon(a)} size={18} />}>
                {PAY_TOKENS[a].symbol}
              </PayChip>
            ))}
            {pay.swapTokens.map((t) => (
              <PayChip key={t} icon={<TokenIcon symbol={swapTokenIcon(t)} size={18} />}>
                {t}
              </PayChip>
            ))}
          </ul>
          <p className="text-neutral-500 text-xs">On Solana, straight to your wallet.</p>
        </div>
      )}
    </div>
  );
}

/** A till tile without the till: photo (or initials), name, price. */
function PreviewTile({ product: p }: { product: PreviewProduct }) {
  const name = p.name.trim();
  const price = PRICE.test(p.unitPrice.trim()) ? p.unitPrice.trim() : "0";
  return (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-card bg-white shadow-card ring-1 ring-neutral-200">
      <ProductPhoto
        product={{ id: p.id ?? null, name: name || "?", imageVersion: p.imageVersion ?? null }}
        {...(p.src !== undefined ? { src: p.src } : {})}
        className="aspect-[3/2] w-full"
        initialsClassName="text-2xl text-neutral-400"
      />
      <div className="flex flex-col gap-2 p-3">
        <p
          className={cn(
            "line-clamp-2 font-medium text-sm leading-snug [overflow-wrap:anywhere]",
            !name && "text-neutral-400",
          )}
        >
          {name || "Product name"}
        </p>
        <p className="truncate font-semibold tabular-nums leading-none">
          {money(price, p.currency)}
        </p>
        {p.options?.map((g) => (
          <p key={g.name} className="truncate text-neutral-600 text-xs">
            {g.name || "Option"} · {g.choices.map((c) => c.name || "…").join(" / ")}
          </p>
        ))}
      </div>
    </div>
  );
}

function PayChip({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex h-8 items-center gap-1.5 rounded-pill bg-white pr-3 pl-1.5 font-medium text-sm shadow-card ring-1 ring-neutral-200">
      {icon}
      {children}
    </li>
  );
}

function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(undefined, { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}
