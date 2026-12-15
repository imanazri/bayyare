// app.sales, sale_items, payment_requests and payments, and the transactional functions
// (record_sale, open_sale, replace_payment_request, settle_sale_payment, expire_payment_requests,
// void_sale). Every owner-facing query filters by the owner a service passes in. No business rules.
import type {
  PayAsset,
  PaymentRequestStatus,
  PaymentStatus,
  SaleChannel,
  SaleStatus,
} from "@shared/domain";
import type { SwapToken } from "@shared/swap-tokens";
import type { NhostClient } from "./client";

export type SaleItemRecord = {
  position: number;
  productId: string | null;
  name: string;
  sku: string | null;
  unitPrice: string;
  qty: number;
  lineTotal: string;
};

export type PaymentRequestRecord = {
  id: string;
  saleId: string;
  asset: PayAsset;
  mint: string | null;
  decimals: number;
  amountBaseUnits: bigint;
  reference: string;
  recipientWallet: string;
  network: string;
  price: string;
  priceAt: string;
  atPar: boolean;
  status: PaymentRequestStatus;
  expiresAt: string;
  createdAt: string;
  /** Set when the customer pays with a swap token (asset is then USDC). */
  payWith: PayWithRecord | null;
};

export type PayWithRecord = {
  token: SwapToken;
  mint: string;
  decimals: number;
  estimateBaseUnits: bigint;
  priceUsd: string;
  priceAt: string;
};

export type PaymentRecord = {
  id: string;
  saleId: string;
  requestId: string;
  signature: string;
  asset: PayAsset;
  mint: string | null;
  amountBaseUnits: bigint;
  payerWallet: string;
  blockTime: string | null;
  status: PaymentStatus;
  reviewReason: string | null;
  valueCurrency: string | null;
  valuePrice: string | null;
  valueAmount: string | null;
  valueAt: string | null;
  createdAt: string;
  /** What the customer spent when paying with a swap token. */
  paidWith: { token: SwapToken; mint: string; baseUnits: bigint | null } | null;
};

export type SaleRecord = {
  id: string;
  ownerUserId: string;
  seq: number;
  channel: SaleChannel;
  status: SaleStatus;
  reviewReason: string | null;
  currency: string;
  /** Tax included. */
  total: string;
  /** The tax this sale charged, frozen with it; null when it had none. */
  tax: SaleTaxRecord | null;
  note: string | null;
  occurredAt: string;
  paidAt: string | null;
  createdAt: string;
  items: SaleItemRecord[];
  /** Newest first. */
  requests: PaymentRequestRecord[];
  payments: PaymentRecord[];
};

export type SaleTaxRecord = {
  name: string;
  /** Percent, as Postgres returns it ("6.000"). */
  rate: string;
  inclusive: boolean;
  amount: string;
  registrationNo: string | null;
};

type Num = string | number;

// Always selected; optional so rows from before the store-tax migration still map.
type TaxColumns = {
  tax_amount?: Num;
  tax_name?: string | null;
  tax_rate?: Num | null;
  tax_inclusive?: boolean;
  tax_registration_no?: string | null;
};

const TAX_FIELDS = "tax_amount tax_name tax_rate tax_inclusive tax_registration_no";

const toTax = (r: TaxColumns): SaleTaxRecord | null =>
  r.tax_name == null || r.tax_rate == null
    ? null
    : {
        name: r.tax_name,
        rate: String(r.tax_rate),
        inclusive: r.tax_inclusive ?? false,
        amount: String(r.tax_amount ?? 0),
        registrationNo: r.tax_registration_no ?? null,
      };

type SaleItemRow = {
  position: number;
  product_id: string | null;
  name: string;
  sku: string | null;
  unit_price: Num;
  qty: number;
  line_total: Num;
};

