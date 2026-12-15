import type { ProfileDto } from "@shared/schemas/profile";
import { Button } from "@web/components/ui/Button";
import { errorMessage } from "@web/components/ui/form-errors";
import { ErrorState, LoadingState } from "@web/components/ui/States";
import {
  useCreateProduct,
  useProducts,
  useSetProductPhoto,
  useUpdateProductById,
} from "@web/features/commerce/queries";
import { activeTax } from "@web/features/commerce/TaxRows";
import {
  type PhotoChange,
  PhotoUploadError,
  type ProductDraft,
  ProductForm,
  type SaveInput,
} from "@web/features/products/ProductModal";
import { useCallback, useId, useRef, useState } from "react";
import { BackButton, StepLayout } from "./Onboarding";
import { type PreviewProduct, StorePreview } from "./StorePreview";
import type { OnboardingStep } from "./step";

/**
 * Step 3: one product before the store opens, with its options (the same form as Products). Coming
 * back to this step edits that product rather than adding a second; the rest go in Products.
 */
export function ProductStep({
  profile,
  go,
}: {
  profile: ProfileDto;
  go: (step: OnboardingStep) => void;
}) {
  const create = useCreateProduct();
  const update = useUpdateProductById();
  const setPhoto = useSetProductPhoto();
  const products = useProducts({ status: "active" });
  const formId = useId();
  const dirty = useRef(false);
  const [draft, setDraft] = useState<ProductDraft | null>(null);
  const onDraft = useCallback((d: ProductDraft) => setDraft(d), []);
  // Saved but its photo failed: the retry uploads the photo instead of adding the product twice.
  const [createdId, setCreatedId] = useState<string | null>(null);

  const existing = products.data?.items[0];

  async function save(input: SaveInput, photo: PhotoChange) {
    const targetId = existing?.id ?? createdId;
    const id = targetId
      ? (await update.mutateAsync({ id: targetId, input })).id
      : (await create.mutateAsync(input)).id;
    setCreatedId(id);
    if (photo.kind !== "keep") {
      try {
        await setPhoto.mutateAsync({ id, image: photo.kind === "set" ? photo.image : null });
      } catch (err) {
        throw new PhotoUploadError(`Saved, but the photo didn't upload: ${errorMessage(err)}`);
      }
    }
    go("wallet");
  }

  function next() {
    if (existing && !dirty.current) {
      go("wallet");
      return;
    }
    (document.getElementById(formId) as HTMLFormElement | null)?.requestSubmit();
  }

  const saving = create.isPending || update.isPending || setPhoto.isPending;
  const tile: PreviewProduct | null = draft
    ? {
        key: "draft",
        name: draft.name,
        unitPrice: draft.unitPrice,
        currency: draft.currency || profile.baseCurrency,
        id: existing?.id ?? null,
        imageVersion: existing?.imageVersion ?? null,
        ...(draft.photo ? { src: draft.photo } : {}),
        options: draft.options,
      }
    : null;

  return (
    <StepLayout
      number={3}
      title="Add your first product"
      intro="You can add more later in Products."
      actions={
        <>
          <BackButton onClick={() => go("store")} disabled={saving} />
          <Button
            onClick={next}
            loading={saving}
            disabled={products.isPending || products.isError}
            className="min-h-12 px-6 text-base"
          >
            Continue
          </Button>
        </>
      }
      previewLabel="Store preview"
      preview={
        <StorePreview
          store={{
            name: profile.businessName ?? "",
            icon: profile.storeIcon,
            country: profile.country,
            currency: profile.baseCurrency,
            tax: activeTax(profile.tax),
          }}
          products={tile ? [tile] : []}
        />
      }
    >
      {products.isPending ? (
        <LoadingState bare label="Loading…" />
      ) : products.isError ? (
        <ErrorState
          bare
          message={errorMessage(products.error)}
          onRetry={() => void products.refetch()}
        />
      ) : (
        <ProductForm
          key={existing?.id ?? "new"}
          formId={formId}
          product={existing}
          dirty={dirty}
          onSave={save}
          onDraft={onDraft}
        />
      )}
    </StepLayout>
  );
}
