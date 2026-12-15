// Data for the merchant screens. Every call goes through /api (lib/api.ts) with the Privy session.

import type { PayAsset } from "@shared/domain";
import type { AnalyticsResponse } from "@shared/schemas/analytics";
import type { AssetPricesResponse } from "@shared/schemas/market";
import type {
  CreateProductInput,
  ListProductsQuery,
  ProductDto,
  ProductImagesResponse,
  ProductListResponse,
  UpdateProductInput,
} from "@shared/schemas/product";
import type {
  CheckoutInput,
  ListSalesQuery,
  NextSaleNumberResponse,
  RecordSaleInput,
  SaleDto,
  SaleListResponse,
  SaleSyncResponse,
} from "@shared/schemas/sale";
import type { SwapToken } from "@shared/swap-tokens";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@web/lib/api";
import { useApi } from "@web/lib/useApi";

const qs = (params: Record<string, unknown>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if ((typeof v === "string" && v !== "") || typeof v === "number") p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
};

// ── Products ──────────────────────────────────────────────────────────────────────────────

export function useProducts(params: ListProductsQuery = {}) {
  const call = useApi();
  return useQuery({
    queryKey: ["products", params],
    queryFn: () =>
      call<ProductListResponse>(
        `/products${qs({ q: params.q, status: params.status, page: params.page, pageSize: params.pageSize })}`,
      ),
    placeholderData: (prev) => prev,
  });
}

export function useProduct(id: string | undefined) {
  const call = useApi();
  return useQuery({
    queryKey: ["product", id],
    queryFn: () => call<ProductDto>(`/products/${encodeURIComponent(id ?? "")}`),
    enabled: Boolean(id),
  });
}

export function useCreateProduct() {
  const call = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateProductInput) =>
      call<ProductDto>("/products", { method: "POST", body: JSON.stringify(input) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["products"] }),
  });
}

