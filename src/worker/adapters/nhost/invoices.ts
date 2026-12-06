// app.invoices + app.invoice_items operations (receivables and payables share one model).
// Every private operation takes the owner userId and filters by it; items are reached only through
// an owned invoice. The DB also locks items/amounts once an invoice leaves draft (triggers).
import type { InvoiceDirection, InvoiceStatus } from "@shared/domain";
import type { NhostClient } from "./client";
import { PAYMENT_FIELDS, type PaymentRecord, type PaymentRow, toPayment } from "./payments";

export type InvoiceItemRecord = {
  id: string;
  description: string;
  quantity: string;
  unitPrice: string;
  lineTotal: string;
  sortOrder: number;
};

export type InvoiceRecord = {
  id: string;
  userId: string;
  contactId: string;
  direction: InvoiceDirection;
  invoiceNumber: string;
  externalBillRef: string | null;
  description: string | null;
  issueDate: string;
  dueDate: string;
  currency: string;
  discountPercent: string;
  taxPercent: string;
  subtotal: string;
  discountAmount: string;
  taxAmount: string;
  total: string;
  status: InvoiceStatus;
  publicToken: string | null;
  recipientWallet: string | null;
  contactSnapshot: Record<string, unknown> | null;
  businessSnapshot: Record<string, unknown> | null;
  issuedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Live contact name (for drafts / list views). */
  contactName: string;
  items: InvoiceItemRecord[];
  /** Only loaded by single-invoice reads (empty in lists). */
  payments: PaymentRecord[];
};

/** Columns a service may write on create/update of a draft (totals are server-computed). */
export type InvoiceDraftWrite = {
  contactId: string;
  externalBillRef: string | null;
  description: string | null;
  issueDate: string;
  dueDate: string;
  currency: string;
  discountPercent: string;
  taxPercent: string;
  subtotal: string;
  discountAmount: string;
  taxAmount: string;
  total: string;
};

export type InvoiceItemWrite = {
  description: string;
  quantity: string;
  unitPrice: string;
  lineTotal: string;
};

export type InvoiceIssueWrite = {
  publicToken: string | null;
  recipientWallet: string;
  contactSnapshot: Record<string, unknown>;
  businessSnapshot: Record<string, unknown>;
  issuedAt: string;
};

type ItemRow = {
  id: string;
  description: string;
  quantity: string | number;
  unit_price: string | number;
  line_total: string | number;
  sort_order: number;
};

type InvoiceRow = {
  id: string;
  user_id: string;
  contact_id: string;
  direction: InvoiceDirection;
  invoice_number: string;
  external_bill_ref: string | null;
  description: string | null;
  issue_date: string;
  due_date: string;
  currency: string;
  discount_percent: string | number;
  tax_percent: string | number;
  subtotal: string | number;
  discount_amount: string | number;
  tax_amount: string | number;
  total: string | number;
  status: InvoiceStatus;
  public_token: string | null;
  recipient_wallet: string | null;
  contact_snapshot: Record<string, unknown> | null;
  business_snapshot: Record<string, unknown> | null;
  issued_at: string | null;
  created_at: string;
  updated_at: string;
  contact: { name: string } | null;
  items?: ItemRow[];
  payments?: PaymentRow[];
};

const BASE_FIELDS = `id user_id contact_id direction invoice_number external_bill_ref description
  issue_date due_date currency discount_percent tax_percent subtotal discount_amount tax_amount total
  status public_token recipient_wallet contact_snapshot business_snapshot issued_at created_at updated_at
  contact { name }`;
const FULL_FIELDS = `${BASE_FIELDS}
  items(order_by: { sort_order: asc }) { id description quantity unit_price line_total sort_order }
  payments(order_by: { settlement_time: desc }) { ${PAYMENT_FIELDS} }`;

/**
 * Hasura serialises Postgres `numeric` as a JSON string by default (HASURA_GRAPHQL_STRINGIFY_NUMERIC_TYPES
 * on Nhost). Refuse a JS number rather than silently losing precision.
 */
function num(v: string | number): string {
  if (typeof v !== "string") throw new Error("numeric column arrived as a JSON number");
  return v;
}

function toItem(r: ItemRow): InvoiceItemRecord {
  return {
    id: r.id,
    description: r.description,
    quantity: num(r.quantity),
    unitPrice: num(r.unit_price),
    lineTotal: num(r.line_total),
    sortOrder: r.sort_order,
  };
}

