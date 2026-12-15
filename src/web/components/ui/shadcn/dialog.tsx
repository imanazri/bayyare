import { CloseIcon } from "@web/components/ui/icons";
import { cn } from "@web/lib/utils";
import { Dialog as DialogPrimitive } from "radix-ui";
import type * as React from "react";

/*
 * shadcn Dialog (Radix), restyled to our sheets: a bottom sheet on phones that slides up and
 * fades, a centred card from `sm` (4 px rise + fade), backdrop fading to ink/40, all on the snappy
 * 160 ms ease and instant under reduced motion. Exit animations are keyframes (tw-animate-css),
 * because Radix keeps the content mounted until `animationend`.
 * Our <Sheet> (components/ui/Sheet.tsx) is built on these pieces; prefer it in app code.
 */

/** Shared by Dialog and AlertDialog: placement, surface and motion of the panel. */
export const dialogPanelClass = cn(
  // Placement: full-width bottom sheet on phones, centred card from `sm`.
  // `keyboard-aware`: lifts above the on-screen keyboard (lib/keyboard-inset.ts).
  "keyboard-aware fixed inset-x-0 bottom-0 z-50 mx-auto w-full max-w-md rounded-t-card bg-popover text-base text-popover-foreground shadow-xl outline-none",
  "sm:inset-0 sm:m-auto sm:h-fit sm:max-w-sm sm:rounded-card",
  // Motion: slide up from off-screen on phones, a 4 px rise from `sm`; both fade.
  "duration-(--duration-snappy) ease-snappy",
  "data-open:animate-in data-open:fade-in-0 data-open:slide-in-from-bottom",
  "data-closed:animate-out data-closed:fade-out-0 data-closed:slide-out-to-bottom",
  "sm:data-open:slide-in-from-bottom-1 sm:data-closed:slide-out-to-bottom-1",
  "motion-reduce:animate-none!",
);

/** Shared by Dialog and AlertDialog: the ink/40 backdrop that fades in and out. */
export const dialogOverlayClass =
  "fixed inset-0 isolate z-50 bg-ink/40 duration-(--duration-snappy) ease-snappy data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 motion-reduce:animate-none!";

function Dialog({ ...props }: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

function DialogTrigger({ ...props }: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({ ...props }: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose({ ...props }: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

/** The round X: 40 px like other buttons, with a pseudo-element keeping the 44 px hit area. */
function DialogCloseButton({
  className,
  label = "Close",
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close> & { label?: string }) {
  return (
    <DialogPrimitive.Close
      data-slot="dialog-close"
      aria-label={label}
      className={cn(
        "relative inline-flex size-control shrink-0 items-center justify-center rounded-pill text-neutral-500 transition-colors before:absolute before:-inset-0.5 before:content-[''] hover:bg-neutral-100 hover:text-ink focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2",
        className,
      )}
      {...props}
    >
      <CloseIcon size={18} />
    </DialogPrimitive.Close>
  );
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(dialogOverlayClass, className)}
      {...props}
    />
  );
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean;
}) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          dialogPanelClass,
          // Body: p-4 is p-card (16px); the safe-area inset sits below the last row on phones.
          "grid max-h-[85dvh] gap-4 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-sm",
          className,
        )}
        {...props}
      >
        {children}
        {showCloseButton && <DialogCloseButton className="absolute top-2.5 right-2.5" />}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="dialog-header" className={cn("flex flex-col gap-1", className)} {...props} />
  );
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean;
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "-mx-4 -mb-4 flex flex-col-reverse gap-2 border-neutral-100 border-t bg-white px-4 py-3 sm:flex-row sm:justify-end",
        className,
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close className="relative inline-flex min-h-control items-center justify-center rounded-control border border-neutral-300 bg-white px-4 font-medium text-ink text-sm transition-colors hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2">
          Close
        </DialogPrimitive.Close>
      )}
    </div>
  );
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("min-w-0 font-semibold text-lg [overflow-wrap:anywhere]", className)}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-neutral-600 text-sm *:[a]:underline *:[a]:underline-offset-2 *:[a]:hover:text-ink",
        className,
      )}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogClose,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};
