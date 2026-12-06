// Invoices (RECEIVABLE) and bills (PAYABLE): one model, two directions. Totals are always
// recomputed here from the line items. Drafts are editable; issuing freezes amounts, the USDC
// recipient wallet and the contact/business snapshots (the DB enforces the freeze too).
import type { InvoiceDirection } from "@shared/domain";
import { computeInvoiceTotals } from "@shared/money/invoice";
import { usdcBaseUnitsToDecimalString } from "@shared/money/usdc";
import type {
  BusinessSnapshot,
  createInvoiceInput,
  InvoiceContactSnapshot,
  InvoiceDto,
  InvoiceSummaryDto,
  PublicInvoiceDto,
  updateInvoiceInput,
} from "@shared/schemas/invoice";
import type { PaymentDto, QuoteDto } from "@shared/schemas/payment";
import type { z } from "zod";
import { type NhostClient, NhostError } from "../adapters/nhost/client";
import {
  countInvoices,
  deleteDraft,
  getInvoice,
  getInvoiceByPublicToken,
  type InvoiceDraftWrite,
  type InvoiceItemWrite,
  type InvoiceRecord,
  insertInvoice,
  listInvoices,
  markIssued,
  markVoid,
  updateDraft,
} from "../adapters/nhost/invoices";
import type { PaymentRecord } from "../adapters/nhost/payments";
import { bytesToBase64 } from "../adapters/solana/transfer";
import { AppError } from "../middleware/errors";
import { getOwnContact } from "./contacts";
import { dbUnavailable, withDb } from "./db";
import { assertSupportedFiat, type MarketDeps } from "./market";
import { loadOwnProfile, toBillingDetails } from "./profile";
import { createQuote, type QuoteDeps } from "./quote";
import { explorerUrl } from "./solana-tx";

export type InvoiceDeps = { db: NhostClient; market: MarketDeps; now?: () => Date };

type ItemInput = { description: string; quantity: string; unitPrice: string };

const notFound = () => new AppError(404, "not_found", "Invoice not found");
const label = (d: InvoiceDirection) => (d === "RECEIVABLE" ? "invoice" : "bill");

// ── DTOs ────────────────────────────────────────────────────────────────────────────────────

function contactName(r: InvoiceRecord): string {
  const snap = r.contactSnapshot as Partial<InvoiceContactSnapshot> | null;
  return (r.status !== "draft" && typeof snap?.name === "string" && snap.name) || r.contactName;
}

export function toSummaryDto(r: InvoiceRecord): InvoiceSummaryDto {
  return {
    id: r.id,
    direction: r.direction,
    invoiceNumber: r.invoiceNumber,
    externalBillRef: r.externalBillRef,
    contactId: r.contactId,
    contactName: contactName(r),
    issueDate: r.issueDate,
    dueDate: r.dueDate,
    currency: r.currency,
    total: r.total,
    status: r.status,
    createdAt: r.createdAt,
  };
}

export function toInvoiceDto(r: InvoiceRecord): InvoiceDto {
  return {
    ...toSummaryDto(r),
    description: r.description,
    discountPercent: r.discountPercent,
    taxPercent: r.taxPercent,
    subtotal: r.subtotal,
    discountAmount: r.discountAmount,
    taxAmount: r.taxAmount,
    items: r.items.map(({ id, description, quantity, unitPrice, lineTotal }) => ({
      id,
      description,
      quantity,
      unitPrice,
      lineTotal,
    })),
    publicPath: r.publicToken ? `/checkout/${r.publicToken}` : null,
    recipientWallet: r.recipientWallet,
    contactSnapshot: r.contactSnapshot as InvoiceContactSnapshot | null,
    issuedAt: r.issuedAt,
    updatedAt: r.updatedAt,
    payments: r.payments.map(toPaymentDto),
  };
}

export function toPaymentDto(p: PaymentRecord): PaymentDto {
  return {
    id: p.id,
    type: p.type,
    status: p.status,
    reviewReason: p.reviewReason,
    signature: p.signature,
    explorerUrl: explorerUrl(p.signature, p.network),
    sender: p.sender,
    recipient: p.recipient,
    usdcAmount: usdcBaseUnitsToDecimalString(BigInt(p.tokenAmountBaseUnits)),
    network: p.network,
    settledAt: p.settlementTime,
    reportingCurrency: p.reportingCurrency,
    reportingPrice: p.reportingPrice,
    reportingValue: p.reportingValue,
    valuationTimestamp: p.valuationTimestamp,
  };
}

