import { Field, FieldDescription, FieldError, FieldLabel } from "@web/components/ui/shadcn/field";
import { Input, inputClass } from "@web/components/ui/shadcn/input";
import { Label } from "@web/components/ui/shadcn/label";
import { Textarea } from "@web/components/ui/shadcn/textarea";
import { cn } from "@web/lib/utils";
import { type ReactNode, useId } from "react";

/**
 * The field box (shadcn Input's look) for controls that aren't inputs, like the Picker and
 * DateField triggers: 44 px, neutral-300 edge, danger-500 when `error` is set.
 */
export function controlClass(error: string | undefined, extra = ""): string {
  return cn(inputClass, error ? "border-danger-500" : "border-neutral-300", extra);
}

export type FieldCommon = {
  label: string;
  error?: string | undefined;
  hint?: ReactNode;
  className?: string;
  /** Keep the label for screen readers only (e.g. a compact picker in a toolbar). */
  labelHidden?: boolean;
};

/** Label + control + hint/error, shared by every field (TextField, Picker, DateField…). */
export function FieldShell({
  id,
  label,
  error,
  hint,
  className = "",
  labelHidden = false,
  children,
}: FieldCommon & { id: string; children: ReactNode }) {
  return (
    // w-auto, not shadcn's w-full: a block still fills its row, but inside a flex row (the
    // wallet card's currency chip) the field keeps its content's width.
    <Field data-invalid={error ? true : undefined} className={cn("w-auto", className)}>
      {labelHidden ? (
        <Label htmlFor={id} className="sr-only">
          {label}
        </Label>
      ) : (
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
      )}
      {children}
      {hint && !error && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>}
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </Field>
  );
}

export function describedBy(id: string, error?: string, hint?: ReactNode): string | undefined {
  if (error) return `${id}-error`;
  if (hint) return `${id}-hint`;
  return undefined;
}

type TextFieldProps = FieldCommon &
  Omit<React.InputHTMLAttributes<HTMLInputElement>, "className" | "id" | "onChange"> & {
    onChange: (value: string) => void;
    inputClassName?: string;
    ref?: React.Ref<HTMLInputElement>;
  };

export function TextField({
  label,
  error,
  hint,
  className,
  labelHidden,
  inputClassName,
  onChange,
  ...rest
}: TextFieldProps) {
  const id = useId();
  return (
    <FieldShell
      id={id}
      label={label}
      error={error}
      hint={hint}
      className={className}
      labelHidden={labelHidden}
    >
      <Input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, hint)}
        className={inputClassName}
        onChange={(e) => onChange(e.target.value)}
        {...rest}
      />
    </FieldShell>
  );
}

type TextAreaProps = FieldCommon &
  Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "className" | "id" | "onChange"> & {
    onChange: (value: string) => void;
  };

export function TextArea({
  label,
  error,
  hint,
  className,
  labelHidden,
  onChange,
  ...rest
}: TextAreaProps) {
  const id = useId();
  return (
    <FieldShell
      id={id}
      label={label}
      error={error}
      hint={hint}
      className={className}
      labelHidden={labelHidden}
    >
      <Textarea
        id={id}
        rows={3}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, hint)}
        onChange={(e) => onChange(e.target.value)}
        {...rest}
      />
    </FieldShell>
  );
}
