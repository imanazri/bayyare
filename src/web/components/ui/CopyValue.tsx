import { cn } from "@web/lib/utils";
import { type ReactNode, useState } from "react";
import { CopyIcon } from "./icons";

/** Full-width tap target showing a value (address, link) with Copy feedback. */
export function CopyValue({
  value,
  label,
  mono = true,
}: {
  value: string;
  label: string;
  mono?: boolean;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setState("copied");
        } catch {
          setState("failed");
        }
        setTimeout(() => setState("idle"), 1500);
      }}
      className="mt-1 flex min-h-11 w-full items-center justify-between gap-3 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-ink"
      aria-label={label}
    >
      <span className={`break-all text-sm ${mono ? "font-mono" : ""}`}>{value}</span>
      <span className="shrink-0 text-neutral-500 text-xs" aria-live="polite">
        {state === "copied" ? "Copied" : state === "failed" ? "Copy failed" : "Copy"}
      </span>
    </button>
  );
}

/** Small "Copy" button (32 px, 44 px hit area) for a value shown beside it. */
export function CopyButton({
  value,
  label,
  iconSize = 14,
}: {
  value: string;
  label: string;
  iconSize?: number;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setState("copied");
        } catch {
          setState("failed");
        }
        setTimeout(() => setState("idle"), 1500);
      }}
      aria-label={label}
      className="relative inline-flex h-8 shrink-0 items-center gap-1 rounded-control-sm border border-neutral-300 bg-white px-2 font-medium text-xs before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-ink"
    >
      <CopyIcon size={iconSize} />
      {/* Labels stacked in one cell: the button keeps the width of the longest. */}
      <span className="grid" aria-live="polite">
        {(["Copy", "Copied", "Failed"] as const).map((l) => {
          const shown =
            (state === "idle" && l === "Copy") ||
            (state === "copied" && l === "Copied") ||
            (state === "failed" && l === "Failed");
          return (
            <span
              key={l}
              className={`col-start-1 row-start-1 ${shown ? "" : "invisible"}`}
              aria-hidden={shown ? undefined : true}
            >
              {l}
            </span>
          );
        })}
      </span>
    </button>
  );
}

/**
 * A read-only field for a value people copy (wallet address, link): field label, then the value in
 * an input-styled box with a small Copy button inside on the right. The value stays selectable.
 */
export function CopyField({
  label,
  value,
  copyLabel,
  iconSize,
  action,
  filled = false,
}: {
  label: string;
  value: string;
  copyLabel: string;
  iconSize?: number;
  /** Small trailing link on the label row, e.g. "View on Explorer". */
  action?: ReactNode;
  /** Grey fill with no border (onboarding), instead of the outlined field. */
  filled?: boolean;
}) {
  // Read in order: label, value, then the Copy button (which names what it copies).
  return (
    <div className="flex flex-col gap-1 text-sm">
      <div className="flex items-center justify-between gap-3">
        <p className="text-label text-neutral-700">{label}</p>
        {action}
      </div>
      <div
        className={cn(
          "flex min-h-tap items-center gap-2 rounded-control py-1.5 pr-1.5 pl-3",
          filled ? "bg-neutral-100" : "border border-neutral-300 bg-neutral-50",
        )}
      >
        <span className="min-w-0 flex-1 break-all font-mono text-sm">{value}</span>
        <CopyButton value={value} label={copyLabel} iconSize={iconSize} />
      </div>
    </div>
  );
}
