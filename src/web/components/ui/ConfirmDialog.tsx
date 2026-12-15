import { AlertDialog as AlertDialogPrimitive } from "radix-ui";
import { type ReactNode, useCallback, useRef, useState } from "react";
import { Button } from "./Button";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "./shadcn/alert-dialog";

export type ConfirmOptions = {
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** "danger" for irreversible actions (delete, void). */
  tone?: "default" | "danger";
};

/**
 * Replacement for window.confirm(): shadcn's AlertDialog, styled like our sheets, with a promise API.
 *
 *   const { confirm, dialog } = useConfirm();
 *   if (!(await confirm({ title: "Delete?", confirmLabel: "Delete", tone: "danger" }))) return;
 *   ...
 *   return <>{...}{dialog}</>;
 *
 * Esc or Cancel resolves false. A backdrop tap does nothing (an alert dialog needs an answer).
 */
export function useConfirm() {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const [open, setOpen] = useState(false);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  /** Whatever had focus before the dialog opened; it gets focus back on close. */
  const returnFocus = useRef<HTMLElement | null>(null);

  const settle = useCallback((ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setOpen(false);
  }, []);

  const confirm = useCallback((opts: ConfirmOptions) => {
    resolver.current?.(false); // a second call cancels a pending one
    setOptions(opts);
    setOpen(true);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  // `options` stays set after closing, so the content doesn't empty out during the exit animation.
  const dialog = options ? (
    <AlertDialog open={open} onOpenChange={(next) => !next && settle(false)}>
      <AlertDialogContent
        size="sm"
        {...(options.body ? {} : { "aria-describedby": undefined })}
        // Radix then focuses Cancel, so a stray Enter never confirms a destructive action.
        onOpenAutoFocus={() => {
          returnFocus.current =
            document.activeElement instanceof HTMLElement ? document.activeElement : null;
        }}
        onCloseAutoFocus={(e) => {
          // Without a Radix trigger, focus would drop to <body>; hand it back to the opener.
          e.preventDefault();
          const el = returnFocus.current;
          returnFocus.current = null;
          if (el?.isConnected) el.focus({ preventScroll: true });
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{options.title}</AlertDialogTitle>
          {options.body && (
            <AlertDialogDescription asChild>
              <div>{options.body}</div>
            </AlertDialogDescription>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogPrimitive.Cancel asChild>
            <Button variant="secondary">{options.cancelLabel ?? "Cancel"}</Button>
          </AlertDialogPrimitive.Cancel>
          <AlertDialogPrimitive.Action asChild>
            <Button
              variant={options.tone === "danger" ? "destructive" : "primary"}
              onClick={() => settle(true)}
            >
              {options.confirmLabel}
            </Button>
          </AlertDialogPrimitive.Action>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  ) : null;

  return { confirm, dialog };
}
