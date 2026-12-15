import type { PayAsset } from "@shared/domain";
import type { ProductDto } from "@shared/schemas/product";
import type { SaleDto } from "@shared/schemas/sale";
import type { SwapToken } from "@shared/swap-tokens";
import { NavShopIcon } from "@web/components/ui/icons";
import { PageHeader } from "@web/components/ui/PageHeader";
import { money } from "@web/features/commerce/format";
import {
  useCheckout,
  useNextSaleNumber,
  useProducts,
  useRecordSale,
  useSale,
} from "@web/features/commerce/queries";
import { activeTax } from "@web/features/commerce/TaxRows";
import { useMe } from "@web/features/home/useMe";
import { useProfile } from "@web/features/profile/useProfile";
import { useIsMobile } from "@web/hooks/use-mobile";
import { useEffect, useMemo, useState } from "react";
import { CartPanel, type ChargeMethod } from "./CartPanel";
import { CartSheet } from "./CartSheet";
import { Catalogue } from "./Catalogue";
import { CustomItemSheet } from "./CustomItemSheet";
import {
  addCustom,
  addProduct,
  type Cart,
  cartTotals,
  cartUnits,
  emptyCart,
  lineTotalString,
  parseStoredCart,
  removeLine,
  setQty,
  syncProducts,
  toSaleLines,
} from "./cart";
import { OptionSheet } from "./OptionSheet";
import { QrCharge, type QrPreview } from "./QrCharge";
import { SaleDone } from "./SaleDone";

// sessionStorage keeps the cart and an open QR sale across a reload (this tab only).
const CART_KEY = "sell:cart";
const QR_KEY = "sell:qr-sale";

function readStorage(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    // Storage full or blocked: the cart still works, it just won't survive a reload.
  }
}

