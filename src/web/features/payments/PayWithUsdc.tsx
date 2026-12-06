import { useSignTransaction, useWallets } from "@privy-io/react-auth/solana";
import type { PaymentStatusDto, PreparePaymentResponse, QuoteDto } from "@shared/schemas/payment";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@web/components/ui/Button";
import { Card } from "@web/components/ui/Card";
import { DevnetBadge, networkLabel } from "@web/components/ui/DevnetBadge";
import { errorMessage } from "@web/components/ui/form-errors";
import { formatDateTime, formatFiat, formatUsdc, trimDecimal } from "@web/components/ui/format";
import { useMe } from "@web/features/home/useMe";
import { ApiRequestError } from "@web/lib/api";
import { useApi } from "@web/lib/useApi";
import { base64ToBytes, bytesToBase64, describeError, isUserCancel } from "@web/lib/wallet-signing";
import { useEffect, useRef, useState } from "react";
import { CopyShort, ExplorerLink, UsdcAmount } from "./PaymentBits";
import { reasonLabel, TERMINAL_PROGRESS } from "./payment-labels";
import { useSecondsLeft } from "./useSecondsLeft";

type ErrorInfo = { message: string; code?: string; step?: string; detail?: string };

type Tracking = {
  reference: string;
  usdcAmount: string;
  network: string;
  /** Status returned by submit. Null when submit's outcome is unknown and verify must decide. */
  initial: PaymentStatusDto | null;
};

const FINALITY_LABEL = "Waiting for Solana finality (~15–30 s)…";

/**
 * Quote → prepare → sign in Privy → submit → poll verify. Shared by public checkout (receivables)
 * and bill payment (payables). The server decides paid/review; this component only displays it.
 * Must be rendered for a signed-in Privy user (prepare/submit need the payer's token).
 */