type RequestRow = {
  id: string;
  sale_id: string;
  asset: PayAsset;
  mint: string | null;
  decimals: number;
  amount_base_units: Num;
  reference: string;
  recipient_wallet: string;
  network: string;
  price: Num;
  price_at: string;
  at_par: boolean;
  status: PaymentRequestStatus;
  expires_at: string;
  created_at: string;
  pay_token: SwapToken | null;
  pay_mint: string | null;
  pay_decimals: number | null;
  pay_estimate_base_units: Num | null;
  pay_price_usd: Num | null;
  pay_price_at: string | null;
};

type PaymentRow = {
  id: string;
  sale_id: string;
  request_id: string;
  signature: string;
  asset: PayAsset;
  mint: string | null;
  amount_base_units: Num;
  payer_wallet: string;
  block_time: string | null;
  status: PaymentStatus;
  review_reason: string | null;
  value_currency: string | null;
  value_price: Num | null;
  value_amount: Num | null;
  value_at: string | null;
  created_at: string;
  paid_token: SwapToken | null;
  paid_mint: string | null;
  paid_base_units: Num | null;
};

type SaleRow = TaxColumns & {
  id: string;
  owner_user_id: string;
  seq: number;
  channel: SaleChannel;
  status: SaleStatus;
  review_reason: string | null;
  currency: string;
  total: Num;
  note: string | null;
  occurred_at: string;
  paid_at: string | null;
  created_at: string;
  items?: SaleItemRow[];
  requests?: RequestRow[];
  payments?: PaymentRow[];
};

const ITEM_FIELDS = "position product_id name sku unit_price qty line_total";
const REQUEST_FIELDS =
  "id sale_id asset mint decimals amount_base_units reference recipient_wallet network price price_at at_par status expires_at created_at pay_token pay_mint pay_decimals pay_estimate_base_units pay_price_usd pay_price_at";
const PAYMENT_FIELDS =
  "id sale_id request_id signature asset mint amount_base_units payer_wallet block_time status review_reason value_currency value_price value_amount value_at created_at paid_token paid_mint paid_base_units";
const SALE_FIELDS = `id owner_user_id seq channel status review_reason currency total ${TAX_FIELDS} note occurred_at paid_at created_at`;
const FULL_SALE = `${SALE_FIELDS}
  items(order_by: { position: asc }) { ${ITEM_FIELDS} }
  requests(order_by: { created_at: desc }) { ${REQUEST_FIELDS} }
  payments(order_by: { created_at: asc }) { ${PAYMENT_FIELDS} }`;

const str = (v: Num | null): string | null => (v === null ? null : String(v));

const toItem = (r: SaleItemRow): SaleItemRecord => ({
  position: r.position,
  productId: r.product_id,
  name: r.name,
  sku: r.sku,
  unitPrice: String(r.unit_price),
  qty: r.qty,
  lineTotal: String(r.line_total),
});

export const toRequest = (r: RequestRow): PaymentRequestRecord => ({
  id: r.id,
  saleId: r.sale_id,
  asset: r.asset,
  mint: r.mint,
  decimals: r.decimals,
  amountBaseUnits: BigInt(String(r.amount_base_units)),
  reference: r.reference,
  recipientWallet: r.recipient_wallet,
  network: r.network,
  price: String(r.price),
  priceAt: r.price_at,
  atPar: r.at_par,
  status: r.status,
  expiresAt: r.expires_at,
  createdAt: r.created_at,
  payWith:
    r.pay_token &&
    r.pay_mint &&
    r.pay_decimals !== null &&
    r.pay_estimate_base_units !== null &&
    r.pay_price_usd !== null &&
    r.pay_price_at
      ? {
          token: r.pay_token,
          mint: r.pay_mint,
          decimals: r.pay_decimals,
          estimateBaseUnits: BigInt(String(r.pay_estimate_base_units)),
          priceUsd: String(r.pay_price_usd),
          priceAt: r.pay_price_at,
        }
      : null,
});

