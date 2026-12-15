import { ChevronDownIcon, ChevronUpIcon } from "@web/components/ui/icons";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@web/components/ui/shadcn/sheet";
import { cn } from "@web/lib/utils";
import { type PointerEvent, type ReactNode, useRef } from "react";

/** How far (px) the sheet must be dragged down, or the bar swiped up, to change state. */
const DRAG_CLOSE_PX = 80;
const SWIPE_OPEN_PX = 24;

/**
 * Phones: the cart as a bottom sheet. Minimised, it's a bar pinned to the bottom (what's in the
 * cart and the total): tap it or swipe it up to expand. Expanded, it's a sheet over the till:
 * drag its handle down (it follows the finger), tap the chevron, the backdrop or Esc to minimise.
 */
export function CartSheet({
  open,
  onOpenChange,
  summary,
  total,
  label,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The bar's text, e.g. "Cart · 3 items". */
  summary: string;
  /** The bar's total, if any. */
  total: string | null;
  /** The bar's accessible name. */
  label: string;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; y: number; dy: number } | null>(null);
  const bar = useRef<{ id: number; y: number } | null>(null);

  // ── Dragging the open sheet down by its handle ───────────────────────────────────────────────
  function onHandleDown(e: PointerEvent<HTMLElement>) {
    drag.current = { id: e.pointerId, y: e.clientY, dy: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (panel.current) panel.current.style.transition = "none";
  }
  function onHandleMove(e: PointerEvent<HTMLElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || !panel.current) return;
    d.dy = Math.max(0, e.clientY - d.y);
    panel.current.style.transform = `translateY(${d.dy}px)`;
  }
  function onHandleUp(e: PointerEvent<HTMLElement>) {
    const d = drag.current;
    drag.current = null;
    const el = panel.current;
    if (!d || d.id !== e.pointerId || !el) return;
    if (d.dy > DRAG_CLOSE_PX) {
      el.style.transition = "";
      el.style.transform = "";
      onOpenChange(false);
      return;
    }
    // Not far enough: settle back.
    el.style.transition = "transform 160ms var(--ease-snappy)";
    el.style.transform = "";
    // A plain tap (no drag) on the handle minimises too.
    if (d.dy < 4) onOpenChange(false);
  }

  // ── Swiping the minimised bar up ─────────────────────────────────────────────────────────────
  function onBarDown(e: PointerEvent<HTMLButtonElement>) {
    bar.current = { id: e.pointerId, y: e.clientY };
  }
  function onBarMove(e: PointerEvent<HTMLButtonElement>) {
    const b = bar.current;
    if (!b || b.id !== e.pointerId) return;
    if (b.y - e.clientY > SWIPE_OPEN_PX) {
      bar.current = null;
      onOpenChange(true);
    }
  }

  return (
    <>
      {/* Room for the bar, so the last tiles and the pager can scroll clear of it. */}
      <div className="h-24" aria-hidden="true" />
      <button
        type="button"
        onClick={() => onOpenChange(true)}
        onPointerDown={onBarDown}
        onPointerMove={onBarMove}
        onPointerUp={() => {
          bar.current = null;
        }}
        aria-expanded={open}
        aria-label={label}
        className="fixed inset-x-0 bottom-0 z-20 flex touch-none flex-col items-stretch rounded-t-card bg-white px-page pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-left shadow-[0_-8px_24px_-12px_rgb(10_10_10/0.18)] ring-1 ring-neutral-200 transition-colors hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-ink focus-visible:-outline-offset-2"
      >
        <span aria-hidden="true" className="mx-auto mb-2 h-1 w-10 rounded-pill bg-neutral-300" />
        <span className="flex min-h-11 items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2 font-medium">
            <span className="grid size-8 shrink-0 place-items-center rounded-pill bg-neutral-100 text-ink">
              <ChevronUpIcon size={18} />
            </span>
            <span className="truncate">{summary}</span>
          </span>
          {total && <span className="shrink-0 font-semibold text-lg tabular-nums">{total}</span>}
        </span>
      </button>

      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          ref={panel}
          side="bottom"
          showCloseButton={false}
          className="keyboard-aware max-h-[92dvh] gap-0 p-0 pb-[env(safe-area-inset-bottom)]"
        >
          <SheetTitle className="sr-only">Cart</SheetTitle>
          <SheetDescription className="sr-only">Lines, total and payment</SheetDescription>
          {/* The handle: drag it down to minimise, or tap it. */}
          <button
            type="button"
            aria-label="Minimise cart"
            onPointerDown={onHandleDown}
            onPointerMove={onHandleMove}
            onPointerUp={onHandleUp}
            onPointerCancel={onHandleUp}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onOpenChange(false);
              }
            }}
            className={cn(
              // Same layout as the minimised bar, so the chevron stays put on the left.
              "group flex w-full shrink-0 cursor-grab touch-none flex-col items-stretch rounded-t-card px-page pt-2 active:cursor-grabbing",
              "focus-visible:outline-2 focus-visible:outline-ink focus-visible:-outline-offset-2",
            )}
          >
            <span
              aria-hidden="true"
              className="mx-auto mb-2 h-1 w-10 rounded-pill bg-neutral-300"
            />
            <span className="flex min-h-11 items-center">
              <span className="grid size-8 place-items-center rounded-pill bg-neutral-100 text-ink transition-colors group-hover:bg-neutral-200">
                <ChevronDownIcon size={18} />
              </span>
            </span>
          </button>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
        </SheetContent>
      </Sheet>
    </>
  );
}
