import { usePrivy } from "@privy-io/react-auth";
import { Button } from "@web/components/ui/Button";
import { Card } from "@web/components/ui/Card";
import { DevnetBadge } from "@web/components/ui/DevnetBadge";
import { useLocation, useNavigate } from "react-router";
import { LandingPosDemo } from "./LandingPosDemo";

// Public one-pager shown to signed-out visitors (AuthGate). Claims follow PLAN §16: the advantage
// is verified USDC settlement and reuse, not "cheaper than banks".

const STEPS = [
  {
    title: "Create an invoice",
    body: "Add line items, discount and tax in your customer's currency: USD, EUR, JPY or any fiat currency CoinGecko lists.",
  },
  {
    title: "Share the payment link",
    body: "Your customer opens it, sees the exact USDC amount locked for 60 seconds, and approves the payment.",
  },
  {
    title: "Get paid, automatically",
    body: "Once the transfer is final on Solana, the invoice is marked paid and the income is recorded in your home currency.",
  },
] as const;

const BENEFITS = [
  {
    title: "Invoice in any currency",
    body: "Bill each customer in their own currency. They always see the exact USDC amount before they pay.",
  },
  {
    title: "Settle in one currency",
    body: "Every payment lands as USDC in your own wallet. Reuse it to pay suppliers without converting back and forth.",
  },
  {
    title: "Paid means verified",
    body: "Payments are checked on-chain against the invoice before it's marked paid. No screenshots, no pasting transaction hashes.",
  },
  {
    title: "Books in your home currency",
    body: "Income and expenses are valued in your home currency at the moment each payment settles.",
  },
  {
    title: "Your wallet, your approval",
    body: "A Solana wallet is created when you sign in. Nothing leaves it unless you approve the transfer.",
  },
  {
    title: "Customers don't need an account",
    body: "Payers open your link and sign in with Google or email to pay. No business profile, no app to install.",
  },
] as const;

export function LandingPage() {
  const { login } = usePrivy();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  /** Go to `path` (still behind the sign-in gate) and open Privy; once signed in, it renders. */
  const start = (path: string) => {
    if (pathname !== path) navigate(path);
    login();
  };

  return (
    <main className="grid min-h-full grid-cols-[minmax(1.25rem,1fr)_minmax(0,26rem)_minmax(1.25rem,1fr)] gap-y-10 pt-5 pb-12 [&>:not(#pos-demo)]:col-start-2">
      <header className="flex items-center justify-between gap-3">
        <span className="font-semibold tracking-tight">Gecko Payments</span>
        <button
          type="button"
          onClick={() => login()}
          className="min-h-11 shrink-0 px-2 font-medium text-neutral-700 text-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-neutral-900"
        >
          Sign in
        </button>
      </header>

      {/* Hero */}
      <section className="flex flex-col gap-4">
        <div className="self-start">
          <DevnetBadge />
        </div>
        <h1 className="font-semibold text-4xl leading-tight tracking-tight">
          Get paid globally. Pay globally. Manage locally.
        </h1>
        <p className="text-lg text-neutral-600">
          Invoice in any currency, settle in USDC on Solana, and see every payment in your home
          currency.
        </p>
        <div className="flex flex-col gap-2">
          <Button className="min-h-12 w-full text-base" onClick={() => start("/invoices/new")}>
            Send an invoice
          </Button>
          <Button
            variant="secondary"
            className="min-h-12 w-full text-base"
            onClick={() => start("/pay/bills/new")}
          >
            Pay a supplier
          </Button>
        </div>
        <p className="text-neutral-500 text-sm">
          Sign in with Google or email. Your Solana wallet is created automatically; you approve
          every transfer.
        </p>
      </section>

      <LandingPosDemo />

      {/* Example invoice: makes the three currencies concrete. Illustrative, clearly labelled. */}
      <Card className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-neutral-500 text-xs uppercase tracking-wide">Example</p>
          <span className="rounded-full bg-blue-100 px-2 py-0.5 font-medium text-blue-900 text-xs">
            Open
          </span>
        </div>
        <div>
          <p className="font-medium">INV-0001 · Northwind Trading LLC</p>
          <p className="text-neutral-500 text-sm">Website redesign, 1 × USD 2,000.00</p>
        </div>
        <dl className="flex flex-col gap-1 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <dt className="flex-1 basis-24 text-neutral-500">Invoiced in</dt>
            <dd className="ml-auto text-right font-medium tabular-nums [overflow-wrap:anywhere]">
              USD 2,000.00
            </dd>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <dt className="flex-1 basis-24 text-neutral-500">Customer pays</dt>
            <dd className="ml-auto text-right font-medium tabular-nums [overflow-wrap:anywhere]">
              1,999.800020 USDC <span className="text-neutral-500">· Solana</span>
            </dd>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <dt className="flex-1 basis-24 text-neutral-500">You report</dt>
            <dd className="ml-auto text-right tabular-nums [overflow-wrap:anywhere]">
              ≈ MYR 8,799.12
            </dd>
          </div>
        </dl>
        <p className="text-neutral-500 text-xs">
          Illustrative figures. Real quotes use live CoinGecko reference prices and are locked for
          60 seconds.
        </p>
      </Card>

      {/* How it works */}
      <section className="flex flex-col gap-4" aria-labelledby="how">
        <h2 id="how" className="font-semibold text-2xl tracking-tight">
          How it works
        </h2>
        <ol className="flex flex-col gap-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-3">
              <span
                aria-hidden="true"
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-neutral-900 font-semibold text-sm text-white"
              >
                {i + 1}
              </span>
              <div>
                <p className="font-medium">{s.title}</p>
                <p className="text-neutral-600 text-sm">{s.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Benefits */}
      <section className="flex flex-col gap-4" aria-labelledby="why">
        <h2 id="why" className="font-semibold text-2xl tracking-tight">
          Why use it
        </h2>
        <ul className="grid grid-cols-1 gap-3">
          {BENEFITS.map((b) => (
            <li key={b.title}>
              <Card>
                <p className="font-medium">{b.title}</p>
                <p className="mt-1 text-neutral-600 text-sm">{b.body}</p>
              </Card>
            </li>
          ))}
        </ul>
      </section>

      {/* Honest scope */}
      <section
        className="flex flex-col gap-2 text-neutral-600 text-sm"
        aria-labelledby="good-to-know"
      >
        <h2 id="good-to-know" className="font-semibold text-base text-neutral-900">
          Good to know
        </h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Payments settle only in USDC on Solana. Network fees are paid in SOL.</li>
          <li>
            We never hold your money and don't offer bank withdrawals. Your USDC stays in your own
            wallet.
          </li>
          <li>Home-currency values use CoinGecko reference prices and are indicative.</li>
          <li>This demo runs on Solana Devnet with free test tokens. No real money moves.</li>
        </ul>
      </section>

      {/* Closing CTA */}
      <Card className="flex flex-col gap-3 text-center">
        <p className="font-semibold text-lg">Send your first invoice in minutes</p>
        <Button className="min-h-12 w-full text-base" onClick={() => start("/invoices/new")}>
          Send an invoice
        </Button>
        <p className="text-neutral-500 text-xs">No deposit needed to start invoicing.</p>
      </Card>
    </main>
  );
}