// ── helpers ─────────────────────────────────────────────────────────────────────────────────

function totalsFor(currency: string, items: readonly ItemInput[], discount: string, tax: string) {
  try {
    return computeInvoiceTotals({ currency, items, discountPercent: discount, taxPercent: tax });
  } catch (err) {
    if (err instanceof RangeError) throw new AppError(400, "invalid_request", err.message);
    throw err;
  }
}

async function assertContactFits(
  deps: InvoiceDeps,
  userId: string,
  contactId: string,
  direction: InvoiceDirection,
) {
  const contact = await getOwnContact(deps, userId, contactId).catch((err: unknown) => {
    if (err instanceof AppError && err.status === 404) {
      throw new AppError(400, "invalid_request", "Choose one of your contacts");
    }
    throw err;
  });
  const need = direction === "RECEIVABLE" ? "customer" : "supplier";
  if (contact.roles !== need && contact.roles !== "both") {
    throw new AppError(400, "invalid_request", `That contact isn't marked as a ${need}`);
  }
  return contact;
}

function draftWrite(
  v: Omit<InvoiceDraftWrite, "subtotal" | "discountAmount" | "taxAmount" | "total">,
  totals: ReturnType<typeof computeInvoiceTotals>,
): InvoiceDraftWrite {
  return {
    ...v,
    subtotal: totals.subtotal,
    discountAmount: totals.discountAmount,
    taxAmount: totals.taxAmount,
    total: totals.total,
  };
}

const itemWrites = (items: readonly ItemInput[], lineTotals: string[]): InvoiceItemWrite[] =>
  items.map((it, i) => ({ ...it, lineTotal: lineTotals[i] ?? "0" }));

const formatNumber = (d: InvoiceDirection, n: number) =>
  `${d === "RECEIVABLE" ? "INV" : "BILL"}-${String(n).padStart(4, "0")}`;

