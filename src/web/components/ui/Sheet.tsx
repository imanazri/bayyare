import { cn } from "@web/lib/utils";
import { Dialog as DialogPrimitive } from "radix-ui";
import { type ReactNode, useRef } from "react";
import {
  Dialog,
  DialogCloseButton,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  dialogPanelClass,
} from "./shadcn/dialog";

/**
 * Modal sheet on shadcn's Dialog (Radix: portal, focus trap, scroll lock, Esc) with our styling.
 * Bottom sheet on phones, centred card from `sm` up. Closes on Esc, backdrop tap or the X.
 * `size="lg"` is a detail sheet (a sale, a product, settings), 48rem wide from `sm`. It fits its
 * content: as tall as it needs, at least 16rem (so a loading state isn't a sliver) and at most 92%
 * of the screen on phones or 52rem from `sm`, past which the body scrolls. `size="xl"` is a
 * fixed-height workspace (a form beside its preview): nearly full height on phones, up to 72rem
 * wide from `lg`.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  initialFocus,
  size = "md",
  headerAction,
  flush = false,
  headerClassName = "",
  bodyClassName = "",
  titleAddon,
  leading,
  subheader,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  /** Sticky action row (buttons). */
  footer?: ReactNode;
  /** Element to focus on open; defaults to the sheet itself (Tab reaches Close next). */
  initialFocus?: React.RefObject<HTMLElement | null>;
  /** `sm`: a compact confirmation (24rem wide from `sm`, buttons side by side). */
  size?: "sm" | "md" | "lg" | "xl";
  /** Compact control on the title row, before the close button (e.g. a small SegmentedControl). */
  headerAction?: ReactNode;
  /** The body keeps its scrolling but drops its padding, for content that lays out its own panes. */
  flush?: boolean;
  /**
   * Extra classes for the header, e.g. "lg:hidden" when the content draws its own title and close
   * button at that size. The title stays the dialog's accessible name either way.
   */
  headerClassName?: string;
  /** Extra classes for the scrolling body, e.g. a tinted background behind cards. */
  bodyClassName?: string;
  /** Inline right after the title, e.g. a status badge. */
  titleAddon?: ReactNode;
  /** Before the title block, e.g. an avatar. */
  leading?: ReactNode;
  /** Under the title, outside the scrolling body (stays put), e.g. tabs that switch the body. */
  subheader?: ReactNode;
}) {
  const xl = size === "xl";
  const lg = size === "lg";
  const sheetRef = useRef<HTMLDivElement>(null);
  /** Whatever had focus before the sheet opened; it gets focus back on close. */
  const returnFocus = useRef<HTMLElement | null>(null);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogPortal>
        <DialogOverlay />
        <DialogPrimitive.Content
          ref={sheetRef}
          data-slot="dialog-content"
          // Radix warns when a dialog has no description unless this is explicitly undefined.
          {...(description ? {} : { "aria-describedby": undefined })}
          onOpenAutoFocus={(e) => {
            // Radix would focus the first focusable element, the Close button, and phones then
            // draw its focus ring after a plain tap. Focus the sheet itself instead, unless the
            // caller names an element (a confirm's Cancel, an editor's first field).
            e.preventDefault();
            returnFocus.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null;
            (initialFocus?.current ?? sheetRef.current)?.focus();
          }}
          onCloseAutoFocus={(e) => {
            // Without a Radix trigger, focus would drop to <body>; hand it back to the opener.
            e.preventDefault();
            const el = returnFocus.current;
            returnFocus.current = null;
            if (el?.isConnected) el.focus({ preventScroll: true });
          }}
          className={cn(
            dialogPanelClass,
            "flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]",
            xl
              ? "h-[92dvh] max-h-[92dvh] sm:h-[min(90dvh,56rem)] sm:w-[calc(100%-3rem)] sm:max-w-2xl lg:max-w-6xl"
              : lg
                ? "min-h-[min(16rem,92dvh)] max-h-[92dvh] sm:max-h-[min(90dvh,52rem)] sm:w-[calc(100%-3rem)] sm:max-w-3xl"
                : size === "sm"
                  ? "max-h-[85dvh]"
                  : "max-h-[85dvh] sm:max-w-md",
          )}
        >
          {/* Header, body and footer each own their padding (same rule as Card). */}
          <header
            className={cn(
              "flex items-start justify-between gap-x-3 px-card pt-card",
              !children && "pb-card",
              headerAction && "flex-wrap gap-y-2",
              headerClassName,
            )}
          >
            {leading && <div className="shrink-0 self-center">{leading}</div>}
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <DialogTitle>{title}</DialogTitle>
                {titleAddon}
              </div>
              {description && (
                <DialogDescription asChild className="mt-1">
                  <div>{description}</div>
                </DialogDescription>
              )}
            </div>
            {headerAction && (
              // Below 360 px it drops to its own row under the title, so the title never wraps.
              <div className="order-last flex shrink-0 basis-full items-center self-center min-[360px]:order-none min-[360px]:basis-auto">
                {headerAction}
              </div>
            )}
            <DialogCloseButton className="-mt-1.5 -mr-1.5 focus-visible:outline-offset-0" />
          </header>
          {subheader && <div className="px-card pt-1 pb-3">{subheader}</div>}
          {children && (
            <div
              className={cn("min-h-0 flex-1 overflow-y-auto", !flush && "p-card", bodyClassName)}
            >
              {children}
            </div>
          )}
          {footer && (
            <div
              className={cn(
                "flex gap-2 border-neutral-100 border-t bg-white px-card py-3",
                size === "sm"
                  ? "flex-col sm:flex-row-reverse sm:*:flex-1"
                  : lg
                    ? // Detail sheets: a row of actions that hug their labels, wrapping on phones.
                      "min-h-[4.25rem] flex-row flex-wrap items-center justify-end"
                    : "flex-col",
              )}
            >
              {footer}
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}
