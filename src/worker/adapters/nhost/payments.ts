// app.quotes + app.payments operations and the atomic settlement call.
import type {
  InvoiceDirection,
  InvoiceStatus,
  PaymentStatus,
  PaymentType,
  QuoteStatus,
} from "@shared/domain";
import type { NhostClient } from "./client";

export type QuoteRecord = {
  id: string;
  invoiceId: string;
  reference: string;
  recipient: string;
  recipientAta: string;
  mint: string;
  network: string;
  tokenAmountBaseUnits: string;
  invoiceCurrency: string;
  invoiceTotal: string;
  referencePrice: string;
  usdPrice: string;
  sourceTimestamp: string;
  status: QuoteStatus;
  createdAt: string;
  expiresAt: string;
};

/** Quote plus the invoice facts verification/settlement needs (server-side only). */
export type QuoteContext = QuoteRecord & {
  invoice: {
    id: string;
    userId: string;
    direction: InvoiceDirection;
    status: InvoiceStatus;
    publicToken: string | null;
    ownerReportingCurrency: string;
    ownerWallet: string | null;
    ownerPrivyUserId: string;
  };
};

export type PaymentRecord = {
  id: string;
  userId: string;
  invoiceId: string | null;
  quoteId: string | null;
  type: PaymentType;
  signature: string;
  sender: string;
  recipient: string;
  mint: string;
  tokenAmountBaseUnits: string;
  network: string;
  status: PaymentStatus;
  reviewReason: string | null;
  settlementTime: string;
  reportingCurrency: string | null;
  reportingPrice: string | null;
  reportingValue: string | null;
  valuationTimestamp: string | null;
};

type QuoteRow = {
  id: string;
  invoice_id: string;
  reference: string;
  recipient: string;
  recipient_ata: string;
  mint: string;
  network: string;
  token_amount_base_units: string;
  invoice_currency: string;
  invoice_total: string;
  reference_price: string;
  usd_price: string;
  source_timestamp: string;
  status: QuoteStatus;
  created_at: string;
  expires_at: string;
};

type QuoteContextRow = QuoteRow & {
  invoice: {
    id: string;
    user_id: string;
    direction: InvoiceDirection;
    status: InvoiceStatus;
    public_token: string | null;
    owner: { reporting_currency: string; wallet_address: string | null; privy_user_id: string };
  };
};

export type PaymentRow = {
  id: string;
  user_id: string;
  invoice_id: string | null;
  quote_id: string | null;
  type: PaymentType;
  signature: string;
  sender: string;
  recipient: string;
  mint: string;
  token_amount_base_units: string;
  network: string;
  status: PaymentStatus;
  review_reason: string | null;
  settlement_time: string;
  reporting_currency: string | null;
  reporting_price: string | null;
  reporting_value: string | null;
  valuation_timestamp: string | null;
};

const str = (v: unknown, col: string): string => {
  if (typeof v !== "string") throw new Error(`${col} must arrive as a string`);
  return v;
};
const optStr = (v: unknown, col: string): string | null => (v === null ? null : str(v, col));

const QUOTE_FIELDS = `id invoice_id reference recipient recipient_ata mint network token_amount_base_units
  invoice_currency invoice_total reference_price usd_price source_timestamp status created_at expires_at`;
export const PAYMENT_FIELDS = `id user_id invoice_id quote_id type signature sender recipient mint
  token_amount_base_units network status review_reason settlement_time reporting_currency
  reporting_price reporting_value valuation_timestamp`;

const toQuote = (r: QuoteRow): QuoteRecord => ({
  id: r.id,
  invoiceId: r.invoice_id,
  reference: r.reference,
  recipient: r.recipient,
  recipientAta: r.recipient_ata,
  mint: r.mint,
  network: r.network,
  tokenAmountBaseUnits: str(r.token_amount_base_units, "token_amount_base_units"),
  invoiceCurrency: r.invoice_currency,
  invoiceTotal: str(r.invoice_total, "invoice_total"),
  referencePrice: str(r.reference_price, "reference_price"),
  usdPrice: str(r.usd_price, "usd_price"),
  sourceTimestamp: r.source_timestamp,
  status: r.status,
  createdAt: r.created_at,
  expiresAt: r.expires_at,
});

const toContext = (r: QuoteContextRow): QuoteContext => ({
  ...toQuote(r),
  invoice: {
    id: r.invoice.id,
    userId: r.invoice.user_id,
    direction: r.invoice.direction,
    status: r.invoice.status,
    publicToken: r.invoice.public_token,
    ownerReportingCurrency: r.invoice.owner.reporting_currency,
    ownerWallet: r.invoice.owner.wallet_address,
    ownerPrivyUserId: r.invoice.owner.privy_user_id,
  },
});

export const toPayment = (r: PaymentRow): PaymentRecord => ({
  id: r.id,
  userId: r.user_id,
  invoiceId: r.invoice_id,
  quoteId: r.quote_id,
  type: r.type,
  signature: r.signature,
  sender: r.sender,
  recipient: r.recipient,
  mint: r.mint,
  tokenAmountBaseUnits: str(r.token_amount_base_units, "token_amount_base_units"),
  network: r.network,
  status: r.status,
  reviewReason: r.review_reason,
  settlementTime: r.settlement_time,
  reportingCurrency: r.reporting_currency,
  reportingPrice: optStr(r.reporting_price, "reporting_price"),
  reportingValue: optStr(r.reporting_value, "reporting_value"),
  valuationTimestamp: r.valuation_timestamp,
});

const CONTEXT_FIELDS = `${QUOTE_FIELDS}
  invoice { id user_id direction status public_token owner { reporting_currency wallet_address privy_user_id } }`;

