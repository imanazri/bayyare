import type { InvoiceDirection } from "@shared/domain";
import { computeInvoiceTotals, type InvoiceTotals } from "@shared/money";
import {
  type CreateInvoiceInput,
  createInvoiceInput,
  type InvoiceDto,
  updateInvoiceInput,
} from "@shared/schemas/invoice";
import { Button } from "@web/components/ui/Button";
import { Card } from "@web/components/ui/Card";
import { CurrencySelect } from "@web/components/ui/CurrencySelect";
import { Select, TextArea, TextField } from "@web/components/ui/Field";
import { errorMessage, issuesToFieldErrors } from "@web/components/ui/form-errors";
import { formatFiat, localIsoDate } from "@web/components/ui/format";
import { useContacts } from "@web/features/contacts/useContacts";
import { useProfile } from "@web/features/profile/useProfile";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { DIRECTION } from "./direction";
import { formatPercent, formatQuantity, TotalsTable } from "./InvoiceAmounts";
import { useCreateInvoice, useUpdateInvoice } from "./useInvoices";

type Row = { key: number; description: string; quantity: string; unitPrice: string };

let rowSeq = 0;
const newRow = (init?: Partial<Omit<Row, "key">>): Row => ({
  key: ++rowSeq,
  description: init?.description ?? "",
  quantity: init?.quantity ?? "1",
  unitPrice: init?.unitPrice ?? "",
});

