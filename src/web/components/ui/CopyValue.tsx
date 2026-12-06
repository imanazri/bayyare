import { useState } from "react";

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
      className="mt-1 flex min-h-11 w-full items-center justify-between gap-3 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-neutral-900"
      aria-label={label}
    >
      <span className={`break-all text-sm ${mono ? "font-mono" : ""}`}>{value}</span>
      <span className="shrink-0 text-neutral-500 text-xs" aria-live="polite">
        {state === "copied" ? "Copied" : state === "failed" ? "Copy failed" : "Copy"}
      </span>
    </button>
  );
}
