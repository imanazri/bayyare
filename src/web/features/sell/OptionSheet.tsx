import { parseDecimal } from "@shared/money";
import { optionsExtra } from "@shared/product-options";
import type { ProductDto } from "@shared/schemas/product";
import { Button } from "@web/components/ui/Button";
import { Sheet } from "@web/components/ui/Sheet";
import { cn } from "@web/lib/utils";
import { type FormEvent, useEffect, useId, useState } from "react";
import { money } from "../commerce/format";

const firstChoices = (p: ProductDto | null) =>
  p?.options.map((g) => g.choices[0]?.name ?? "") ?? [];

/**
 * The till asks for a product's options when it's tapped: one choice per group (each group's first
 * is preselected), with the price updating as choices change. The server prices the line again.
 */
export function OptionSheet({
  product: tapped,
  onClose,
  onAdd,
}: {
  /** The tapped product; null = closed. */
  product: ProductDto | null;
  onClose: () => void;
  onAdd: (product: ProductDto, picks: string[]) => void;
}) {
  const formId = useId();
  // The last tapped product stays on screen while the sheet fades out.
  const [product, setProduct] = useState(tapped);
  const [picks, setPicks] = useState<string[]>(() => firstChoices(tapped));
  useEffect(() => {
    if (!tapped) return;
    setProduct(tapped);
    setPicks(firstChoices(tapped));
  }, [tapped]);

  const extra = product ? optionsExtra(product.options, picks) : null;
  const price =
    product && extra
      ? money(parseDecimal(product.unitPrice).add(extra).toFixed(), product.currency)
      : null;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (product && extra) onAdd(product, picks);
  }

  return (
    <Sheet
      open={tapped !== null}
      onClose={onClose}
      title={product?.name ?? ""}
      size="sm"
      footer={
        <>
          <Button type="submit" form={formId} disabled={!extra} className="min-h-12">
            {price ? `Add · ${price}` : "Add to cart"}
          </Button>
          <Button variant="secondary" onClick={onClose} className="min-h-12">
            Cancel
          </Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={submit}
        aria-label={product ? `${product.name} options` : undefined}
        className="flex flex-col gap-6"
      >
        {product?.options.map((group, gi) => (
          <fieldset key={group.name} className="flex flex-col gap-3">
            <legend className="mb-3 font-medium text-sm">{group.name}</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {group.choices.map((choice) => {
                const checked = picks[gi] === choice.name;
                const delta = parseDecimal(choice.priceDelta);
                return (
                  <label
                    key={choice.name}
                    className={cn(
                      "flex min-h-14 cursor-pointer flex-col justify-center rounded-control border px-3 py-2 transition-colors",
                      "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ink has-[:focus-visible]:outline-offset-2",
                      checked
                        ? "border-ink bg-neutral-50 ring-1 ring-ink"
                        : "border-neutral-200 hover:border-neutral-400",
                    )}
                  >
                    <input
                      type="radio"
                      name={`${formId}-${gi}`}
                      value={choice.name}
                      checked={checked}
                      onChange={() =>
                        setPicks((p) => p.map((v, i) => (i === gi ? choice.name : v)))
                      }
                      className="sr-only"
                    />
                    <span className="truncate font-medium">{choice.name}</span>
                    {delta.gt(0) && (
                      <span className="text-neutral-600 text-sm tabular-nums">
                        +{money(choice.priceDelta, product.currency)}
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}
      </form>
    </Sheet>
  );
}
