import { useSignTransaction, useWallets } from "@privy-io/react-auth/solana";
import type { MeResponse } from "@shared/schemas/me";
import {
  type PrepareTransferResponse,
  prepareTransferInput,
  type TransferStatusResponse,
} from "@shared/schemas/transfer";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiRequestError } from "@web/lib/api";
import { useApi } from "@web/lib/useApi";
import { useEffect, useState } from "react";

type Phase =
  | { kind: "idle" }
  | { kind: "working"; label: string }
  | { kind: "tracking"; prepared: PrepareTransferResponse; status: TransferStatusResponse }
  | { kind: "error"; message: string; step?: string; detail?: string };

const TERMINAL = new Set(["verified", "review", "failed", "expired"]);

/** Phase 0 spike: send Devnet USDC wallet-to-wallet with Privy signing + server verification. */
export function SendTestUsdc({ me }: { me: MeResponse }) {
  const api = useApi();
  const { wallets } = useWallets();
  const { signTransaction } = useSignTransaction();
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });

  const wallet = wallets.find((w) => w.address === me.wallet?.address);
  const [trackedStatus, setTrackedStatus] = useState<string | null>(null);
  const busy =
    phase.kind === "working" ||
    (phase.kind === "tracking" && !TERMINAL.has(trackedStatus ?? phase.status.status));

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const parsed = prepareTransferInput.safeParse({ recipient, amount });
    if (!parsed.success) {
      setPhase({ kind: "error", message: parsed.error.issues.map((i) => i.message).join(". ") });
      return;
    }
    if (!wallet) {
      setPhase({
        kind: "error",
        message: "Your Privy wallet isn't connected yet. Try again in a moment.",
      });
      return;
    }
    setTrackedStatus(null);
    let step = "prepare";
    try {
      setPhase({ kind: "working", label: "Preparing transfer…" });
      const prepared = await api<PrepareTransferResponse>("/transfers/prepare", {
        method: "POST",
        body: JSON.stringify(parsed.data),
      });

      step = "sign";
      setPhase({ kind: "working", label: "Approve in your wallet…" });
      const { signedTransaction } = await signTransaction({
        transaction: base64ToBytes(prepared.transaction),
        wallet,
        chain: "solana:devnet",
      });

      step = "submit";
      setPhase({ kind: "working", label: "Sending…" });
      const status = await api<TransferStatusResponse>("/transfers/submit", {
        method: "POST",
        body: JSON.stringify({
          reference: prepared.reference,
          signedTransaction: bytesToBase64(signedTransaction),
        }),
      });
      // Status polling lives in <StatusPanel> (a query), so it survives re-renders, focus changes
      // and token refreshes instead of depending on this one async call staying alive.
      setPhase({ kind: "tracking", prepared, status });
    } catch (err) {
      const detail = describeError(err);
      const message =
        err instanceof ApiRequestError
          ? err.message
          : /reject|cancel|denied|closed/i.test(detail)
            ? "You cancelled the approval. Nothing was sent."
            : step === "sign"
              ? "Signing failed. Nothing was sent."
              : "Something went wrong. Nothing was sent unless a transaction link appears below.";
      console.error(`[send-test-usdc] failed at ${step}:`, err);
      setPhase({ kind: "error", message, step, detail });
    }
  }

  return (
    <div className="rounded-2xl border border-neutral-200 bg-white p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Send test USDC</h2>
        <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-900 text-xs">
          Solana {me.wallet?.network} · test tokens
        </span>
      </div>
      <form onSubmit={send} className="mt-3 flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-neutral-600">Recipient Solana address</span>
          <input
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            className="min-h-11 rounded-lg border border-neutral-300 px-3 font-mono text-base"
            placeholder="e.g. 7mqx…kM4p"
            disabled={busy}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-neutral-600">Amount (USDC)</span>
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            className="min-h-11 rounded-lg border border-neutral-300 px-3 tabular-nums"
            placeholder="1.25"
            disabled={busy}
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="min-h-12 rounded-xl bg-neutral-900 px-4 font-medium text-white disabled:opacity-50"
        >
          {phase.kind === "working" ? phase.label : "Review & send"}
        </button>
      </form>

      {phase.kind === "error" && (
        <div className="mt-3 text-sm" role="alert">
          <p className="text-red-700">{phase.message}</p>
          {phase.detail && (
            <details className="mt-1 text-neutral-500">
              <summary className="min-h-11 cursor-pointer py-2">
                Details (step: {phase.step})
              </summary>
              <pre className="whitespace-pre-wrap break-all text-xs">{phase.detail}</pre>
            </details>
          )}
        </div>
      )}
      {phase.kind === "tracking" && (
        <StatusPanel
          key={phase.prepared.reference}
          prepared={phase.prepared}
          initial={phase.status}
          onStatus={setTrackedStatus}
        />
      )}
    </div>
  );
}

