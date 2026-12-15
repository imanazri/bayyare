import type { OptionGroup } from "@shared/product-options";
import {
  type CreateProductInput,
  createProductInput,
  type ProductDto,
} from "@shared/schemas/product";
import { Badge } from "@web/components/ui/Badge";
import { Button } from "@web/components/ui/Button";
import { Callout } from "@web/components/ui/Callout";
import { Checkbox } from "@web/components/ui/Checkbox";
import { useConfirm } from "@web/components/ui/ConfirmDialog";
import { CurrencySelect } from "@web/components/ui/CurrencySelect";
import { TextField } from "@web/components/ui/Field";
import { errorMessage, issuesToFieldErrors } from "@web/components/ui/form-errors";
import { ImageIcon } from "@web/components/ui/icons";
import { Sheet } from "@web/components/ui/Sheet";
import { Spinner } from "@web/components/ui/Spinner";
import { ErrorState, LoadingState } from "@web/components/ui/States";
import {
  useCreateProduct,
  useProduct,
  useSetProductPhoto,
  useUpdateProduct,
  useUpdateProductById,
} from "@web/features/commerce/queries";
import { useProfile } from "@web/features/profile/useProfile";
import { ApiRequestError } from "@web/lib/api";
import { PhotoError, photoFromFile } from "@web/lib/product-photo";
import { useRoutedModal } from "@web/lib/useRoutedModal";
import { type FormEvent, type RefObject, useEffect, useId, useRef, useState } from "react";
import { useParams } from "react-router";
import {
  type DraftGroup,
  draftKey,
  fromDraftGroups,
  OptionsEditor,
  toDraftGroups,
} from "./OptionsEditor";
import { ProductPhoto } from "./ProductPhoto";

export type SaveInput = Parameters<ReturnType<typeof useCreateProduct>["mutateAsync"]>[0];

/** What the editor does with the photo on save. */
export type PhotoChange = { kind: "keep" } | { kind: "set"; image: string } | { kind: "remove" };

/** The product saved but its photo didn't; shown next to the photo. */
export class PhotoUploadError extends Error {}

/**
 * Create (`/products/new`) or edit (`/products/:id`) a product, as a routed modal over the list.
 * Uses useRoutedModal directly (not RoutedSheet) so the form can flag unsaved input and close the
 * sheet after a save.
 */
export function ProductModal() {
  const { id = "new" } = useParams();
  const isNew = id === "new";
  const modal = useRoutedModal();
  const product = useProduct(isNew ? undefined : id);
  const create = useCreateProduct();
  const update = useUpdateProductById();
  const setPhoto = useSetProductPhoto();
  const archive = useUpdateProduct(id);
  // A new product that saved but whose photo failed: the retry edits it instead of adding another.
  const [createdId, setCreatedId] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();
  const formId = useId();

  if (!modal.signedIn) return null;

  const current = product.data;
  const saving = create.isPending || update.isPending || setPhoto.isPending;

  async function save(input: SaveInput, photo: PhotoChange) {
    const targetId = current?.id ?? createdId;
    const saved = targetId
      ? await update.mutateAsync({ id: targetId, input })
      : await create.mutateAsync(input);
    if (!targetId) setCreatedId(saved.id);
    if (photo.kind !== "keep") {
      try {
        await setPhoto.mutateAsync({
          id: saved.id,
          image: photo.kind === "set" ? photo.image : null,
        });
      } catch (err) {
        throw new PhotoUploadError(`Saved, but the photo didn't upload: ${errorMessage(err)}`);
      }
    }
    modal.dirty.current = false;
    modal.close();
  }

  async function toggleArchive() {
    if (!current) return;
    if (!current.archived) {
      const ok = await confirm({
        title: `Archive ${current.name}?`,
        body: "It's hidden from the till. You can restore it any time.",
        confirmLabel: "Archive",
      });
      if (!ok) return;
    }
    archive.mutate({ archived: !current.archived }, { onSuccess: modal.close });
  }

  return (
    <>
      <Sheet
        open={modal.open}
        onClose={() => void modal.requestClose()}
        title={isNew ? "New product" : "Edit product"}
        titleAddon={current?.archived ? <Badge>Archived</Badge> : undefined}
        footer={
          isNew || current ? (
            <>
              <Button type="submit" form={formId} loading={saving} disabled={archive.isPending}>
                {isNew ? "Add product" : "Save"}
              </Button>
              {current && (
                <Button
                  variant="secondary"
                  onClick={() => void toggleArchive()}
                  loading={archive.isPending}
                  disabled={saving}
                >
                  {current.archived ? "Restore" : "Archive"}
                </Button>
              )}
            </>
          ) : undefined
        }
      >
        {isNew ? (
          <ProductForm formId={formId} dirty={modal.dirty} onSave={save} />
        ) : product.isPending ? (
          <LoadingState bare label="Loading product…" />
        ) : product.isError ? (
          <ErrorState
            bare
            message={errorMessage(product.error)}
            onRetry={() => void product.refetch()}
          />
        ) : (
          <ProductForm
            key={product.data.id}
            formId={formId}
            product={product.data}
            dirty={modal.dirty}
            onSave={save}
          />
        )}
        {archive.isError && (
          <p className="mt-4 text-danger-700 text-sm" role="alert">
            {errorMessage(archive.error)}
          </p>
        )}
      </Sheet>
      {modal.confirmDialog}
      {dialog}
    </>
  );
}