export function PayWithUsdc({
  getQuote,
  onSettled,
  payerLabel = "Paying from your wallet",
}: {
  getQuote: () => Promise<QuoteDto>;
  onSettled?: (status: PaymentStatusDto) => void;
  payerLabel?: string;
}) {
  const api = useApi();
  const queryClient = useQueryClient();
  const { wallets } = useWallets();
  const { signTransaction } = useSignTransaction();

  const [quote, setQuote] = useState<QuoteDto | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [working, setWorking] = useState<string | null>(null);
  const [prepared, setPrepared] = useState<PreparePaymentResponse | null>(null);
  const [tracking, setTracking] = useState<Tracking | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);

  const secondsLeft = useSecondsLeft(quote && !tracking ? quote.expiresAt : null);
  const quoteExpired = secondsLeft === 0;

  // Polling lives in a query (not the click handler) so it survives re-renders, focus changes and
  // token refreshes; a long async loop in the handler stalled on iOS.
  const status = useQuery({
    queryKey: ["payment-status", tracking?.reference ?? null],
    queryFn: () =>
      api<PaymentStatusDto>("/payments/verify", {
        method: "POST",
        body: JSON.stringify({ reference: tracking?.reference }),
      }),
    enabled: tracking !== null,
    initialData: () => tracking?.initial ?? undefined,
    initialDataUpdatedAt: 0, // stale at once, so the first verify runs immediately
    refetchInterval: (q) =>
      q.state.data && TERMINAL_PROGRESS.has(q.state.data.status) ? false : 3_000,
    retry: 2,
  });
  const current = tracking ? status.data : undefined;
  const terminal = current && TERMINAL_PROGRESS.has(current.status) ? current : null;

  const settledRef = useRef<string | null>(null);
  useEffect(() => {
    if (!terminal || settledRef.current === terminal.reference) return;
    settledRef.current = terminal.reference;
    void queryClient.invalidateQueries({ queryKey: ["me"] });
    onSettled?.(terminal);
  }, [terminal, onSettled, queryClient]);

  const paymentInFlight = tracking !== null && !terminal;
  const busy = quoting || working !== null || paymentInFlight;

  async function requestQuote() {
    if (quoting || working !== null || paymentInFlight) return;
    setError(null);
    setTracking(null);
    setPrepared(null);
    setQuote(null);
    setQuoting(true);
    try {
      setQuote(await getQuote());
    } catch (err) {
      console.error("[pay-usdc] quote failed:", err);
      setError({
        message: errorMessage(err, "Couldn't get a quote. Please try again."),
        step: "quote",
        detail: describeError(err),
        ...(err instanceof ApiRequestError ? { code: err.error.code } : {}),
      });
    } finally {
      setQuoting(false);
    }
  }

  async function pay() {
    if (!quote || busy || quoteExpired) return;
    setError(null);
    setPrepared(null);
    let step = "prepare";
    try {
      setWorking("Preparing…");
      const prep = await api<PreparePaymentResponse>("/payments/prepare", {
        method: "POST",
        body: JSON.stringify({ reference: quote.reference }),
      });
      setPrepared(prep);

      if (prep.network !== "devnet") {
        setError({ message: `Unsupported network: ${prep.network}. Nothing was sent.` });
        return;
      }
      const wallet = wallets.find((w) => w.address === prep.payer);
      if (!wallet) {
        setError({
          message: "Your Privy wallet isn't connected yet. Wait a moment and try again.",
          code: "wallet_not_connected",
        });
        return;
      }

      step = "sign";
      setWorking("Approve in your wallet…");
      const { signedTransaction } = await signTransaction({
        transaction: base64ToBytes(prep.transaction),
        wallet,
        chain: "solana:devnet",
      });

      step = "submit";
      setWorking("Sending…");
      const base = {
        reference: prep.reference,
        usdcAmount: prep.usdcAmount,
        network: prep.network,
      };
      try {
        const submitted = await api<PaymentStatusDto>("/payments/submit", {
          method: "POST",
          body: JSON.stringify({
            reference: prep.reference,
            signedTransaction: bytesToBase64(signedTransaction),
          }),
        });
        setTracking({ ...base, initial: submitted });
      } catch (err) {
        // A 4xx means the server refused it (nothing broadcast). Otherwise the transaction may have
        // reached Solana anyway, so let verify decide instead of inviting a second payment.
        if (err instanceof ApiRequestError && err.status < 500) throw err;
        console.error("[pay-usdc] submit outcome unknown, verifying:", err);
        setTracking({ ...base, initial: null });
      }
    } catch (err) {
      const detail = describeError(err);
      const code = err instanceof ApiRequestError ? err.error.code : undefined;
      const message =
        err instanceof ApiRequestError
          ? err.message
          : step === "sign" && isUserCancel(detail)
            ? "You cancelled the approval. Nothing was sent."
            : step === "sign"
              ? "Signing failed. Nothing was sent."
              : "Something went wrong. Nothing was sent.";
      console.error(`[pay-usdc] failed at ${step}:`, err);
      if (code === "quote_expired") setQuote(null);
      setError({ message, step, detail, ...(code ? { code } : {}) });
    } finally {
      setWorking(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <PayerWallet label={payerLabel} />

      {tracking ? (
        <div aria-live="polite">
          <TrackingPanel
            tracking={tracking}
            status={current}
            checkError={status.isError && !terminal ? status.error : null}
            onCheckNow={() => void status.refetch()}
            onNewQuote={() => void requestQuote()}
          />
        </div>
      ) : quote ? (
        <QuoteCard
          quote={quote}
          secondsLeft={secondsLeft}
          busy={busy}
          working={working}
          onPay={() => void pay()}
          onNewQuote={() => void requestQuote()}
        />
      ) : (
        <Card>
          <Button className="w-full" disabled={busy} onClick={() => void requestQuote()}>
            {quoting ? "Getting quote…" : "Get USDC quote"}
          </Button>
          <p className="mt-2 text-center text-neutral-500 text-xs">
            We'll calculate the exact USDC amount from the current CoinGecko price. A quote is valid
            for 60 seconds.
          </p>
        </Card>
      )}

      {prepared?.createsRecipientAccount && (working !== null || paymentInFlight) && (
        <p className="text-neutral-600 text-xs">
          Includes a one-time network rent for the recipient's USDC account (paid in SOL).
        </p>
      )}

      {error && <PaymentError error={error} />}
    </div>
  );
}

function PayerWallet({ label }: { label: string }) {
  const me = useMe();
  const wallet = me.data?.wallet;
  const balances = me.data?.balances;

  return (
    <div className="flex flex-col gap-1 rounded-xl bg-neutral-50 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-neutral-500 text-xs uppercase tracking-wide">{label}</span>
        <DevnetBadge network={wallet?.network} />
      </div>
      {me.isPending && (
        <p className="text-neutral-500" role="status">
          Loading your wallet…
        </p>
      )}
      {me.isError && (
        <p className="text-neutral-600">
          Couldn't load your wallet.{" "}
          <button
            type="button"
            onClick={() => void me.refetch()}
            className="min-h-11 underline focus-visible:outline-2 focus-visible:outline-neutral-900"
          >
            Retry
          </button>
        </p>
      )}
      {me.data && !wallet && (
        <p className="text-neutral-500" role="status">
          Creating your Solana wallet…
        </p>
      )}
      {wallet && (
        <>
          <CopyShort value={wallet.address} label="Copy your wallet address" />
          <p className="text-neutral-600 tabular-nums">
            {balances
              ? `${formatUsdc(balances.usdc)} USDC · ${balances.sol} SOL for fees`
              : "Balance unavailable"}
          </p>
        </>
      )}
    </div>
  );
}

function QuoteCard({
  quote,
  secondsLeft,
  busy,
  working,
  onPay,
  onNewQuote,
}: {
  quote: QuoteDto;
  secondsLeft: number | null;
  busy: boolean;
  working: string | null;
  onPay: () => void;
  onNewQuote: () => void;
}) {
  const expired = secondsLeft === 0;
  const currency = quote.invoiceCurrency.toUpperCase();

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Payment quote</h3>
        <DevnetBadge network={quote.network} />
      </div>

      <div>
        <p className="font-semibold text-3xl tabular-nums">
          {formatUsdc(quote.usdcAmount)}{" "}
          <span className="font-medium text-base text-neutral-500">USDC</span>
        </p>
        <p className="text-neutral-500 text-sm">USDC · {networkLabel(quote.network)}</p>
      </div>

      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 [&_dd]:[overflow-wrap:anywhere] gap-y-1 text-sm">
        <dt className="text-neutral-500">Covers</dt>
        <dd className="text-right tabular-nums">
          {formatFiat(quote.invoiceTotal, quote.invoiceCurrency)}
        </dd>
        <dt className="text-neutral-500">Reference rate</dt>
        <dd className="text-right tabular-nums">
          1 USDC ≈ {trimDecimal(quote.usdcPrice)} {currency}
          <span className="block text-neutral-500 text-xs">CoinGecko, indicative</span>
        </dd>
        <dt className="text-neutral-500">Price time</dt>
        <dd className="text-right">{formatDateTime(quote.priceSourceAt)}</dd>
        <dt className="self-center text-neutral-500">Recipient</dt>
        <dd className="text-right">
          <CopyShort value={quote.recipient} label="Copy recipient wallet address" />
        </dd>
      </dl>

      {expired ? (
        <div className="flex flex-col gap-2" aria-live="polite">
          <p className="font-medium text-amber-800 text-sm">Quote expired</p>
          <Button className="w-full" onClick={onNewQuote} disabled={busy}>
            Get a new quote
          </Button>
        </div>
      ) : (
        <>
          <p className="text-neutral-600 text-sm tabular-nums" role="timer">
            Valid for {secondsLeft ?? "–"} s
          </p>
          <Button className="w-full" onClick={onPay} disabled={busy}>
            {working ?? `Pay ${formatUsdc(quote.usdcAmount)} USDC`}
          </Button>
          {working && (
            <p className="text-center text-neutral-600 text-sm" role="status">
              {working}
            </p>
          )}
        </>
      )}
      <p className="text-neutral-500 text-xs">
        You send exactly the USDC amount above. The {currency} value is indicative. You approve the
        transfer in your wallet; nothing moves without your approval.
      </p>
    </Card>
  );
}