export function useUpdateProduct(id: string) {
  const call = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateProductInput) =>
      call<ProductDto>(`/products/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    onSuccess: (p) => {
      qc.setQueryData(["product", id], p);
      void qc.invalidateQueries({ queryKey: ["products"] });
      void qc.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
}

/** Edit any product by id (the editor, after it created one whose photo then failed). */
export function useUpdateProductById() {
  const call = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateProductInput }) =>
      call<ProductDto>(`/products/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    onSuccess: (p) => {
      qc.setQueryData(["product", p.id], p);
      void qc.invalidateQueries({ queryKey: ["products"] });
      void qc.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
}

/** Permanently delete a product (its sale lines keep their own copy). */
export function useDeleteProduct() {
  const call = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      call<null>(`/products/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: (_, id) => {
      qc.removeQueries({ queryKey: ["product", id] });
      void qc.invalidateQueries({ queryKey: ["products"] });
      void qc.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
}

// ── Product photos ────────────────────────────────────────────────────────────────────────
// Photos aren't in the product lists (they'd make every list heavy). Each tile asks for its own,
// and the asks made within one frame go out as a single GET /api/products/images?ids=… (≤ 100).
// A photo is cached forever under its version, so a changed photo is a new cache entry.

type Call = ReturnType<typeof useApi>;
type Waiter = { resolve: (src: string | null) => void; reject: (err: unknown) => void };

let photoQueue = new Map<string, Waiter[]>();
let photoCall: Call | null = null;
let photoScheduled = false;

async function flushPhotos() {
  const batch = photoQueue;
  const call = photoCall;
  photoQueue = new Map();
  photoScheduled = false;
  if (!call) return;
  const ids = [...batch.keys()];
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    try {
      const res = await call<ProductImagesResponse>(`/products/images?ids=${chunk.join(",")}`);
      for (const id of chunk)
        for (const w of batch.get(id) ?? []) w.resolve(res.images[id] ?? null);
    } catch (err) {
      for (const id of chunk) for (const w of batch.get(id) ?? []) w.reject(err);
    }
  }
}

function loadPhoto(call: Call, id: string): Promise<string | null> {
  return new Promise((resolve, reject) => {
    photoQueue.set(id, [...(photoQueue.get(id) ?? []), { resolve, reject }]);
    photoCall = call;
    if (!photoScheduled) {
      photoScheduled = true;
      setTimeout(() => void flushPhotos(), 16);
    }
  });
}

/** A product's photo as a data URL; idle when it has none (`version` null). */
export function useProductPhoto(id: string | null | undefined, version: string | null | undefined) {
  const call = useApi();
  return useQuery({
    queryKey: ["product-photo", id, version],
    queryFn: () => loadPhoto(call, id ?? ""),
    enabled: Boolean(id && version),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 30 * 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
}

/** Set (`image`: a data URL) or remove (`image`: null) a product's photo. */
export function useSetProductPhoto() {
  const call = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, image }: { id: string; image: string | null }) =>
      call<ProductDto>(`/products/${encodeURIComponent(id)}/image`, {
        method: image ? "PUT" : "DELETE",
        body: image ? JSON.stringify({ image }) : undefined,
      }),
    onSuccess: (p, { image }) => {
      if (image) qc.setQueryData(["product-photo", p.id, p.imageVersion], image);
      qc.setQueryData(["product", p.id], p);
      void qc.invalidateQueries({ queryKey: ["products"] });
    },
  });
}

// ── Sales ─────────────────────────────────────────────────────────────────────────────────

/** After a sale changes: lists, the Overview, and stock counts. */
function invalidateSales(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: ["sales"] });
  void qc.invalidateQueries({ queryKey: ["analytics"] });
  void qc.invalidateQueries({ queryKey: ["products"] });
}

export function useSales(params: ListSalesQuery = {}) {
  const call = useApi();
  return useQuery({
    queryKey: ["sales", params],
    queryFn: () =>
      call<SaleListResponse>(
        `/sales${qs({
          from: params.from,
          to: params.to,
          channel: params.channel,
          status: params.status,
          q: params.q,
          page: params.page,
          pageSize: params.pageSize,
        })}`,
      ),
    placeholderData: (prev) => prev,
  });
}

export function useSale(id: string | undefined) {
  const call = useApi();
  return useQuery({
    queryKey: ["sale", id],
    queryFn: () => call<SaleDto>(`/sales/${encodeURIComponent(id ?? "")}`),
    enabled: Boolean(id),
  });
}

/** The number the next sale will most likely get (refetched whenever a sale changes). */
export function useNextSaleNumber() {
  const call = useApi();
  return useQuery({
    queryKey: ["sales", "next-number"],
    queryFn: () => call<NextSaleNumberResponse>("/sales/next-number"),
  });
}

/** Log a cash, card or other sale. */
export function useRecordSale() {
  const call = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: RecordSaleInput) =>
      call<SaleDto>("/sales", { method: "POST", body: JSON.stringify(input) }),
    onSuccess: (sale) => {
      qc.setQueryData(["sale", sale.id], sale);
      invalidateSales(qc);
    },
  });
}

/** Open a Solana QR sale (a fresh quote in `asset`). */
export function useCheckout() {
  const call = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CheckoutInput) =>
      call<SaleDto>("/sales/checkout", { method: "POST", body: JSON.stringify(input) }),
    onSuccess: (sale) => {
      qc.setQueryData(["sale", sale.id], sale);
      invalidateSales(qc);
    },
  });
}

/**
 * Show a fresh QR in another asset (or after the last one expired). `payToken`: the customer pays
 * with that swap token, swapped into USDC for the merchant.
 */
export function useSwitchAsset(saleId: string) {
  const call = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (choice: { asset: PayAsset; payToken?: SwapToken | null }) =>
      call<SaleDto>(`/sales/${encodeURIComponent(saleId)}/request`, {
        method: "POST",
        body: JSON.stringify(
          choice.payToken
            ? { asset: choice.asset, payToken: choice.payToken }
            : { asset: choice.asset },
        ),
      }),
    onSuccess: (sale) => qc.setQueryData(["sale", sale.id], sale),
  });
}

/**
 * While a QR sale waits for payment: ask the server to check the chain every 3 s. Stops once the
 * sale is paid, void or needs review. `onChain` says when a payment is seen but not final yet.
 */
export function useSaleSync(saleId: string | undefined, enabled: boolean) {
  const call = useApi();
  const qc = useQueryClient();
  return useQuery({
    queryKey: ["sale-sync", saleId],
    queryFn: async () => {
      const res = await call<SaleSyncResponse>(`/sales/${encodeURIComponent(saleId ?? "")}/sync`, {
        method: "POST",
      });
      qc.setQueryData(["sale", res.sale.id], res.sale);
      if (res.sale.status !== "awaiting_payment") invalidateSales(qc);
      return res;
    },
    enabled: Boolean(saleId) && enabled,
    refetchInterval: (q) => {
      const s = q.state.data?.sale.status;
      return s === undefined || s === "awaiting_payment" || s === "expired" ? 3_000 : false;
    },
    refetchIntervalInBackground: true,
    gcTime: 0,
  });
}

export function useVoidSale(saleId: string) {
  const call = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      call<SaleDto>(`/sales/${encodeURIComponent(saleId)}/void`, { method: "POST" }),
    onSuccess: (sale) => {
      qc.setQueryData(["sale", sale.id], sale);
      invalidateSales(qc);
    },
  });
}

// ── Overview and prices ───────────────────────────────────────────────────────────────────

export function useAnalytics(from: string, to: string) {
  const call = useApi();
  return useQuery({
    queryKey: ["analytics", from, to],
    queryFn: () => call<AnalyticsResponse>(`/analytics${qs({ from, to })}`),
    placeholderData: (prev) => prev,
    // Sales made here invalidate it (invalidateSales) and returning to the tab refetches it, so the
    // timer only catches sales from elsewhere (another device, the cron settling a QR) on a screen
    // left open. Each refetch pulls both periods' paid sales, so not every minute.
    refetchInterval: 5 * 60_000,
  });
}

/** 1 unit of each payable asset in `currency` (CoinGecko). Indicative: the server quotes itself. */
export function useAssetPrices(currency: string) {
  return useQuery({
    queryKey: ["asset-prices", currency],
    queryFn: () =>
      api<AssetPricesResponse>(`/prices/assets?currency=${encodeURIComponent(currency)}`),
    refetchInterval: 60_000,
    placeholderData: (prev) => (prev?.currency === currency ? prev : undefined),
  });
}