type Values = {
  name: string;
  sku: string;
  unitPrice: string;
  currency: string;
  track: boolean;
  stockQty: string;
  lowStockAt: string;
  options: DraftGroup[];
};

function initialValues(p: ProductDto | undefined): Values {
  return {
    name: p?.name ?? "",
    sku: p?.sku ?? "",
    unitPrice: p?.unitPrice ?? "",
    currency: p?.currency ?? "",
    track: p ? p.stockQty !== null : false,
    stockQty: p?.stockQty != null ? String(p.stockQty) : "",
    lowStockAt: p?.lowStockAt != null ? String(p.lowStockAt) : "",
    options: toDraftGroups(p?.options ?? []),
  };
}

/** A count field: "" is null (or missing when required); otherwise a whole number, or undefined. */
function parseCount(value: string, required: boolean): number | null | undefined {
  const v = value.trim();
  if (v === "") return required ? undefined : null;
  return /^-?\d{1,7}$/.test(v) ? Number.parseInt(v, 10) : undefined;
}

/** Server errors go next to the field they're about; anything else under the form. */
function serverErrors(err: unknown): Record<string, string> {
  if (err instanceof PhotoUploadError) return { photo: err.message };
  if (err instanceof ApiRequestError) {
    if (err.error.code === "sku_taken") return { sku: err.message };
    if (err.status === 400 && /^price\b/i.test(err.message)) return { unitPrice: err.message };
    if (err.status === 400 && /extra price/i.test(err.message)) return { options: err.message };
  }
  return { _form: errorMessage(err) };
}

/** The form as typed, for a live preview beside it (onboarding). */
export type ProductDraft = {
  name: string;
  unitPrice: string;
  currency: string;
  /** The new photo's data URL, or null for none. */
  photo: string | null;
  /** The options as typed (blank rows dropped). */
  options: OptionGroup[];
};