const toPayment = (r: PaymentRow): PaymentRecord => ({
  id: r.id,
  saleId: r.sale_id,
  requestId: r.request_id,
  signature: r.signature,
  asset: r.asset,
  mint: r.mint,
  amountBaseUnits: BigInt(String(r.amount_base_units)),
  payerWallet: r.payer_wallet,
  blockTime: r.block_time,
  status: r.status,
  reviewReason: r.review_reason,
  valueCurrency: r.value_currency,
  valuePrice: str(r.value_price),
  valueAmount: str(r.value_amount),
  valueAt: r.value_at,
  createdAt: r.created_at,
  paidWith:
    r.paid_token && r.paid_mint
      ? {
          token: r.paid_token,
          mint: r.paid_mint,
          baseUnits: r.paid_base_units === null ? null : BigInt(String(r.paid_base_units)),
        }
      : null,
});

const toSale = (r: SaleRow): SaleRecord => ({
  id: r.id,
  ownerUserId: r.owner_user_id,
  seq: r.seq,
  channel: r.channel,
  status: r.status,
  reviewReason: r.review_reason,
  currency: r.currency,
  total: String(r.total),
  tax: toTax(r),
  note: r.note,
  occurredAt: r.occurred_at,
  paidAt: r.paid_at,
  createdAt: r.created_at,
  items: (r.items ?? []).map(toItem),
  requests: (r.requests ?? []).map(toRequest),
  payments: (r.payments ?? []).map(toPayment),
});

// ── Reads ─────────────────────────────────────────────────────────────────────────────────

const GET = `query GetSale($id: uuid!, $owner: uuid!) {
  sales(where: { id: { _eq: $id }, owner_user_id: { _eq: $owner } }, limit: 1) { ${FULL_SALE} }
}`;

export async function getSale(
  db: NhostClient,
  ownerUserId: string,
  id: string,
): Promise<SaleRecord | null> {
  const data = await db.request<{ sales: SaleRow[] }>(GET, { id, owner: ownerUserId });
  const row = data.sales[0];
  return row ? toSale(row) : null;
}

const LAST_SEQ = `query LastSaleSeq($owner: uuid!) {
  sales(where: { owner_user_id: { _eq: $owner } }, order_by: { seq: desc }, limit: 1) { seq }
}`;

/** The merchant's highest sale number so far (0 before the first sale). */
export async function lastSaleSeq(db: NhostClient, ownerUserId: string): Promise<number> {
  const data = await db.request<{ sales: { seq: number }[] }>(LAST_SEQ, { owner: ownerUserId });
  return data.sales[0]?.seq ?? 0;
}

export type SaleListRecord = {
  id: string;
  seq: number;
  channel: SaleChannel;
  status: SaleStatus;
  currency: string;
  total: string;
  occurredAt: string;
  units: number;
  asset: PayAsset | null;
  payToken: SwapToken | null;
};

const LIST = `query ListSales($where: sales_bool_exp!, $limit: Int!, $offset: Int!) {
  sales(where: $where, order_by: [{ occurred_at: desc }, { seq: desc }], limit: $limit, offset: $offset) {
    ${SALE_FIELDS}
    items { qty }
    payments(where: { status: { _eq: "finalized" } }, limit: 1) { asset paid_token }
    requests(order_by: { created_at: desc }, limit: 1) { asset pay_token }
  }
  sales_aggregate(where: $where) { aggregate { count } }
}`;

export type SaleListFilter = {
  fromIso?: string;
  toIso?: string;
  channel?: SaleChannel;
  status?: SaleStatus;
  seq?: number;
  limit: number;
  offset: number;
};