function toInvoice(r: InvoiceRow): InvoiceRecord {
  return {
    id: r.id,
    userId: r.user_id,
    contactId: r.contact_id,
    direction: r.direction,
    invoiceNumber: r.invoice_number,
    externalBillRef: r.external_bill_ref,
    description: r.description,
    issueDate: r.issue_date,
    dueDate: r.due_date,
    currency: r.currency,
    discountPercent: num(r.discount_percent),
    taxPercent: num(r.tax_percent),
    subtotal: num(r.subtotal),
    discountAmount: num(r.discount_amount),
    taxAmount: num(r.tax_amount),
    total: num(r.total),
    status: r.status,
    publicToken: r.public_token,
    recipientWallet: r.recipient_wallet,
    contactSnapshot: r.contact_snapshot,
    businessSnapshot: r.business_snapshot,
    issuedAt: r.issued_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    contactName: r.contact?.name ?? "",
    items: (r.items ?? []).map(toItem),
    payments: (r.payments ?? []).map(toPayment),
  };
}

const draftRow = (w: InvoiceDraftWrite) => ({
  contact_id: w.contactId,
  external_bill_ref: w.externalBillRef,
  description: w.description,
  issue_date: w.issueDate,
  due_date: w.dueDate,
  currency: w.currency,
  discount_percent: w.discountPercent,
  tax_percent: w.taxPercent,
  subtotal: w.subtotal,
  discount_amount: w.discountAmount,
  tax_amount: w.taxAmount,
  total: w.total,
});

const itemRows = (items: readonly InvoiceItemWrite[]) =>
  items.map((it, i) => ({
    description: it.description,
    quantity: it.quantity,
    unit_price: it.unitPrice,
    line_total: it.lineTotal,
    sort_order: i,
  }));

const LIST = `query ListInvoices($userId: uuid!, $direction: String!) {
  invoices(where: { user_id: { _eq: $userId }, direction: { _eq: $direction } }, order_by: { created_at: desc }) { ${BASE_FIELDS} }
}`;
const GET = `query GetInvoice($userId: uuid!, $id: uuid!) {
  invoices(where: { id: { _eq: $id }, user_id: { _eq: $userId } }, limit: 1) { ${FULL_FIELDS} }
}`;
const GET_PUBLIC = `query GetPublicInvoice($token: String!) {
  invoices(where: { public_token: { _eq: $token }, direction: { _eq: "RECEIVABLE" }, status: { _neq: "draft" } }, limit: 1) { ${FULL_FIELDS} }
}`;
const COUNT = `query CountInvoices($userId: uuid!, $direction: String!) {
  invoices_aggregate(where: { user_id: { _eq: $userId }, direction: { _eq: $direction } }) { aggregate { count } }
}`;
const INSERT = `mutation InsertInvoice($object: invoices_insert_input!) {
  insert_invoices_one(object: $object) { ${FULL_FIELDS} }
}`;
// One request = one Postgres transaction in Hasura: delete + re-insert lines and update the draft.
const UPDATE_DRAFT = `mutation UpdateDraft($userId: uuid!, $id: uuid!, $set: invoices_set_input!, $items: [invoice_items_insert_input!]!, $replaceItems: Boolean!) {
  delete_invoice_items(where: { invoice_id: { _eq: $id }, invoice: { user_id: { _eq: $userId }, status: { _eq: "draft" } } }) @include(if: $replaceItems) { affected_rows }
  insert_invoice_items(objects: $items) @include(if: $replaceItems) { affected_rows }
  update_invoices(where: { id: { _eq: $id }, user_id: { _eq: $userId }, status: { _eq: "draft" } }, _set: $set) { returning { ${FULL_FIELDS} } }
}`;
const SET_STATUS = `mutation SetInvoiceStatus($userId: uuid!, $id: uuid!, $from: [String!]!, $set: invoices_set_input!) {
  update_invoices(where: { id: { _eq: $id }, user_id: { _eq: $userId }, status: { _in: $from } }, _set: $set) { returning { ${FULL_FIELDS} } }
}`;
const DELETE_DRAFT = `mutation DeleteDraft($userId: uuid!, $id: uuid!) {
  delete_invoices(where: { id: { _eq: $id }, user_id: { _eq: $userId }, status: { _eq: "draft" } }) { affected_rows }
}`;