// Insert the new quote and supersede older active ones for the invoice, in one transaction.
const INSERT_QUOTE = `mutation InsertQuote($object: quotes_insert_input!, $invoiceId: uuid!, $reference: String!) {
  update_quotes(where: { invoice_id: { _eq: $invoiceId }, status: { _eq: "active" }, reference: { _neq: $reference } }, _set: { status: "superseded" }) { affected_rows }
  insert_quotes_one(object: $object) { ${QUOTE_FIELDS} }
}`;
const GET_BY_REFERENCE = `query GetQuoteByReference($reference: String!) {
  quotes(where: { reference: { _eq: $reference } }, limit: 1) { ${CONTEXT_FIELDS} }
}`;
const RECONCILABLE = `query ReconcilableQuotes($since: timestamptz!, $limit: Int!) {
  quotes(
    where: { created_at: { _gte: $since }, status: { _in: ["active", "superseded"] }, invoice: { status: { _in: ["open", "pending"] } } }
    order_by: { created_at: desc }, limit: $limit
  ) { ${CONTEXT_FIELDS} }
}`;
const PAYMENTS_BY_QUOTE = `query PaymentsByQuote($quoteId: uuid!) {
  payments(where: { quote_id: { _eq: $quoteId } }, order_by: { settlement_time: desc }) { ${PAYMENT_FIELDS} }
}`;
const SETTLE = `mutation SettlePayment($args: settle_payment_args!) {
  settle_payment(args: $args) { ${PAYMENT_FIELDS} }
}`;
const INSERT_TRANSFER = `mutation InsertExternalTransfer($object: payments_insert_input!) {
  insert_payments_one(object: $object, on_conflict: { constraint: payments_signature_key, update_columns: [] }) { id }
}`;

export async function insertQuote(
  db: NhostClient,
  q: Omit<QuoteRecord, "id" | "status" | "createdAt">,
): Promise<QuoteRecord> {
  const data = await db.request<{ insert_quotes_one: QuoteRow }>(INSERT_QUOTE, {
    invoiceId: q.invoiceId,
    reference: q.reference,
    object: {
      invoice_id: q.invoiceId,
      reference: q.reference,
      recipient: q.recipient,
      recipient_ata: q.recipientAta,
      mint: q.mint,
      network: q.network,
      token_amount_base_units: q.tokenAmountBaseUnits,
      invoice_currency: q.invoiceCurrency,
      invoice_total: q.invoiceTotal,
      reference_price: q.referencePrice,
      usd_price: q.usdPrice,
      source_timestamp: q.sourceTimestamp,
      expires_at: q.expiresAt,
      status: "active",
    },
  });
  return toQuote(data.insert_quotes_one);
}

export async function getQuoteByReference(
  db: NhostClient,
  reference: string,
): Promise<QuoteContext | null> {
  const data = await db.request<{ quotes: QuoteContextRow[] }>(GET_BY_REFERENCE, { reference });
  const row = data.quotes[0];
  return row ? toContext(row) : null;
}

export async function listReconcilableQuotes(
  db: NhostClient,
  since: Date,
  limit: number,
): Promise<QuoteContext[]> {
  const data = await db.request<{ quotes: QuoteContextRow[] }>(RECONCILABLE, {
    since: since.toISOString(),
    limit,
  });
  return data.quotes.map(toContext);
}

export async function paymentsByQuote(db: NhostClient, quoteId: string): Promise<PaymentRecord[]> {
  const data = await db.request<{ payments: PaymentRow[] }>(PAYMENTS_BY_QUOTE, { quoteId });
  return data.payments.map(toPayment);
}

export type SettleArgs = {
  quoteId: string;
  signature: string;
  sender: string;
  receivedBaseUnits: string;
  blockTime: string;
  verdict: "verified" | "underpaid" | "overpaid";
  reportingCurrency: string | null;
  reportingPrice: string | null;
  reportingValue: string | null;
  valuationTimestamp: string | null;
};

/** Calls app.settle_payment (one Postgres transaction, idempotent per signature). */
export async function settlePayment(db: NhostClient, a: SettleArgs): Promise<PaymentRecord> {
  const data = await db.request<{ settle_payment: PaymentRow[] }>(SETTLE, {
    args: {
      p_quote_id: a.quoteId,
      p_signature: a.signature,
      p_sender: a.sender,
      p_received_base_units: a.receivedBaseUnits,
      p_block_time: a.blockTime,
      p_verdict: a.verdict,
      p_reporting_currency: a.reportingCurrency,
      p_reporting_price: a.reportingPrice,
      p_reporting_value: a.reportingValue,
      p_valuation_timestamp: a.valuationTimestamp,
    },
  });
  const row = data.settle_payment[0];
  if (!row) throw new Error("settle_payment returned no row");
  return toPayment(row);
}

/** Wallet-to-wallet transfer: recorded for history, never business income/expense. Idempotent. */
export async function recordExternalTransfer(
  db: NhostClient,
  userId: string,
  t: {
    signature: string;
    sender: string;
    recipient: string;
    mint: string;
    baseUnits: string;
    network: string;
    blockTime: string;
  },
): Promise<void> {
  await db.request(INSERT_TRANSFER, {
    object: {
      user_id: userId,
      type: "EXTERNAL_TRANSFER",
      signature: t.signature,
      sender: t.sender,
      recipient: t.recipient,
      mint: t.mint,
      token_amount_base_units: t.baseUnits,
      network: t.network,
      status: "finalized",
      settlement_time: t.blockTime,
    },
  });
}