export async function listSales(
  db: NhostClient,
  ownerUserId: string,
  f: SaleListFilter,
): Promise<{ items: SaleListRecord[]; total: number }> {
  const and: Record<string, unknown>[] = [{ owner_user_id: { _eq: ownerUserId } }];
  if (f.fromIso) and.push({ occurred_at: { _gte: f.fromIso } });
  if (f.toIso) and.push({ occurred_at: { _lt: f.toIso } });
  if (f.channel) and.push({ channel: { _eq: f.channel } });
  if (f.status) and.push({ status: { _eq: f.status } });
  if (f.seq !== undefined) and.push({ seq: { _eq: f.seq } });
  type Row = SaleRow & {
    items: { qty: number }[];
    payments: { asset: PayAsset; paid_token: SwapToken | null }[];
    requests: { asset: PayAsset; pay_token: SwapToken | null }[];
  };
  const data = await db.request<{
    sales: Row[];
    sales_aggregate: { aggregate: { count: number } | null };
  }>(LIST, { where: { _and: and }, limit: f.limit, offset: f.offset });
  return {
    items: data.sales.map((r) => ({
      id: r.id,
      seq: r.seq,
      channel: r.channel,
      status: r.status,
      currency: r.currency,
      total: String(r.total),
      occurredAt: r.occurred_at,
      units: r.items.reduce((n, i) => n + i.qty, 0),
      asset: r.payments[0]?.asset ?? r.requests[0]?.asset ?? null,
      payToken: r.payments[0]
        ? (r.payments[0].paid_token ?? null)
        : (r.requests[0]?.pay_token ?? null),
    })),
    total: data.sales_aggregate.aggregate?.count ?? 0,
  };
}

/** Paid sales in a period with what analytics needs. Newest first, capped at `limit`. */
export type PaidSaleRecord = {
  id: string;
  channel: SaleChannel;
  currency: string;
  /** Tax included. */
  total: string;
  /** The tax in `total` ("0" when none). */
  taxAmount: string;
  /** Whether the line totals include the tax. */
  taxInclusive: boolean;
  occurredAt: string;
  items: { productId: string | null; name: string; qty: number; lineTotal: string }[];
  payments: { asset: PayAsset; amountBaseUnits: bigint }[];
};

const PAID = `query PaidSales($owner: uuid!, $from: timestamptz!, $to: timestamptz!, $limit: Int!) {
  sales(
    where: { owner_user_id: { _eq: $owner }, status: { _eq: "paid" }, occurred_at: { _gte: $from, _lt: $to } }
    order_by: { occurred_at: desc }
    limit: $limit
  ) {
    id channel currency total tax_amount tax_inclusive occurred_at
    items { product_id name qty line_total }
    payments(where: { status: { _eq: "finalized" } }) { asset amount_base_units }
  }
}`;

export async function listPaidSales(
  db: NhostClient,
  ownerUserId: string,
  fromIso: string,
  toIso: string,
  limit: number,
): Promise<PaidSaleRecord[]> {
  type Row = {
    id: string;
    channel: SaleChannel;
    currency: string;
    total: Num;
    tax_amount?: Num;
    tax_inclusive?: boolean;
    occurred_at: string;
    items: { product_id: string | null; name: string; qty: number; line_total: Num }[];
    payments: { asset: PayAsset; amount_base_units: Num }[];
  };
  const data = await db.request<{ sales: Row[] }>(PAID, {
    owner: ownerUserId,
    from: fromIso,
    to: toIso,
    limit,
  });
  return data.sales.map((r) => ({
    id: r.id,
    channel: r.channel,
    currency: r.currency,
    total: String(r.total),
    taxAmount: String(r.tax_amount ?? 0),
    taxInclusive: r.tax_inclusive ?? false,
    occurredAt: r.occurred_at,
    items: r.items.map((i) => ({
      productId: i.product_id,
      name: i.name,
      qty: i.qty,
      lineTotal: String(i.line_total),
    })),
    payments: r.payments.map((p) => ({
      asset: p.asset,
      amountBaseUnits: BigInt(String(p.amount_base_units)),
    })),
  }));
}

const PAID_TOTALS = `query PaidSaleTotals($owner: uuid!, $currency: String!, $from: timestamptz!, $to: timestamptz!) {
  sales_aggregate(
    where: { owner_user_id: { _eq: $owner }, status: { _eq: "paid" }, currency: { _eq: $currency }, occurred_at: { _gte: $from, _lt: $to } }
  ) { aggregate { count sum { total tax_amount } } }
}`;

/**
 * Count of paid sales in one currency, the sum of their totals (tax included) and of their tax
 * (exact numeric sums from Postgres, as strings).
 */