function loadCart(): Cart {
  const raw = readStorage(CART_KEY);
  if (!raw) return emptyCart();
  try {
    return parseStoredCart(JSON.parse(raw)) ?? emptyCart();
  } catch {
    return emptyCart();
  }
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** The till: pick products, build a cart, then take cash, card, other or a Solana QR payment. */
export function SellPage() {
  const me = useMe();
  const profile = useProfile();
  const [query, setQuery] = useState("");
  const q = useDebounced(query.trim(), 250);
  const products = useProducts({ status: "active", pageSize: 100, q: q || undefined });

  const [cart, setCart] = useState<Cart>(loadCart);
  const [notice, setNotice] = useState<string | null>(null);
  const [method, setMethod] = useState<ChargeMethod>("solana_qr");
  const [chosenAsset, setChosenAsset] = useState<PayAsset | null>(null);
  const [chosenToken, setChosenToken] = useState<SwapToken | null>(null);
  const [qrSaleId, setQrSaleId] = useState<string | null>(() => readStorage(QR_KEY));
  const [qrOpen, setQrOpen] = useState(() => readStorage(QR_KEY) !== null);
  const [done, setDone] = useState<SaleDto | null>(null);
  const [announce, setAnnounce] = useState("");
  const [customOpen, setCustomOpen] = useState(false);
  /** The product whose options the till is asking for. */
  const [optionsFor, setOptionsFor] = useState<ProductDto | null>(null);
  const isMobile = useIsMobile();
  /** Phones: the cart is a bottom sheet, minimised to a bar or expanded. */
  const [cartOpen, setCartOpen] = useState(false);

  const recordSale = useRecordSale();
  const checkout = useCheckout();
  const pendingSale = useSale(qrSaleId ?? undefined);
  const nextNumber = useNextSaleNumber();

  useEffect(() => writeStorage(CART_KEY, JSON.stringify(cart)), [cart]);
  useEffect(() => writeStorage(QR_KEY, qrSaleId), [qrSaleId]);

  // Keep product names and prices in the cart current with the catalogue.
  const items = products.data?.items;
  useEffect(() => {
    if (items) setCart((c) => syncProducts(c, items));
  }, [items]);

  const payAssets = me.data?.payAssets ?? [];
  const asset =
    chosenAsset && payAssets.includes(chosenAsset) ? chosenAsset : (payAssets[0] ?? null);
  // Paying with a swap token (into USDC), when the shop routes them and the merchant takes them.
  const swapTokens = profile.data?.acceptSwapTokens === false ? [] : (me.data?.swapTokens ?? []);
  const payToken =
    asset === "USDC" && chosenToken && swapTokens.includes(chosenToken) ? chosenToken : null;
  // A first custom item takes the catalogue's currency, or the merchant's base currency.
  const currency = cart.currency ?? items?.[0]?.currency ?? profile.data?.baseCurrency ?? null;
  // The store's tax, previewed here; the server works it out again from the saved settings.
  const storeTax = activeTax(profile.data?.tax);
  const totals = cartTotals(cart, storeTax);
  const total = totals.total;
  const units = cartUnits(cart);
  const locked = qrSaleId !== null;

  // What the QR screen shows while the checkout makes the sale.
  const qrPreview: QrPreview | null =
    checkout.isPending && asset && currency
      ? {
          items: cart.lines.map((l) => ({
            name: l.name,
            qty: l.qty,
            lineTotal: lineTotalString(l, cart.currency ?? currency),
          })),
          subtotal: totals.subtotal,
          tax: storeTax && { ...storeTax, amount: totals.tax },
          total,
          currency: cart.currency ?? currency,
          choice: { asset, payToken },
        }
      : null;

  const photoVersions = useMemo(
    () => new Map((items ?? []).map((p) => [p.id, p.imageVersion] as const)),
    [items],
  );

  const inCart = useMemo(() => {
    const m = new Map<string, number>();
    // A product with options can have a line per choice; its tile counts them all.
    for (const l of cart.lines) {
      if (l.kind === "product") m.set(l.productId, (m.get(l.productId) ?? 0) + l.qty);
    }
    return m;
  }, [cart.lines]);

  function startFresh() {
    setDone(null);
    recordSale.reset();
    checkout.reset();
  }

  function add(product: ProductDto) {
    if (locked) {
      setNotice("Finish or cancel the open QR sale first.");
      return;
    }
    if (done) startFresh();
    if (product.options.length > 0) {
      setOptionsFor(product);
      return;
    }
    addPicked(product, []);
  }

  function addPicked(product: ProductDto, picks: string[]) {
    const r = addProduct(cart, product, picks);
    setOptionsFor(null);
    if (!r.ok) {
      setNotice(r.message);
      return;
    }
    setCart(r.cart);
    setNotice(null);
    const line = r.cart.lines.find((l) => l.kind === "product" && l.productId === product.id);
    setAnnounce(`Added ${line?.name ?? product.name}. ${cartUnits(r.cart)} in cart.`);
  }

  function openCustom() {
    if (locked) {
      setNotice("Finish or cancel the open QR sale first.");
      return;
    }
    if (done) startFresh();
    setCustomOpen(true);
  }

  function addCustomItem(item: { name: string; unitPrice: string }): string | null {
    if (!currency) return "Set your currency in Profile first.";
    const r = addCustom(cart, item, currency);
    if (!r.ok) return r.message;
    setCart(r.cart);
    setNotice(null);
    setAnnounce(`Added ${item.name.trim()}.`);
    return null;
  }

  function clearCart() {
    setCart(emptyCart());
    setNotice(null);
  }

  function charge() {
    if (cart.lines.length === 0) return;
    const lines = toSaleLines(cart);
    if (method === "solana_qr") {
      if (!asset) return;
      recordSale.reset();
      setCartOpen(false);
      // Open the QR screen now, on the cart and a placeholder, so the tap answers at once; the
      // sale fills in when the checkout returns. If it fails, the screen fades back to the cart,
      // which shows the error. Closed meanwhile? The sale waits behind "Show QR".
      setQrOpen(true);
      checkout.mutate(payToken ? { lines, asset, payToken } : { lines, asset }, {
        onSuccess: (sale) => setQrSaleId(sale.id),
        onError: () => setQrOpen(false),
      });
    } else {
      checkout.reset();
      recordSale.mutate(
        { channel: method, lines },
        {
          onSuccess: (sale) => {
            setDone(sale);
            setCart(emptyCart());
            setCartOpen(true);
          },
        },
      );
    }
  }

  function paid(sale: SaleDto) {
    setQrOpen(false);
    setQrSaleId(null);
    setDone(sale);
    setCartOpen(true);
    setCart(emptyCart());
    checkout.reset();
  }

  /** New sale on the QR's Paid screen: straight to an empty till, no receipt card. */
  function newSaleAfterPaid() {
    setQrOpen(false);
    setQrSaleId(null);
    setCart(emptyCart());
    startFresh();
  }

  function backToCart() {
    setQrOpen(false);
    setQrSaleId(null);
    checkout.reset();
  }

  function leaveForNewSale() {
    backToCart();
    setCart(emptyCart());
  }

  // In the phone sheet the cart drops its card look: the sheet is the surface (no card in a card).
  const bare = "rounded-none border-0 bg-transparent shadow-none";
  const cartView = done ? (
    <SaleDone sale={done} onNewSale={startFresh} className={isMobile ? bare : undefined} />
  ) : (
    <CartPanel
      className={isMobile ? bare : "md:min-h-0 md:flex-1"}
      cart={cart}
      currency={currency}
      subtotal={totals.subtotal}
      tax={storeTax && { ...storeTax, amount: totals.tax }}
      total={total}
      onQty={(key, qty) => setCart((c) => setQty(c, key, qty))}
      onRemove={(key) => setCart((c) => removeLine(c, key))}
      onClear={clearCart}
      method={method}
      onMethod={(m) => {
        setMethod(m);
        recordSale.reset();
        checkout.reset();
      }}
      asset={asset}
      payToken={payToken}
      onAsset={(c) => {
        setChosenAsset(c.asset);
        setChosenToken(c.payToken);
        checkout.reset();
      }}
      payAssets={payAssets}
      swapTokens={swapTokens}
      assetsLoading={me.isPending}
      walletMissing={Boolean(me.data && !me.data.wallet)}
      onCharge={charge}
      charging={recordSale.isPending || checkout.isPending}
      chargeError={method === "solana_qr" ? checkout.error : recordSale.error}
      pendingQr={qrSaleId ? { number: pendingSale.data?.number ?? null } : null}
      onShowQr={() => setQrOpen(true)}
      orderNumber={
        qrSaleId ? (pendingSale.data?.number ?? null) : (nextNumber.data?.number ?? null)
      }
      photoVersions={photoVersions}
    />
  );

  return (
    // Tablets: products and cart side by side, filling the screen, each scrolling on its own.
    <section className="flex flex-col gap-4 md:h-full md:min-h-0">
      <p className="sr-only" role="status" aria-live="polite">
        {announce}
      </p>

      {/* Tablets: the title heads the products column, so the cart runs the full height. The
          column is capped at the other pages' content width (max-w-6xl less its 2rem gutters); the
          cart stays pinned to the right edge. */}
      <div className="flex flex-col gap-section md:grid md:min-h-0 md:flex-1 md:grid-cols-[minmax(0,68rem)_20rem] md:justify-between md:gap-6 lg:grid-cols-[minmax(0,68rem)_24rem]">
        <div className="flex min-w-0 flex-col gap-4 md:min-h-0">
          <PageHeader title="Shop" icon={NavShopIcon} />
          <Catalogue
            className="md:min-h-0 md:flex-1"
            query={query}
            onQuery={setQuery}
            products={items}
            isPending={products.isPending}
            error={products.error}
            onRetry={() => void products.refetch()}
            inCart={inCart}
            onAdd={add}
            onCustom={openCustom}
            customDisabled={!currency}
            notice={notice}
          />
        </div>

        {!isMobile && <div className="md:flex md:min-h-0 md:flex-col">{cartView}</div>}
      </div>

      <CustomItemSheet
        open={customOpen}
        onClose={() => setCustomOpen(false)}
        currency={currency}
        onAdd={addCustomItem}
      />
      <OptionSheet product={optionsFor} onClose={() => setOptionsFor(null)} onAdd={addPicked} />

      {/* Phones: the cart is a bottom sheet, minimised to a bar. */}
      {isMobile && (
        <CartSheet
          open={cartOpen}
          onOpenChange={setCartOpen}
          summary={
            done
              ? `Sale ${done.number} done`
              : qrSaleId
                ? "Awaiting payment"
                : units > 0
                  ? `Cart · ${units} ${units === 1 ? "item" : "items"}`
                  : "Cart"
          }
          total={!done && currency ? money(total, cart.currency ?? currency) : null}
          label={`Open cart${units > 0 ? `, ${units} ${units === 1 ? "item" : "items"}` : ", empty"}`}
        >
          {cartView}
        </CartSheet>
      )}

      {/* Always mounted, so it can fade in and out (and keep polling a sale while hidden). */}
      <QrCharge
        saleId={qrSaleId}
        preview={qrPreview}
        open={qrOpen}
        payAssets={payAssets}
        swapTokens={swapTokens}
        onHide={() => setQrOpen(false)}
        onPaid={paid}
        onNewSale={newSaleAfterPaid}
        onVoided={backToCart}
        onDone={leaveForNewSale}
      />
    </section>
  );
}
