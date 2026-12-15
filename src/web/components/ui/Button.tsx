import { cn } from "@web/lib/utils";
import type { ComponentPropsWithRef, ReactNode } from "react";
import { Link } from "react-router";
import { Spinner } from "./Spinner";
import { Button as ButtonPrimitive, buttonVariants } from "./shadcn/button";

/** primary: lime CTA · ink: dark solid · secondary: outline · danger: outline destructive ·
 * destructive: solid destructive (confirm dialogs) · ghost: light grey fill */
export type ButtonVariant = "primary" | "ink" | "secondary" | "danger" | "destructive" | "ghost";

/**
 * Class string for something that should look like a button (a link, a label). 40px tall
 * (min-h-control) with a ::before strip that keeps the hit target at 44px (CLAUDE.md). Built on
 * shadcn's buttonVariants, so `extra` classes override the variant's (tailwind-merge rules).
 */
export function buttonClass(variant: ButtonVariant = "primary", extra = ""): string {
  return cn(buttonVariants({ variant }), extra);
}

type ButtonProps = ComponentPropsWithRef<"button"> & {
  variant?: ButtonVariant;
  /** Shows a spinner before the label, disables the button and sets aria-busy. */
  loading?: boolean;
};

export function Button({
  variant = "primary",
  className,
  type,
  loading = false,
  disabled,
  children,
  ...rest
}: ButtonProps) {
  return (
    <ButtonPrimitive
      type={type === "submit" ? "submit" : "button"}
      variant={variant}
      className={className}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading && <Spinner size={16} />}
      {children}
    </ButtonPrimitive>
  );
}

export function ButtonLink({
  to,
  variant = "primary",
  className,
  state,
  children,
}: {
  to: string;
  variant?: ButtonVariant;
  className?: string;
  /** History state for the target (e.g. a routed modal's background location). */
  state?: unknown;
  children: ReactNode;
}) {
  return (
    <ButtonPrimitive asChild variant={variant} className={className}>
      <Link to={to} state={state}>
        {children}
      </Link>
    </ButtonPrimitive>
  );
}