/** One form for invoices and bills. Without `invoice` it creates a draft; with one it edits it. */
export function InvoiceForm({
  direction,
  invoice,
  initialContactId,
}: {
  direction: InvoiceDirection;
  invoice?: InvoiceDto;
  initialContactId?: string | null;
}) {
  const cfg = DIRECTION[direction];
  const navigate = useNavigate();
  const contacts = useContacts(cfg.contactRole);
  const profile = useProfile();
  const create = useCreateInvoice();
  const update = useUpdateInvoice(invoice?.id ?? "");
  const save = invoice ? update : create;

  const [contactId, setContactId] = useState(invoice?.contactId ?? initialContactId ?? "");
  const [externalBillRef, setExternalBillRef] = useState(invoice?.externalBillRef ?? "");
  const [description, setDescription] = useState(invoice?.description ?? "");
  const [issueDate, setIssueDate] = useState(invoice?.issueDate ?? localIsoDate());
  const [dueDate, setDueDate] = useState(invoice?.dueDate ?? localIsoDate(14));
  // Until the user picks one, currency follows the contact's preference, else the reporting currency.
  const [pickedCurrency, setPickedCurrency] = useState<string | null>(invoice?.currency ?? null);
  const [discountPercent, setDiscountPercent] = useState(
    invoice ? formatPercent(invoice.discountPercent) : "0",
  );
  const [taxPercent, setTaxPercent] = useState(invoice ? formatPercent(invoice.taxPercent) : "0");
  const [rows, setRows] = useState<Row[]>(() =>
    invoice && invoice.items.length > 0
      ? invoice.items.map((i) =>
          newRow({
            description: i.description,
            quantity: formatQuantity(i.quantity),
            unitPrice: i.unitPrice,
          }),
        )
      : [newRow()],
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  const contactList = contacts.data?.contacts ?? [];
  const selectedContact = contactList.find((c) => c.id === contactId);
  const currency =
    pickedCurrency ?? selectedContact?.preferredCurrency ?? profile.data?.reportingCurrency ?? "";

  const items = rows.map(({ description, quantity, unitPrice }) => ({
    description,
    quantity: quantity.trim(),
    unitPrice: unitPrice.trim(),
  }));
  const discount = discountPercent.trim() || "0";
  const tax = taxPercent.trim() || "0";

  let preview: InvoiceTotals | null = null;
  try {
    preview = currency
      ? computeInvoiceTotals({ currency, items, discountPercent: discount, taxPercent: tax })
      : null;
  } catch {
    preview = null; // incomplete input: show "—"
  }

  function updateRow(key: number, patch: Partial<Omit<Row, "key">>) {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const fields = {
      contactId,
      externalBillRef: direction === "PAYABLE" ? externalBillRef : undefined,
      description,
      issueDate,
      dueDate,
      currency,
      discountPercent: discount,
      taxPercent: tax,
      items,
    };
    const parsed = invoice
      ? updateInvoiceInput.safeParse(fields)
      : createInvoiceInput.safeParse({ direction, ...fields });
    if (!parsed.success) {
      setErrors(issuesToFieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    const onSuccess = (saved: InvoiceDto) =>
      navigate(`${cfg.base}/${saved.id}`, { replace: Boolean(invoice) });
    if (invoice) update.mutate(fields, { onSuccess });
    else create.mutate({ direction, ...fields } satisfies CreateInvoiceInput, { onSuccess });
  }

  const newContactHref = `/contacts/new?role=${cfg.contactRole}&returnTo=${encodeURIComponent(
    invoice ? `${cfg.base}/${invoice.id}/edit` : `${cfg.base}/new`,
  )}`;
  const errorCount = Object.keys(errors).length;

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <Card className="flex flex-col gap-3">
        <Select
          label={cfg.contactLabel}
          value={contactId}
          onChange={setContactId}
          error={
            errors.contactId
              ? `Choose a ${cfg.contactRole}`
              : contacts.isError
                ? `Couldn't load ${cfg.contactRole}s: ${errorMessage(contacts.error)}`
                : undefined
          }
          disabled={contacts.isPending}
        >
          <option value="">
            {contacts.isPending
              ? "Loading…"
              : contactList.length === 0
                ? `No ${cfg.contactRole}s yet`
                : `Choose a ${cfg.contactRole}`}
          </option>
          {contactList.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-3">
          <Link
            to={newContactHref}
            className="flex min-h-11 items-center font-medium text-sm underline focus-visible:outline-2 focus-visible:outline-neutral-900"
          >
            + New {cfg.contactRole}
          </Link>
          {contacts.isError && (
            <button
              type="button"
              onClick={() => void contacts.refetch()}
              className="min-h-11 text-sm underline"
            >
              Retry
            </button>
          )}
        </div>
        {direction === "PAYABLE" && selectedContact && !selectedContact.walletAddress && (
          <p className="text-amber-800 text-xs">
            This supplier has no wallet address yet. You'll need one before issuing the bill.{" "}
            <Link to={`/contacts/${selectedContact.id}`} className="underline">
              Add it
            </Link>
          </p>
        )}
        {direction === "PAYABLE" && (
          <TextField
            label="Supplier bill number (optional)"
            value={externalBillRef}
            onChange={setExternalBillRef}
            error={errors.externalBillRef}
            autoComplete="off"
          />
        )}
        <TextArea
          label="Description (optional)"
          value={description}
          onChange={setDescription}
          error={errors.description}
        />
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label="Issue date"
            type="date"
            value={issueDate}
            onChange={setIssueDate}
            error={errors.issueDate}
            required
          />
          <TextField
            label="Due date"
            type="date"
            value={dueDate}
            onChange={setDueDate}
            error={errors.dueDate}
            min={issueDate || undefined}
            required
          />
        </div>
        <CurrencySelect
          label={`${cfg.Noun} currency`}
          value={currency}
          onChange={setPickedCurrency}
          error={errors.currency}
          hint="Payment still settles in USDC at a quote made when it's paid."
        />
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="font-semibold">Line items</h2>
        {errors.items && (
          <p className="text-red-700 text-xs" role="alert">
            {errors.items}
          </p>
        )}
        <ol className="flex flex-col gap-4">
          {rows.map((row, i) => (
            <li key={row.key} className="flex flex-col gap-2 border-neutral-100 border-b pb-4">
              <TextField
                label={`Item ${i + 1} description`}
                value={row.description}
                onChange={(v) => updateRow(row.key, { description: v })}
                error={errors[`items.${i}.description`]}
              />
              <div className="grid grid-cols-[5rem_1fr] gap-2">
                <TextField
                  label="Qty"
                  inputMode="decimal"
                  value={row.quantity}
                  onChange={(v) => updateRow(row.key, { quantity: v })}
                  error={errors[`items.${i}.quantity`]}
                  inputClassName="tabular-nums"
                />
                <TextField
                  label={`Unit price${currency ? ` (${currency.toUpperCase()})` : ""}`}
                  inputMode="decimal"
                  placeholder="0.00"
                  value={row.unitPrice}
                  onChange={(v) => updateRow(row.key, { unitPrice: v })}
                  error={errors[`items.${i}.unitPrice`]}
                  inputClassName="tabular-nums"
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="text-neutral-500 tabular-nums">
                  Line total:{" "}
                  {preview?.lineTotals[i] && currency
                    ? formatFiat(preview.lineTotals[i], currency)
                    : "—"}
                </span>
                {rows.length > 1 && (
                  <Button
                    variant="ghost"
                    onClick={() => setRows((prev) => prev.filter((r) => r.key !== row.key))}
                    aria-label={`Remove item ${i + 1}`}
                  >
                    Remove
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ol>
        <Button
          variant="secondary"
          onClick={() => setRows((prev) => [...prev, newRow()])}
          disabled={rows.length >= 100}
        >
          + Add item
        </Button>
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label="Discount %"
            inputMode="decimal"
            value={discountPercent}
            onChange={setDiscountPercent}
            error={errors.discountPercent}
            inputClassName="tabular-nums"
          />
          <TextField
            label="Tax %"
            inputMode="decimal"
            value={taxPercent}
            onChange={setTaxPercent}
            error={errors.taxPercent}
            inputClassName="tabular-nums"
            hint="Applied after discount"
          />
        </div>
        <div aria-live="polite">
          {preview && currency ? (
            <TotalsTable
              totals={{ currency, discountPercent: discount, taxPercent: tax, ...preview }}
            />
          ) : (
            <dl className="grid grid-cols-[1fr_auto] text-sm">
              <dt className="font-semibold">Total</dt>
              <dd className="font-semibold">—</dd>
            </dl>
          )}
        </div>
      </Card>

      {errorCount > 0 && (
        <p className="text-red-700 text-sm" role="alert">
          Please fix the highlighted fields.
        </p>
      )}
      {save.isError && (
        <p className="text-red-700 text-sm" role="alert">
          {errorMessage(save.error)}
        </p>
      )}
      <Button type="submit" disabled={save.isPending}>
        {save.isPending ? "Saving…" : invoice ? "Save draft" : "Save as draft"}
      </Button>
    </form>
  );
}