/** 32 random bytes, base64url (43 chars, 256 bits): unguessable public payment link token. */
export function newPublicToken(): string {
  return bytesToBase64(crypto.getRandomValues(new Uint8Array(32)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

async function loadOwned(deps: InvoiceDeps, userId: string, id: string) {
  const inv = await withDb(() => getInvoice(deps.db, userId, id));
  if (!inv) throw notFound();
  return inv;
}

// ── operations ──────────────────────────────────────────────────────────────────────────────

export async function listOwnInvoices(
  deps: InvoiceDeps,
  userId: string,
  direction: InvoiceDirection,
): Promise<InvoiceSummaryDto[]> {
  return (await withDb(() => listInvoices(deps.db, userId, direction))).map(toSummaryDto);
}

export async function getOwnInvoice(deps: InvoiceDeps, userId: string, id: string) {
  return toInvoiceDto(await loadOwned(deps, userId, id));
}

export async function createOwnInvoice(
  deps: InvoiceDeps,
  userId: string,
  input: z.output<typeof createInvoiceInput>,
): Promise<InvoiceDto> {
  await assertSupportedFiat(deps.market, input.currency);
  await assertContactFits(deps, userId, input.contactId, input.direction);
  const totals = totalsFor(input.currency, input.items, input.discountPercent, input.taxPercent);
  const values = draftWrite(
    {
      contactId: input.contactId,
      externalBillRef: input.externalBillRef ?? null,
      description: input.description ?? null,
      issueDate: input.issueDate,
      dueDate: input.dueDate,
      currency: input.currency,
      discountPercent: input.discountPercent,
      taxPercent: input.taxPercent,
    },
    totals,
  );
  const items = itemWrites(input.items, totals.lineTotals);

  // Sequential per-user numbering; on a concurrent collision (unique constraint), take the next.
  const start = (await withDb(() => countInvoices(deps.db, userId, input.direction))) + 1;
  for (let n = start; n < start + 5; n++) {
    const invoiceNumber = formatNumber(input.direction, n);
    try {
      const created = await insertInvoice(
        deps.db,
        userId,
        { ...values, direction: input.direction, invoiceNumber },
        items,
      );
      return toInvoiceDto(created);
    } catch (err) {
      if (err instanceof NhostError && err.codes.includes("constraint-violation")) continue;
      dbUnavailable(err);
    }
  }
  throw new AppError(409, "conflict", "Couldn't allocate an invoice number. Try again.");
}

export async function updateOwnDraft(
  deps: InvoiceDeps,
  userId: string,
  id: string,
  patch: z.output<typeof updateInvoiceInput>,
): Promise<InvoiceDto> {
  const current = await loadOwned(deps, userId, id);
  if (current.status !== "draft") {
    throw new AppError(
      409,
      "not_editable",
      `Only draft ${label(current.direction)}s can be edited`,
    );
  }
  const next = {
    contactId: patch.contactId ?? current.contactId,
    externalBillRef:
      patch.externalBillRef !== undefined ? patch.externalBillRef : current.externalBillRef,
    description: patch.description !== undefined ? patch.description : current.description,
    issueDate: patch.issueDate ?? current.issueDate,
    dueDate: patch.dueDate ?? current.dueDate,
    currency: patch.currency ?? current.currency,
    discountPercent: patch.discountPercent ?? current.discountPercent,
    taxPercent: patch.taxPercent ?? current.taxPercent,
  };
  if (next.dueDate < next.issueDate) {
    throw new AppError(400, "invalid_request", "Due date can't be before the issue date");
  }
  if (next.currency !== current.currency) await assertSupportedFiat(deps.market, next.currency);
  if (next.contactId !== current.contactId) {
    await assertContactFits(deps, userId, next.contactId, current.direction);
  }
  const items: ItemInput[] = patch.items ?? current.items;
  const totals = totalsFor(next.currency, items, next.discountPercent, next.taxPercent);
  const updated = await withDb(() =>
    updateDraft(
      deps.db,
      userId,
      id,
      draftWrite(next, totals),
      patch.items ? itemWrites(patch.items, totals.lineTotals) : undefined,
    ),
  );
  if (!updated)
    throw new AppError(409, "not_editable", "This draft was issued or removed meanwhile");
  return toInvoiceDto(updated);
}

export async function issueOwnInvoice(
  deps: InvoiceDeps,
  userId: string,
  id: string,
): Promise<InvoiceDto> {
  const inv = await loadOwned(deps, userId, id);
  if (inv.status !== "draft") {
    throw new AppError(
      409,
      "invalid_status",
      `This ${label(inv.direction)} is already ${inv.status}`,
    );
  }
  if (!/[1-9]/.test(inv.total)) {
    throw new AppError(
      409,
      "zero_total",
      `A ${label(inv.direction)} with a zero total can't be issued`,
    );
  }
  const profile = await loadOwnProfile(deps.db, userId);
  const contact = await getOwnContact(deps, userId, inv.contactId);

  let recipientWallet: string;
  if (inv.direction === "RECEIVABLE") {
    if (!profile.businessName || !profile.walletAddress) {
      throw new AppError(
        409,
        "profile_incomplete",
        "Add your business name in Profile (and wait for your wallet) before issuing invoices",
      );
    }
    recipientWallet = profile.walletAddress;
  } else {
    if (!contact.walletAddress) {
      throw new AppError(
        409,
        "missing_supplier_wallet",
        "Add the supplier's Solana wallet address to the contact before issuing this bill",
      );
    }
    if (contact.walletAddress === profile.walletAddress) {
      throw new AppError(400, "invalid_request", "The supplier wallet is your own wallet");
    }
    recipientWallet = contact.walletAddress;
  }

  const billing = toBillingDetails(profile.billingDetails);
  const contactSnapshot: InvoiceContactSnapshot = {
    name: contact.name,
    email: contact.email,
    country: contact.country,
    billingAddress: contact.billingAddress,
  };
  const businessSnapshot: BusinessSnapshot = {
    businessName: profile.businessName,
    billingAddress: billing.address ?? null,
    email: billing.email ?? null,
    taxId: billing.taxId ?? null,
  };

  const issued = await withDb(() =>
    markIssued(deps.db, userId, id, {
      publicToken: inv.direction === "RECEIVABLE" ? newPublicToken() : null,
      recipientWallet,
      contactSnapshot,
      businessSnapshot,
      issuedAt: (deps.now?.() ?? new Date()).toISOString(),
    }),
  );
  if (!issued)
    throw new AppError(409, "invalid_status", "This draft was changed meanwhile. Reload.");
  return toInvoiceDto(issued);
}

export async function voidOwnInvoice(deps: InvoiceDeps, userId: string, id: string) {
  const voided = await withDb(() => markVoid(deps.db, userId, id));
  if (voided) return toInvoiceDto(voided);
  const inv = await loadOwned(deps, userId, id); // 404 for missing / other users' invoices
  throw new AppError(
    409,
    "invalid_status",
    inv.status === "draft"
      ? "Delete the draft instead of voiding it"
      : `A ${inv.status} ${label(inv.direction)} can't be voided`,
  );
}

export async function deleteOwnDraft(deps: InvoiceDeps, userId: string, id: string) {
  if (await withDb(() => deleteDraft(deps.db, userId, id))) return;
  const inv = await loadOwned(deps, userId, id);
  throw new AppError(
    409,
    "invalid_status",
    `Only drafts can be deleted; void this ${label(inv.direction)} instead`,
  );
}

// ── public ──────────────────────────────────────────────────────────────────────────────────

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export async function getPublicInvoice(
  db: NhostClient,
  network: string,
  token: string,
): Promise<PublicInvoiceDto> {
  const missing = new AppError(
    404,
    "not_found",
    "This payment link is invalid or no longer available",
  );
  if (!TOKEN_RE.test(token)) throw missing;
  const inv = await withDb(() => getInvoiceByPublicToken(db, token));
  if (!inv?.recipientWallet) throw missing;
  const business = (inv.businessSnapshot ?? {}) as Partial<BusinessSnapshot>;
  const snap = (inv.contactSnapshot ?? {}) as Partial<InvoiceContactSnapshot>;
  return {
    invoiceNumber: inv.invoiceNumber,
    status: inv.status,
    issueDate: inv.issueDate,
    dueDate: inv.dueDate,
    currency: inv.currency,
    description: inv.description,
    items: inv.items.map(({ description, quantity, unitPrice, lineTotal }) => ({
      description,
      quantity,
      unitPrice,
      lineTotal,
    })),
    discountPercent: inv.discountPercent,
    taxPercent: inv.taxPercent,
    subtotal: inv.subtotal,
    discountAmount: inv.discountAmount,
    taxAmount: inv.taxAmount,
    total: inv.total,
    business: {
      businessName: business.businessName ?? null,
      billingAddress: business.billingAddress ?? null,
      email: business.email ?? null,
      taxId: business.taxId ?? null,
    },
    billedTo: { name: snap.name ?? "" },
    recipientWallet: inv.recipientWallet,
    network,
    receipt: receiptFor(inv),
  };
}

/** The settling payment (finalized first, else one under review) for the public receipt. */
function receiptFor(inv: InvoiceRecord): PublicInvoiceDto["receipt"] {
  if (inv.status !== "paid" && inv.status !== "review") return null;
  const p =
    inv.payments.find((x) => x.status === "finalized") ??
    inv.payments.find((x) => x.status === "review");
  if (!p) return null;
  return {
    signature: p.signature,
    explorerUrl: explorerUrl(p.signature, p.network),
    usdcAmount: usdcBaseUnitsToDecimalString(BigInt(p.tokenAmountBaseUnits)),
    settledAt: p.settlementTime,
  };
}

// ── quotes ──────────────────────────────────────────────────────────────────────────────────

/** Customer paying a receivable through its public link. */
export async function quotePublicInvoice(deps: QuoteDeps, token: string): Promise<QuoteDto> {
  if (!TOKEN_RE.test(token)) throw new AppError(404, "not_found", "This payment link is invalid");
  const inv = await withDb(() => getInvoiceByPublicToken(deps.db, token));
  if (!inv) throw new AppError(404, "not_found", "This payment link is invalid");
  return createQuote(deps, inv);
}

/** Owner paying a supplier bill. */
export async function quoteOwnBill(deps: QuoteDeps, userId: string, id: string): Promise<QuoteDto> {
  const inv = await withDb(() => getInvoice(deps.db, userId, id));
  if (!inv) throw notFound();
  if (inv.direction !== "PAYABLE") {
    throw new AppError(400, "invalid_request", "Customers pay invoices through the payment link");
  }
  return createQuote(deps, inv);
}
