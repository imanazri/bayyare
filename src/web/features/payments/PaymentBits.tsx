import { networkLabel } from "@web/components/ui/DevnetBadge";
import { formatUsdc, shortenMiddle } from "@web/components/ui/format";
import { useState } from "react";

/** Transaction signature linking to the explorer (opens in a new tab). */
export function ExplorerLink({ signature, url }: { signature: string; url: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="inline-flex min-h-11 items-center gap-1 underline focus-visible:outline-2 focus-visible:outline-neutral-900"
      aria-label={`View transaction ${signature} on Solana Explorer (opens in a new tab)`}
    >
      <span className="font-mono">{shortenMiddle(signature, 6)}</span>
      <span aria-hidden="true">↗</span>
    </a>
  );
}

/** "12.345678 USDC · Solana Devnet": the actual settlement amount, always with its network. */
export function UsdcAmount({ amount, network }: { amount: string; network: string }) {
  return (
    <span className="tabular-nums">
      {formatUsdc(amount)} USDC <span className="text-neutral-500">· {networkLabel(network)}</span>
    </span>
  );
}

/** Shortened address with a Copy button (full value goes to the clipboard and the label). */
export function CopyShort({ value, label }: { value: string; label: string }) {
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
      className="inline-flex min-h-11 items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-neutral-900"
      aria-label={`${label}: ${value}`}
      title={value}
    >
      <span className="font-mono text-sm">{shortenMiddle(value, 4)}</span>
      <span className="text-neutral-500 text-xs" aria-live="polite">
        {state === "copied" ? "Copied" : state === "failed" ? "Copy failed" : "Copy"}
      </span>
    </button>
  );
}