export async function paidSaleTotals(
  db: NhostClient,
  ownerUserId: string,
  currency: string,
  fromIso: string,
  toIso: string,
): Promise<{ count: number; sum: string; tax: string }> {
  const data = await db.request<{
    sales_aggregate: {
      aggregate: {
        count: number;
        sum: { total: Num | null; tax_amount: Num | null } | null;
      } | null;
    };
  }>(PAID_TOTALS, { owner: ownerUserId, currency, from: fromIso, to: toIso });
  const agg = data.sales_aggregate.aggregate;
  return {
    count: agg?.count ?? 0,
    sum: str(agg?.sum?.total ?? null) ?? "0",
    tax: str(agg?.sum?.tax_amount ?? null) ?? "0",
  };
}

const EXPORT_SALES = `query ExportSales($owner: uuid!, $from: timestamptz!, $to: timestamptz!, $limit: Int!) {
  sales(
    where: { owner_user_id: { _eq: $owner }, occurred_at: { _gte: $from, _lt: $to } }
    order_by: [{ occurred_at: asc }, { seq: asc }]
    limit: $limit
  ) { ${FULL_SALE} }
}`;

/** Every sale in a period, oldest first, with lines and payments. For CSV export. */
export async function listSalesForExport(
  db: NhostClient,
  ownerUserId: string,
  fromIso: string,
  toIso: string,
  limit: number,
): Promise<SaleRecord[]> {
  const data = await db.request<{ sales: SaleRow[] }>(EXPORT_SALES, {
    owner: ownerUserId,
    from: fromIso,
    to: toIso,
    limit,
  });
  return data.sales.map(toSale);
}

export type ExportPaymentRecord = PaymentRecord & {
  saleSeq: number;
  saleCurrency: string;
  saleTotal: string;
};

const EXPORT_PAYMENTS = `query ExportPayments($owner: uuid!, $from: timestamptz!, $to: timestamptz!, $limit: Int!) {
  payments(
    where: { owner_user_id: { _eq: $owner }, created_at: { _gte: $from, _lt: $to } }
    order_by: { created_at: asc }
    limit: $limit
  ) { ${PAYMENT_FIELDS} sale { seq currency total } }
}`;

/** Every on-chain payment recorded in a period (by when it was recorded), oldest first. */
export async function listPaymentsForExport(
  db: NhostClient,
  ownerUserId: string,
  fromIso: string,
  toIso: string,
  limit: number,
): Promise<ExportPaymentRecord[]> {
  type Row = PaymentRow & { sale: { seq: number; currency: string; total: Num } };
  const data = await db.request<{ payments: Row[] }>(EXPORT_PAYMENTS, {
    owner: ownerUserId,
    from: fromIso,
    to: toIso,
    limit,
  });
  return data.payments.map((r) => ({
    ...toPayment(r),
    saleSeq: r.sale.seq,
    saleCurrency: r.sale.currency,
    saleTotal: String(r.sale.total),
  }));
}

export type SyncRequestRecord = PaymentRequestRecord & {
  sale: { id: string; ownerUserId: string; seq: number; currency: string; status: SaleStatus };
  /** Signatures already recorded against this request. */
  knownSignatures: string[];
};

const TO_SYNC = `query RequestsToSync($since: timestamptz!, $limit: Int!) {
  payment_requests(
    where: { created_at: { _gte: $since } }
    order_by: { created_at: desc }
    limit: $limit
  ) {
    ${REQUEST_FIELDS}
    sale { id owner_user_id seq currency status }
    payments { signature }
  }
}`;

/** Requests created since `since` (the settlement window), newest first. For the cron. */
export async function listRequestsToSync(
  db: NhostClient,
  sinceIso: string,
  limit: number,
): Promise<SyncRequestRecord[]> {
  type Row = RequestRow & {
    sale: { id: string; owner_user_id: string; seq: number; currency: string; status: SaleStatus };
    payments: { signature: string }[];
  };
  const data = await db.request<{ payment_requests: Row[] }>(TO_SYNC, {
    since: sinceIso,
    limit,
  });
  return data.payment_requests.map((r) => ({
    ...toRequest(r),
    sale: {
      id: r.sale.id,
      ownerUserId: r.sale.owner_user_id,
      seq: r.sale.seq,
      currency: r.sale.currency,
      status: r.sale.status,
    },
    knownSignatures: r.payments.map((p) => p.signature),
  }));
}