export async function listInvoices(
  db: NhostClient,
  userId: string,
  direction: InvoiceDirection,
): Promise<InvoiceRecord[]> {
  const data = await db.request<{ invoices: InvoiceRow[] }>(LIST, { userId, direction });
  return data.invoices.map(toInvoice);
}

export async function getInvoice(
  db: NhostClient,
  userId: string,
  id: string,
): Promise<InvoiceRecord | null> {
  const data = await db.request<{ invoices: InvoiceRow[] }>(GET, { userId, id });
  const row = data.invoices[0];
  return row ? toInvoice(row) : null;
}

/** Public lookup by opaque token: issued receivables only. Callers must return a minimal DTO. */
export async function getInvoiceByPublicToken(
  db: NhostClient,
  token: string,
): Promise<InvoiceRecord | null> {
  const data = await db.request<{ invoices: InvoiceRow[] }>(GET_PUBLIC, { token });
  const row = data.invoices[0];
  return row ? toInvoice(row) : null;
}

export async function countInvoices(
  db: NhostClient,
  userId: string,
  direction: InvoiceDirection,
): Promise<number> {
  const data = await db.request<{ invoices_aggregate: { aggregate: { count: number } } }>(COUNT, {
    userId,
    direction,
  });
  return data.invoices_aggregate.aggregate.count;
}

export async function insertInvoice(
  db: NhostClient,
  userId: string,
  values: InvoiceDraftWrite & { direction: InvoiceDirection; invoiceNumber: string },
  items: readonly InvoiceItemWrite[],
): Promise<InvoiceRecord> {
  const data = await db.request<{ insert_invoices_one: InvoiceRow }>(INSERT, {
    object: {
      ...draftRow(values),
      user_id: userId,
      direction: values.direction,
      invoice_number: values.invoiceNumber,
      status: "draft",
      items: { data: itemRows(items) },
    },
  });
  return toInvoice(data.insert_invoices_one);
}

/**
 * Updates a draft owned by `userId`. When `items` is given, all lines are replaced in the same
 * transaction. Returns null when no owned draft matched. The caller must have verified ownership
 * (the item insert can't carry a where clause; the DB trigger still rejects non-draft parents).
 */
export async function updateDraft(
  db: NhostClient,
  userId: string,
  id: string,
  values: InvoiceDraftWrite,
  items: readonly InvoiceItemWrite[] | undefined,
): Promise<InvoiceRecord | null> {
  const data = await db.request<{ update_invoices: { returning: InvoiceRow[] } }>(UPDATE_DRAFT, {
    userId,
    id,
    set: draftRow(values),
    items: items ? itemRows(items).map((r) => ({ ...r, invoice_id: id })) : [],
    replaceItems: items !== undefined,
  });
  const row = data.update_invoices.returning[0];
  return row ? toInvoice(row) : null;
}

/** draft → open, freezing the recipient and snapshots. Null when no owned draft matched. */
export async function markIssued(
  db: NhostClient,
  userId: string,
  id: string,
  values: InvoiceIssueWrite,
): Promise<InvoiceRecord | null> {
  const data = await db.request<{ update_invoices: { returning: InvoiceRow[] } }>(SET_STATUS, {
    userId,
    id,
    from: ["draft"],
    set: {
      status: "open",
      public_token: values.publicToken,
      recipient_wallet: values.recipientWallet,
      contact_snapshot: values.contactSnapshot,
      business_snapshot: values.businessSnapshot,
      issued_at: values.issuedAt,
    },
  });
  const row = data.update_invoices.returning[0];
  return row ? toInvoice(row) : null;
}

/** open → void. Drafts are deleted instead; paid/pending/review can't be voided. */
export async function markVoid(
  db: NhostClient,
  userId: string,
  id: string,
): Promise<InvoiceRecord | null> {
  const data = await db.request<{ update_invoices: { returning: InvoiceRow[] } }>(SET_STATUS, {
    userId,
    id,
    from: ["open"],
    set: { status: "void" },
  });
  const row = data.update_invoices.returning[0];
  return row ? toInvoice(row) : null;
}

export async function deleteDraft(db: NhostClient, userId: string, id: string): Promise<boolean> {
  const data = await db.request<{ delete_invoices: { affected_rows: number } }>(DELETE_DRAFT, {
    userId,
    id,
  });
  return data.delete_invoices.affected_rows > 0;
}