export function ProductForm({
  formId,
  product,
  dirty,
  onSave,
  onDraft,
}: {
  formId: string;
  product?: ProductDto;
  dirty: RefObject<boolean>;
  onSave: (input: SaveInput, photo: PhotoChange) => Promise<void>;
  onDraft?: (draft: ProductDraft) => void;
}) {
  const profile = useProfile();
  const [photo, setPhoto] = useState<PhotoChange>({ kind: "keep" });
  const [initial] = useState(() => initialValues(product));
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof Values>(key: K, value: Values[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  // New products start in the business's base currency, once the profile has loaded.
  const base = profile.data?.baseCurrency;
  useEffect(() => {
    if (base) setValues((v) => (v.currency === "" ? { ...v, currency: base } : v));
  }, [base]);

  const startCurrency = product ? initial.currency : (base ?? "");
  const isDirty =
    values.name !== initial.name ||
    values.sku !== initial.sku ||
    values.unitPrice !== initial.unitPrice ||
    (values.currency !== "" && values.currency !== startCurrency) ||
    photo.kind !== "keep" ||
    draftKey(values.options) !== draftKey(initial.options) ||
    values.track !== initial.track ||
    (values.track &&
      (values.stockQty !== initial.stockQty || values.lowStockAt !== initial.lowStockAt));
  useEffect(() => {
    dirty.current = isDirty;
  }, [dirty, isDirty]);

  useEffect(() => {
    onDraft?.({
      name: values.name,
      unitPrice: values.unitPrice,
      currency: values.currency,
      photo: photo.kind === "set" ? photo.image : null,
      options: fromDraftGroups(values.options),
    });
  }, [onDraft, values.name, values.unitPrice, values.currency, values.options, photo]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const countErrors: Record<string, string> = {};
    const stockQty = values.track ? parseCount(values.stockQty, true) : null;
    const lowStockAt = values.track ? parseCount(values.lowStockAt, false) : null;
    if (stockQty === undefined) countErrors.stockQty = "Enter a whole number";
    if (lowStockAt === undefined) countErrors.lowStockAt = "Enter a whole number";

    const input: CreateProductInput = {
      name: values.name,
      sku: values.sku,
      unitPrice: values.unitPrice.trim(),
      currency: values.currency,
      stockQty: stockQty ?? null,
      lowStockAt: lowStockAt ?? null,
      options: fromDraftGroups(values.options),
    };
    const parsed = createProductInput.safeParse(input);
    if (!parsed.success || Object.keys(countErrors).length > 0) {
      setErrors({
        ...(parsed.success ? {} : issuesToFieldErrors(parsed.error.issues)),
        ...countErrors,
      });
      return;
    }
    setErrors({});
    try {
      await onSave(parsed.data, photo);
    } catch (err) {
      setErrors(serverErrors(err));
    }
  }

  return (
    <form id={formId} onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-5">
      {product?.archived && (
        <Callout tone="info" compact>
          Hidden from the till until you restore it.
        </Callout>
      )}
      {/* Photo tile, with the name as typed below shown beside it as the product's title. */}
      <div className="flex items-start gap-4">
        <PhotoField
          name={values.name}
          product={product}
          change={photo}
          onChange={(c) => {
            setPhoto(c);
            if (errors.photo) setErrors(({ photo: _, ...rest }) => rest);
          }}
          error={errors.photo}
        />
        {/* A preview of the Name field (aria-hidden: the field itself is what's announced). */}
        <div aria-hidden="true" className="flex min-h-24 min-w-0 flex-1 items-center sm:min-h-28">
          <p
            className={`line-clamp-3 font-semibold text-2xl leading-tight [overflow-wrap:anywhere] sm:text-3xl ${
              values.name.trim() ? "text-ink" : "text-neutral-400"
            }`}
          >
            {values.name.trim() || "Product name"}
          </p>
        </div>
      </div>
      {errors.photo && (
        <p role="alert" className="text-danger-700 text-sm">
          {errors.photo}
        </p>
      )}
      <TextField
        label="Name"
        value={values.name}
        onChange={(v) => set("name", v)}
        error={errors.name}
        placeholder="e.g. Iced latte"
        autoComplete="off"
        required
      />
      <TextField
        label="SKU (optional)"
        value={values.sku}
        onChange={(v) => set("sku", v)}
        error={errors.sku}
        autoComplete="off"
        spellCheck={false}
      />
      {/* Halves with a 16 px gutter: the same column lines as the onboarding store form. */}
      <div className="grid grid-cols-2 items-start gap-x-4">
        <TextField
          label="Price"
          value={values.unitPrice}
          onChange={(v) => set("unitPrice", v)}
          error={errors.unitPrice}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          inputClassName="tabular-nums"
          required
        />
        <CurrencySelect
          label="Currency"
          value={values.currency}
          onChange={(v) => set("currency", v)}
          error={errors.currency}
        />
      </div>

      <div className="border-neutral-200 border-t-[0.5px] pt-5">
        <OptionsEditor
          groups={values.options}
          onChange={(g) => {
            set("options", g);
            if (Object.keys(errors).some((k) => k.startsWith("options"))) {
              setErrors((e) =>
                Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith("options"))),
              );
            }
          }}
          currency={values.currency}
          errors={errors}
        />
      </div>

      <div className="flex flex-col gap-3 border-neutral-200 border-t-[0.5px] pt-5">
        <Checkbox checked={values.track} onChange={(c) => set("track", c)}>
          Track stock
        </Checkbox>
        {values.track && (
          <div className="grid grid-cols-2 items-start gap-x-4">
            <TextField
              label="Stock count"
              value={values.stockQty}
              onChange={(v) => set("stockQty", v)}
              error={errors.stockQty}
              inputMode="numeric"
              autoComplete="off"
              inputClassName="tabular-nums"
              required
            />
            <TextField
              label="Low stock at"
              value={values.lowStockAt}
              onChange={(v) => set("lowStockAt", v)}
              error={errors.lowStockAt}
              inputMode="numeric"
              autoComplete="off"
              inputClassName="tabular-nums"
            />
          </div>
        )}
      </div>

      <div aria-live="polite" className="empty:hidden">
        {errors._form && (
          <p className="text-danger-700 text-sm" role="alert">
            {errors._form}
          </p>
        )}
      </div>
    </form>
  );
}