const AMOUNT_MATCH = `query AmountMatch($owner: uuid!, $recipient: String!, $asset: String!, $amount: numeric!, $since: timestamptz!, $keys: [String!]!, $signature: String!) {
  candidates: payment_requests(
    where: {
      recipient_wallet: { _eq: $recipient }
      asset: { _eq: $asset }
      amount_base_units: { _eq: $amount }
      created_at: { _gte: $since }
      pay_token: { _is_null: true }
      sale: { owner_user_id: { _eq: $owner }, status: { _in: ["awaiting_payment", "expired"] } }
    }
    limit: 2
  ) { id }
  referenced: payment_requests(where: { reference: { _in: $keys } }, limit: 1) { id }
  recorded: payments(where: { signature: { _eq: $signature } }, limit: 1) { id }
}`;

/**
 * For a transfer that carries no reference (services/settlement.ts, amount matching): the
 * merchant's unpaid requests asking for exactly this amount since `since`, whether any of the
 * transaction's keys is some request's reference (then it belongs to that one), and whether the
 * signature is already recorded anywhere. The candidates are owner-scoped; the two existence
 * checks are global on purpose and return no data.
 */
export async function amountMatch(
  db: NhostClient,
  input: {
    ownerUserId: string;
    recipientWallet: string;
    asset: PayAsset;
    amountBaseUnits: bigint;
    sinceIso: string;
    accountKeys: string[];
    signature: string;
  },
): Promise<{ candidateIds: string[]; referenced: boolean; recorded: boolean }> {
  const data = await db.request<{
    candidates: { id: string }[];
    referenced: { id: string }[];
    recorded: { id: string }[];
  }>(AMOUNT_MATCH, {
    owner: input.ownerUserId,
    recipient: input.recipientWallet,
    asset: input.asset,
    amount: input.amountBaseUnits.toString(),
    since: input.sinceIso,
    keys: input.accountKeys,
    signature: input.signature,
  });
  return {
    candidateIds: data.candidates.map((c) => c.id),
    referenced: data.referenced.length > 0,
    recorded: data.recorded.length > 0,
  };
}

// ── Transactional functions ───────────────────────────────────────────────────────────────

export type SaleLineWrite = {
  productId: string | null;
  name: string;
  sku: string | null;
  unitPrice: string;
  qty: number;
  lineTotal: string;
};

const linesJson = (lines: SaleLineWrite[]) =>
  lines.map((l) => ({
    product_id: l.productId,
    name: l.name,
    sku: l.sku,
    unit_price: l.unitPrice,
    qty: l.qty,
    line_total: l.lineTotal,
  }));

export type PaymentRequestWrite = {
  asset: PayAsset;
  mint: string | null;
  decimals: number;
  amountBaseUnits: bigint;
  reference: string;
  recipientWallet: string;
  network: string;
  price: string;
  priceAt: string;
  atPar: boolean;
  expiresAt: string;
  payWith: PayWithRecord | null;
};

const requestJson = (r: PaymentRequestWrite) => ({
  asset: r.asset,
  mint: r.mint,
  decimals: r.decimals,
  amount_base_units: r.amountBaseUnits.toString(),
  reference: r.reference,
  recipient_wallet: r.recipientWallet,
  network: r.network,
  price: r.price,
  price_at: r.priceAt,
  at_par: r.atPar,
  expires_at: r.expiresAt,
  pay_token: r.payWith?.token ?? null,
  pay_mint: r.payWith?.mint ?? null,
  pay_decimals: r.payWith?.decimals ?? null,
  pay_estimate_base_units: r.payWith?.estimateBaseUnits.toString() ?? null,
  pay_price_usd: r.payWith?.priceUsd ?? null,
  pay_price_at: r.payWith?.priceAt ?? null,
});

