// Hasura row fixtures (snake_case, numerics as strings like Nhost with stringifyNumericTypes).
import { getAddressDecoder } from "@solana/kit";

/** A valid, deterministic fake wallet address (32 bytes of `seed`). */
export const fakeWallet = (seed: number) =>
  getAddressDecoder().decode(new Uint8Array(32).fill(seed % 256)) as string;

export const MERCHANT_WALLET = "GrNg1XM2ctzeE2mXxXCfhcTUbejM8Z4z4wNVTy2FjMEz";
export const PAYER_WALLET = fakeWallet(7);
export const REFERENCE = fakeWallet(250);
export const USDC_MINT = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
/** Matches MYRC_MINT in vitest.config.ts. */
export const MYRC_MINT = "kgERWXbLfq6MHcWLd86a5dpmSvM86QhQrQjL2gGPbnD";

export const PRODUCT_ID = "b0000000-0000-4000-8000-000000000001";
export const PRODUCT_ID_2 = "b0000000-0000-4000-8000-000000000002";
export const SALE_ID = "c0000000-0000-4000-8000-000000000001";
export const REQUEST_ID = "d0000000-0000-4000-8000-000000000001";

export const productRow = (over: Record<string, unknown> = {}) => ({
  id: PRODUCT_ID,
  owner_user_id: "owner",
  name: "Kopi O",
  sku: "KOPI-O",
  unit_price: "4.50",
  currency: "myr",
  stock_qty: 20,
  low_stock_at: 5,
  archived_at: null,
  created_at: "2026-12-14T00:00:00Z",
  updated_at: "2026-12-14T00:00:00Z",
  ...over,
});

export const requestRow = (over: Record<string, unknown> = {}) => ({
  id: REQUEST_ID,
  sale_id: SALE_ID,
  asset: "USDC",
  mint: USDC_MINT,
  decimals: 6,
  amount_base_units: "2045455",
  reference: REFERENCE,
  recipient_wallet: MERCHANT_WALLET,
  network: "devnet",
  price: "4.4",
  price_at: "2026-12-14T00:00:00Z",
  at_par: false,
  status: "active",
  expires_at: "2026-12-14T00:10:00Z",
  created_at: new Date().toISOString(),
  ...over,
});

export const saleRow = (over: Record<string, unknown> = {}) => ({
  id: SALE_ID,
  owner_user_id: "owner",
  seq: 42,
  channel: "solana_qr",
  status: "awaiting_payment",
  review_reason: null,
  currency: "myr",
  total: "9.00",
  tax_amount: "0",
  tax_name: null,
  tax_rate: null,
  tax_inclusive: false,
  tax_registration_no: null,
  note: null,
  occurred_at: "2026-12-14T03:00:00Z",
  paid_at: null,
  created_at: "2026-12-14T03:00:00Z",
  items: [
    {
      position: 1,
      product_id: PRODUCT_ID,
      name: "Kopi O",
      sku: "KOPI-O",
      unit_price: "4.50",
      qty: 2,
      line_total: "9.00",
    },
  ],
  requests: [requestRow()],
  payments: [],
  ...over,
});
