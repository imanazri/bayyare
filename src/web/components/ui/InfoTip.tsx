import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { InfoIcon } from "./icons";
import { Popover, PopoverContent, PopoverTrigger } from "./shadcn/popover";

const HOVER_CLOSE_MS = 120; // grace period to move the pointer from the "i" onto the bubble

/**
 * A small "i" button that reveals a short explanation, on shadcn's Popover (not Tooltip: hover
 * tooltips never open on touch). Opens on hover (mouse), on tap/click (touch, pins it open), and
 * from the keyboard (focus + Enter/Space). Escape or an outside tap closes it. The hit area is
 * 44 px even though the icon is small, and the bubble stays 12 px inside the viewport on narrow
 * phones. Focus stays on the button throughout.
 */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const closeTimer = useRef<number | undefined>(undefined);

  const cancelClose = useCallback(() => window.clearTimeout(closeTimer.current), []);
  const close = useCallback(() => {
    cancelClose();
    setOpen(false);
    setPinned(false);
  }, [cancelClose]);
  useEffect(() => cancelClose, [cancelClose]);

  // Mouse hover: open on enter, close shortly after leaving both the "i" and the bubble.
  const hover = {
    onPointerEnter: (e: React.PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      cancelClose();
      setOpen(true);
    },
    onPointerLeave: (e: React.PointerEvent) => {
      if (e.pointerType !== "mouse" || pinned) return;
      cancelClose();
      closeTimer.current = window.setTimeout(() => setOpen(false), HOVER_CLOSE_MS);
    },
  };

  return (
    <Popover open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
      <PopoverTrigger
        aria-label={label}
        {...hover}
        onClick={(e) => {
          // A click pins (or unpins) the bubble, so one opened by hover stays open when clicked.
          e.preventDefault();
          const next = !pinned;
          cancelClose();
          setPinned(next);
          setOpen(next);
        }}
        className="-my-3 -mx-2.5 inline-flex size-11 items-center justify-center rounded-pill align-middle text-neutral-400 transition-colors hover:text-neutral-700 focus-visible:outline-2 focus-visible:outline-ink data-[state=open]:text-neutral-700"
      >
        <InfoIcon size={16} />
      </PopoverTrigger>
      <PopoverContent
        side="top"
        {...hover}
        // Keep focus on the "i": the bubble is text only, and a hover must never move focus.
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        hideWhenDetached
        className="block w-64 rounded-lg! bg-ink text-left font-normal text-white text-xs normal-case leading-relaxed tracking-normal ring-0"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