/** The tax a new sale charges, computed by the Worker from the merchant's saved settings. */
export type SaleTaxWrite = {
  name: string;
  rate: string;
  inclusive: boolean;
  amount: string;
  registrationNo: string | null;
};

const taxJson = (t: SaleTaxWrite | null) =>
  t && {
    name: t.name,
    rate: t.rate,
    inclusive: t.inclusive,
    amount: t.amount,
    registration_no: t.registrationNo,
  };

const RECORD = `mutation RecordSale($owner: uuid!, $channel: String!, $currency: String!, $total: numeric!, $note: String, $occurredAt: timestamptz, $lines: jsonb!, $tax: jsonb) {
  record_sale(args: { p_owner_user_id: $owner, p_channel: $channel, p_currency: $currency, p_total: $total, p_note: $note, p_occurred_at: $occurredAt, p_lines: $lines, p_tax: $tax }) { id }
}`;

export async function recordSale(
  db: NhostClient,
  input: {
    ownerUserId: string;
    channel: SaleChannel;
    currency: string;
    /** Tax included. */
    total: string;
    tax: SaleTaxWrite | null;
    note: string | null;
    occurredAt: string | null;
    lines: SaleLineWrite[];
  },
): Promise<string | null> {
  const data = await db.request<{ record_sale: { id: string }[] }>(RECORD, {
    owner: input.ownerUserId,
    channel: input.channel,
    currency: input.currency,
    total: input.total,
    note: input.note,
    occurredAt: input.occurredAt,
    lines: linesJson(input.lines),
    tax: taxJson(input.tax),
  });
  return data.record_sale[0]?.id ?? null;
}

const OPEN = `mutation OpenSale($owner: uuid!, $currency: String!, $total: numeric!, $note: String, $lines: jsonb!, $request: jsonb!, $tax: jsonb) {
  open_sale(args: { p_owner_user_id: $owner, p_currency: $currency, p_total: $total, p_note: $note, p_lines: $lines, p_request: $request, p_tax: $tax }) { id }
}`;

export async function openSale(
  db: NhostClient,
  input: {
    ownerUserId: string;
    currency: string;
    /** Tax included: what the QR charges. */
    total: string;
    tax: SaleTaxWrite | null;
    note: string | null;
    lines: SaleLineWrite[];
    request: PaymentRequestWrite;
  },
): Promise<string | null> {
  const data = await db.request<{ open_sale: { id: string }[] }>(OPEN, {
    owner: input.ownerUserId,
    currency: input.currency,
    total: input.total,
    note: input.note,
    lines: linesJson(input.lines),
    request: requestJson(input.request),
    tax: taxJson(input.tax),
  });
  return data.open_sale[0]?.id ?? null;
}

const REPLACE = `mutation ReplacePaymentRequest($owner: uuid!, $saleId: uuid!, $request: jsonb!) {
  replace_payment_request(args: { p_owner_user_id: $owner, p_sale_id: $saleId, p_request: $request }) { id }
}`;

/** null when the sale isn't the owner's or can no longer be paid. */
export async function replacePaymentRequest(
  db: NhostClient,
  ownerUserId: string,
  saleId: string,
  request: PaymentRequestWrite,
): Promise<string | null> {
  const data = await db.request<{ replace_payment_request: { id: string }[] }>(REPLACE, {
    owner: ownerUserId,
    saleId,
    request: requestJson(request),
  });
  return data.replace_payment_request[0]?.id ?? null;
}

const SETTLE = `mutation SettleSalePayment($requestId: uuid!, $signature: String!, $payer: String!, $received: numeric!, $blockTime: timestamptz, $verdict: String!, $valueCurrency: String, $valuePrice: numeric, $valueAmount: numeric, $valueAt: timestamptz, $paid: numeric) {
  settle_sale_payment(args: { p_request_id: $requestId, p_signature: $signature, p_payer: $payer, p_received_base_units: $received, p_block_time: $blockTime, p_verdict: $verdict, p_value_currency: $valueCurrency, p_value_price: $valuePrice, p_value_amount: $valueAmount, p_value_at: $valueAt, p_paid_base_units: $paid }) { id status }
}`;

