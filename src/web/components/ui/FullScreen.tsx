import { cn } from "@web/lib/utils";
import { Dialog as DialogPrimitive } from "radix-ui";
import { type ReactNode, useRef } from "react";
import { Dialog, DialogPortal, DialogTitle } from "./shadcn/dialog";

/**
 * A modal view that covers the whole app (rail and all), on shadcn's Dialog (Radix: portal, focus
 * trap, scroll lock, Esc). For a screen that should be the only thing in view, like the QR a
 * customer scans. The children lay out the whole viewport; `title` is the accessible name only.
 * It fades in and out (opacity only) and hands focus back to whatever opened it.
 */
export function FullScreen({
  open,
  onClose,
  title,
  children,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogPortal>
        <DialogPrimitive.Content
          ref={ref}
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            // Focus the view itself, not its first button (phones would draw a focus ring on it).
            e.preventDefault();
            returnFocus.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null;
            ref.current?.focus();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            const el = returnFocus.current;
            returnFocus.current = null;
            if (el?.isConnected) el.focus({ preventScroll: true });
          }}
          className={cn(
            "fixed inset-0 z-50 bg-white outline-none",
            "duration-(--duration-snappy) ease-snappy data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
            className,
          )}
        >
          <DialogTitle className="sr-only">{title}</DialogTitle>
          {children}
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}