function TrackingPanel({
  tracking,
  status,
  checkError,
  onCheckNow,
  onNewQuote,
}: {
  tracking: Tracking;
  status: PaymentStatusDto | undefined;
  checkError: Error | null;
  onCheckNow: () => void;
  onNewQuote: () => void;
}) {
  const amount = <UsdcAmount amount={tracking.usdcAmount} network={tracking.network} />;
  const sig =
    status?.signature && status.explorerUrl ? (
      <ExplorerLink signature={status.signature} url={status.explorerUrl} />
    ) : null;

  if (status?.status === "paid") {
    return (
      <Card className="flex flex-col gap-2 border-green-200 bg-green-50">
        <p className="font-semibold text-green-900">Payment verified on-chain</p>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 [&_dd]:[overflow-wrap:anywhere] gap-y-1 text-sm">
          <dt className="text-neutral-600">Amount</dt>
          <dd className="text-right">
            <UsdcAmount
              amount={status.receivedUsdc ?? tracking.usdcAmount}
              network={tracking.network}
            />
          </dd>
          {sig && (
            <>
              <dt className="self-center text-neutral-600">Transaction</dt>
              <dd className="text-right">{sig}</dd>
            </>
          )}
        </dl>
      </Card>
    );
  }

  if (status?.status === "review") {
    return (
      <Card className="flex flex-col gap-2 border-amber-200 bg-amber-50">
        <p className="font-semibold text-amber-900">
          Payment received but needs review: {reasonLabel(status.reason)}.
        </p>
        <p className="text-amber-900 text-sm">
          Don't pay again. The business will check this payment and follow up.
        </p>
        {status.receivedUsdc && (
          <p className="text-sm">
            Received: <UsdcAmount amount={status.receivedUsdc} network={tracking.network} />
          </p>
        )}
        {sig}
      </Card>
    );
  }

  if (status?.status === "failed") {
    return (
      <Card className="flex flex-col gap-2 border-red-200 bg-red-50">
        <p className="font-semibold text-red-800">The transaction failed. Nothing was sent.</p>
        {sig}
        <Button className="w-full" onClick={onNewQuote}>
          Try again
        </Button>
        <p className="text-neutral-600 text-xs">Trying again gets a fresh quote.</p>
      </Card>
    );
  }

  if (status?.status === "expired") {
    return (
      <Card className="flex flex-col gap-2">
        <p className="font-semibold">The quote expired before a payment arrived.</p>
        <p className="text-neutral-600 text-sm">Nothing was sent.</p>
        <Button className="w-full" onClick={onNewQuote}>
          Get a new quote
        </Button>
      </Card>
    );
  }

  return (
    <Card className="flex flex-col gap-2">
      <p className="font-semibold">
        {status ? FINALITY_LABEL : "Checking whether the transaction reached Solana…"}
      </p>
      <p className="text-sm">{amount}</p>
      {sig}
      <p className="text-neutral-500 text-xs">
        Don't pay again while this is pending. It's verified in the background even if you close
        this page.
      </p>
      {checkError && (
        <p className="text-amber-800 text-sm">
          Couldn't check the status ({errorMessage(checkError, "network error")}). Retrying…{" "}
          <button
            type="button"
            onClick={onCheckNow}
            className="min-h-11 underline focus-visible:outline-2 focus-visible:outline-neutral-900"
          >
            Check now
          </button>
        </p>
      )}
    </Card>
  );
}

