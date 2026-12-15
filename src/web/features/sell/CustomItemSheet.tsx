import { Button } from "@web/components/ui/Button";
import { TextField } from "@web/components/ui/Field";
import { Sheet } from "@web/components/ui/Sheet";
import { type FormEvent, useId, useRef, useState } from "react";
import { customItemErrors } from "./cart";

type Errors = { name?: string; unitPrice?: string; form?: string };

/** "Custom item": a name and a price in the cart's currency, from the till's first tile. */
export function CustomItemSheet({
  open,
  onClose,
  currency,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  currency: string | null;
  /** Returns an error to show, or null once added. */
  onAdd: (item: { name: string; unitPrice: string }) => string | null;
}) {
  const formId = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [errors, setErrors] = useState<Errors>({});

  const close = () => {
    setName("");
    setPrice("");
    setErrors({});
    onClose();
  };

  function submit(e: FormEvent) {
    e.preventDefault();
    const found = customItemErrors({ name, unitPrice: price }, currency);
    if (found.name || found.unitPrice) {
      setErrors(found);
      return;
    }
    const err = onAdd({ name, unitPrice: price });
    if (err) {
      setErrors({ form: err });
      return;
    }
    close();
  }

  return (
    <Sheet
      open={open}
      onClose={close}
      title="Custom item"
      size="sm"
      initialFocus={nameRef}
      footer={
        <>
          <Button type="submit" form={formId} className="min-h-12">
            Add to cart
          </Button>
          <Button variant="secondary" onClick={close} className="min-h-12">
            Cancel
          </Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={submit}
        noValidate
        aria-label="Custom item"
        className="flex flex-col gap-3"
      >
        <TextField
          ref={nameRef}
          label="Item"
          value={name}
          onChange={(v) => {
            setName(v);
            if (errors.name) setErrors({ ...errors, name: undefined });
          }}
          error={errors.name}
          autoComplete="off"
          maxLength={80}
        />
        <TextField
          label={currency ? `Price (${currency.toUpperCase()})` : "Price"}
          value={price}
          onChange={(v) => {
            setPrice(v);
            if (errors.unitPrice) setErrors({ ...errors, unitPrice: undefined });
          }}
          error={errors.unitPrice}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          inputClassName="tabular-nums"
        />
        {errors.form && (
          <p role="alert" className="text-danger-700 text-sm">
            {errors.form}
          </p>
        )}
      </form>
    </Sheet>
  );
}
