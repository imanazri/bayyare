import { type ReactNode, useId } from "react";

const control =
  "min-h-11 w-full rounded-lg border bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-neutral-900 focus-visible:outline-offset-1 disabled:bg-neutral-100";

function controlClass(error: string | undefined, extra = ""): string {
  return `${control} ${error ? "border-red-500" : "border-neutral-300"} ${extra}`;
}

type Common = {
  label: string;
  error?: string | undefined;
  hint?: ReactNode;
  className?: string;
};

function FieldShell({
  id,
  label,
  error,
  hint,
  className = "",
  children,
}: Common & { id: string; children: ReactNode }) {
  return (
    <div className={`flex flex-col gap-1 text-sm ${className}`}>
      <label htmlFor={id} className="text-neutral-700">
        {label}
      </label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-neutral-500 text-xs">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-red-700 text-xs">
          {error}
        </p>
      )}
    </div>
  );
}

function describedBy(id: string, error?: string, hint?: ReactNode): string | undefined {
  if (error) return `${id}-error`;
  if (hint) return `${id}-hint`;
  return undefined;
}

type TextFieldProps = Common &
  Omit<React.InputHTMLAttributes<HTMLInputElement>, "className" | "id" | "onChange"> & {
    onChange: (value: string) => void;
    inputClassName?: string;
  };

export function TextField({
  label,
  error,
  hint,
  className,
  inputClassName,
  onChange,
  ...rest
}: TextFieldProps) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} error={error} hint={hint} className={className}>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, hint)}
        className={controlClass(error, inputClassName)}
        onChange={(e) => onChange(e.target.value)}
        {...rest}
      />
    </FieldShell>
  );
}

type TextAreaProps = Common &
  Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "className" | "id" | "onChange"> & {
    onChange: (value: string) => void;
  };

export function TextArea({ label, error, hint, className, onChange, ...rest }: TextAreaProps) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} error={error} hint={hint} className={className}>
      <textarea
        id={id}
        rows={3}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, hint)}
        className={controlClass(error, "py-2")}
        onChange={(e) => onChange(e.target.value)}
        {...rest}
      />
    </FieldShell>
  );
}

type SelectProps = Common &
  Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "className" | "id" | "onChange"> & {
    onChange: (value: string) => void;
    children: ReactNode;
  };

export function Select({
  label,
  error,
  hint,
  className,
  onChange,
  children,
  ...rest
}: SelectProps) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} error={error} hint={hint} className={className}>
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, hint)}
        className={controlClass(error)}
        onChange={(e) => onChange(e.target.value)}
        {...rest}
      >
        {children}
      </select>
    </FieldShell>
  );
}