const STATUS_COPY: Record<TransferStatusResponse["status"], string> = {
  awaiting_signature: "Waiting for signature",
  pending: "Sent, waiting for finality…",
  verified: "Verified on-chain ✓",
  review: "Needs review",
  failed: "Failed",
  expired: "Expired: not sent in time. Prepare again.",
};

function StatusPanel({
  prepared,
  initial,
  onStatus,
}: {
  prepared: PrepareTransferResponse;
  initial: TransferStatusResponse;
  onStatus: (status: string) => void;
}) {
  const api = useApi();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["transfer-status", prepared.reference],
    queryFn: () =>
      api<TransferStatusResponse>("/transfers/status", {
        method: "POST",
        body: JSON.stringify({ reference: prepared.reference }),
      }),
    initialData: initial,
    initialDataUpdatedAt: 0, // treat as stale so polling starts right away
    // The server checks the chain at `finalized` (typically ~15–30 s on Devnet).
    refetchInterval: (q) => (q.state.data && TERMINAL.has(q.state.data.status) ? false : 3_000),
    retry: 2,
  });
  const status = query.data;

  useEffect(() => {
    onStatus(status.status);
    if (TERMINAL.has(status.status)) void queryClient.invalidateQueries({ queryKey: ["me"] });
  }, [status.status, onStatus, queryClient]);

  return (
    <div className="mt-4 rounded-xl bg-neutral-50 p-3 text-sm" aria-live="polite">
      <p className="font-medium">{STATUS_COPY[status.status]}</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-neutral-600">
        <dt>Amount</dt>
        <dd className="tabular-nums">{prepared.amount} USDC</dd>
        <dt>To</dt>
        <dd className="break-all font-mono text-xs">{prepared.recipient}</dd>
        <dt>Reference</dt>
        <dd className="break-all font-mono text-xs">{prepared.reference}</dd>
        {status.reason && (
          <>
            <dt>Reason</dt>
            <dd>{status.reason.replaceAll("_", " ")}</dd>
          </>
        )}
      </dl>
      {query.isError && !TERMINAL.has(status.status) && (
        <p className="mt-2 text-amber-800">
          Couldn't check the status ({describeError(query.error)}). Retrying…{" "}
          <button type="button" onClick={() => void query.refetch()} className="min-h-11 underline">
            Check now
          </button>
        </p>
      )}
      {status.explorerUrl && (
        <a
          href={status.explorerUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-block underline"
        >
          View on Solana Explorer
        </a>
      )}
    </div>
  );
}

/** Readable error text for the Details panel. Never contains secrets (client-side errors only). */
function describeError(err: unknown): string {
  if (err instanceof ApiRequestError)
    return `${err.status} ${err.error.code}: ${err.error.message}`;
  if (err instanceof Error) {
    const extra =
      (err as { code?: unknown; cause?: unknown }).code ?? (err as { cause?: unknown }).cause;
    return `${err.name}: ${err.message}${extra ? ` (${String(extra)})` : ""}`;
  }
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

function base64ToBytes(value: string): Uint8Array {
  const bin = atob(value);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}