export async function settleSalePayment(
  db: NhostClient,
  input: {
    requestId: string;
    signature: string;
    payer: string;
    receivedBaseUnits: bigint;
    blockTime: string | null;
    verdict: "verified" | "underpaid" | "overpaid";
    value: { currency: string; price: string; amount: string; at: string } | null;
    /** Base units of the request's swap token the customer spent (swap payments only). */
    paidBaseUnits: bigint | null;
  },
): Promise<{ id: string; status: SaleStatus } | null> {
  const data = await db.request<{ settle_sale_payment: { id: string; status: SaleStatus }[] }>(
    SETTLE,
    {
      requestId: input.requestId,
      signature: input.signature,
      payer: input.payer,
      received: input.receivedBaseUnits.toString(),
      blockTime: input.blockTime,
      verdict: input.verdict,
      valueCurrency: input.value?.currency ?? null,
      valuePrice: input.value?.price ?? null,
      valueAmount: input.value?.amount ?? null,
      valueAt: input.value?.at ?? null,
      paid: input.paidBaseUnits?.toString() ?? null,
    },
  );
  return data.settle_sale_payment[0] ?? null;
}

const EXPIRE = `mutation ExpirePaymentRequests($now: timestamptz!) {
  expire_payment_requests(args: { p_now: $now }) { id }
}`;

/** Returns how many sales expired. */
export async function expirePaymentRequests(db: NhostClient, nowIso: string): Promise<number> {
  const data = await db.request<{ expire_payment_requests: { id: string }[] }>(EXPIRE, {
    now: nowIso,
  });
  return data.expire_payment_requests.length;
}

const VOID = `mutation VoidSale($owner: uuid!, $saleId: uuid!) {
  void_sale(args: { p_owner_user_id: $owner, p_sale_id: $saleId }) { id }
}`;

/** false when the sale isn't the owner's or can't be voided. */
export async function voidSale(
  db: NhostClient,
  ownerUserId: string,
  saleId: string,
): Promise<boolean> {
  const data = await db.request<{ void_sale: { id: string }[] }>(VOID, {
    owner: ownerUserId,
    saleId,
  });
  return data.void_sale.length > 0;
}

// ── Solana Pay transaction requests (public /api/pay/:reference) ─────────────────────────────

export type PayRequestRecord = PaymentRequestRecord & {
  sale: {
    seq: number;
    status: SaleStatus;
    currency: string;
    total: string;
    businessName: string | null;
  };
};

const BY_REFERENCE = `query PayRequestByReference($reference: String!) {
  payment_requests(where: { reference: { _eq: $reference } }, limit: 1) {
    ${REQUEST_FIELDS}
    sale { seq status currency total owner { business_name } }
  }
}`;

/**
 * The request a customer's wallet is asking to pay, by its reference (32 random bytes, unguessable).
 * No owner filter: the caller is the customer's wallet, not a merchant. The service only ever
 * returns a transaction and the shop's name from it.
 */
export async function getPayRequestByReference(
  db: NhostClient,
  reference: string,
): Promise<PayRequestRecord | null> {
  type Row = RequestRow & {
    sale: {
      seq: number;
      status: SaleStatus;
      currency: string;
      total: Num;
      owner: { business_name: string | null } | null;
    };
  };
  const data = await db.request<{ payment_requests: Row[] }>(BY_REFERENCE, { reference });
  const row = data.payment_requests[0];
  if (!row) return null;
  return {
    ...toRequest(row),
    sale: {
      seq: row.sale.seq,
      status: row.sale.status,
      currency: row.sale.currency,
      total: String(row.sale.total),
      businessName: row.sale.owner?.business_name ?? null,
    },
  };
}