/**
 * The product photo as a square tile: dashed "Add image" when there's none (the tile is the
 * button), the photo when there is, with Change / Remove (and Undo) under it. On a tablet or
 * phone the picker offers the camera too. The picture is cropped and shrunk here; nothing uploads
 * until Save. Errors are shown by the form, under the header row.
 */
function PhotoField({
  name,
  product,
  change,
  onChange,
  error,
}: {
  name: string;
  product?: ProductDto;
  change: PhotoChange;
  onChange: (c: PhotoChange) => void;
  error?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const has = change.kind === "set" || (change.kind === "keep" && Boolean(product?.imageVersion));

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setProblem(null);
    try {
      onChange({ kind: "set", image: await photoFromFile(file) });
    } catch (err) {
      setProblem(err instanceof PhotoError ? err.message : "That photo couldn't be used.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  const tile =
    "relative grid size-24 shrink-0 place-items-center overflow-hidden rounded-card transition-colors focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2 sm:size-28";
  return (
    <div className="flex shrink-0 flex-col items-center gap-1">
      {has ? (
        <button
          type="button"
          onClick={() => input.current?.click()}
          aria-label="Change photo"
          disabled={busy}
          className={`${tile} ring-1 ring-neutral-200`}
        >
          <ProductPhoto
            product={{ id: product?.id, name: name || "?", imageVersion: product?.imageVersion }}
            src={change.kind === "set" ? change.image : undefined}
            className="size-full"
            initialsClassName="text-2xl text-neutral-400"
          />
          {busy && (
            <span className="absolute inset-0 grid place-items-center bg-white/70">
              <Spinner size={20} />
            </span>
          )}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={busy}
          className={`${tile} border border-neutral-300 border-dashed text-neutral-500 hover:bg-neutral-50 hover:text-ink`}
        >
          <span className="flex flex-col items-center gap-1.5 text-sm">
            {busy ? <Spinner size={20} /> : <ImageIcon size={22} />}
            Add image
          </span>
        </button>
      )}
      {has && (
        <span className="flex">
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => onChange(product?.imageVersion ? { kind: "remove" } : { kind: "keep" })}
          >
            Remove
          </Button>
          {change.kind !== "keep" && product?.imageVersion && (
            <Button variant="ghost" disabled={busy} onClick={() => onChange({ kind: "keep" })}>
              Undo
            </Button>
          )}
        </span>
      )}
      {!has && change.kind === "remove" && product?.imageVersion && (
        <Button variant="ghost" disabled={busy} onClick={() => onChange({ kind: "keep" })}>
          Undo
        </Button>
      )}
      {(problem ?? error) && <span className="sr-only">{problem ?? error}</span>}
      {problem && (
        <p role="alert" className="max-w-28 text-center text-danger-700 text-xs">
          {problem}
        </p>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={(e) => void pick(e.target.files?.[0])}
      />
    </div>
  );
}