function PaymentError({ error }: { error: ErrorInfo }) {
  const insufficient = error.code === "insufficient_usdc" || error.code === "insufficient_sol";
  return (
    <div className="text-sm" role="alert">
      <p className="text-red-700">{error.message}</p>
      {insufficient && (
        <p className="mt-1 text-neutral-700">
          Your wallet (shown above) needs enough Devnet USDC to cover the amount, plus a little
          Devnet SOL for network fees. These are free test tokens: get USDC from{" "}
          <a
            href="https://faucet.circle.com/"
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            faucet.circle.com
          </a>{" "}
          (Solana Devnet) and SOL from{" "}
          <a
            href="https://faucet.solana.com/"
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            faucet.solana.com
          </a>
          , then get a new quote.
        </p>
      )}
      {error.code === "payment_in_progress" && (
        <p className="mt-1 text-neutral-700">
          Another payment for this invoice is still being confirmed. Wait about 30 seconds, then
          refresh the page. Don't pay again until it settles.
        </p>
      )}
      {error.code === "no_wallet" && (
        <p className="mt-1 text-neutral-700">
          Your Solana wallet is still being created. Wait a moment and try again.
        </p>
      )}
      {error.detail && (
        <details className="mt-1 text-neutral-500">
          <summary className="min-h-11 cursor-pointer py-2">Details (step: {error.step})</summary>
          <pre className="whitespace-pre-wrap break-all text-xs">{error.detail}</pre>
        </details>
      )}
    </div>
  );
}
