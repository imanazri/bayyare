// Quote creation — PLAN §9, .claude/skills/money-math. A quote fixes an exact USDC amount for an
// issued invoice/bill for QUOTE_TTL_SECONDS, from a fresh CoinGecko reference price:
//   usdc = ceil(total / price(USDC in invoice currency), 6 dp). Never underquotes.
// Refuses missing, stale or nonpositive prices and a depegged USDC (USD price outside the band).
import { Decimal, parseDecimal } from "@shared/money/decimal";
import { quoteUsdcBaseUnits, usdcBaseUnitsToDecimalString } from "@shared/money/usdc";
import type { QuoteDto } from "@shared/schemas/payment";
import type { NhostClient } from "../adapters/nhost/client";
import type { InvoiceRecord } from "../adapters/nhost/invoices";
import { insertQuote, type QuoteRecord } from "../adapters/nhost/payments";
import { associatedTokenAddress } from "../adapters/solana/transfer";
import { AppError } from "../middleware/errors";
import { withDb } from "./db";
import { getUsdcReferencePrices, type MarketDeps } from "./market";
import { newReference } from "./solana-tx";

export type QuoteDeps = {
  db: NhostClient;
  market: MarketDeps;
  kv: Pick<KVNamespace, "get" | "put" | "delete">;
  network: string;
  usdcMint: string;
  ttlSeconds: number;
  depegMin: Decimal;
  depegMax: Decimal;
  now?: () => Date;
};

export function quoteDepsFromEnv(env: Env, db: NhostClient, market: MarketDeps): QuoteDeps {
  return {
    db,
    market,
    kv: env.CACHE,
    network: env.SOLANA_NETWORK,
    usdcMint: env.USDC_MINT,
    ttlSeconds: Number.parseInt(env.QUOTE_TTL_SECONDS, 10) || 60,
    depegMin: parseDecimal(env.USDC_DEPEG_MIN),
    depegMax: parseDecimal(env.USDC_DEPEG_MAX),
  };
}

/** Set on submit, cleared when the payment resolves: blocks double-paying while one is in flight. */
export const inflightKey = (invoiceId: string) => `invoice-inflight:v1:${invoiceId}`;
export const INFLIGHT_TTL_SECONDS = 180;

export function toQuoteDto(q: QuoteRecord): QuoteDto {
  return {
    reference: q.reference,
    invoiceCurrency: q.invoiceCurrency,
    invoiceTotal: q.invoiceTotal,
    usdcAmount: usdcBaseUnitsToDecimalString(BigInt(q.tokenAmountBaseUnits)),
    usdcBaseUnits: q.tokenAmountBaseUnits,
    usdcPrice: q.referencePrice,
    priceSourceAt: q.sourceTimestamp,
    createdAt: q.createdAt,
    expiresAt: q.expiresAt,
    recipient: q.recipient,
    network: q.network,
    mint: q.mint,
  };
}

export async function createQuote(deps: QuoteDeps, inv: InvoiceRecord): Promise<QuoteDto> {
  if (inv.status !== "open" || !inv.recipientWallet) {
    throw new AppError(
      409,
      "invoice_not_payable",
      inv.status === "paid"
        ? "This invoice is already paid"
        : `This invoice is ${inv.status} and can't be paid`,
    );
  }
  if (await deps.kv.get(inflightKey(inv.id))) {
    throw new AppError(
      409,
      "payment_in_progress",
      "A payment for this invoice is still being confirmed on Solana. Wait a moment and refresh.",
    );
  }

  const prices = await getUsdcReferencePrices(deps.market, [inv.currency]);
  if (prices.stale) {
    throw new AppError(
      503,
      "price_stale",
      "The reference price is out of date. Try again shortly.",
    );
  }
  const usd = parseDecimal(prices.prices.usd ?? "0");
  if (usd.lt(deps.depegMin) || usd.gt(deps.depegMax)) {
    throw new AppError(
      409,
      "usdc_depegged",
      `USDC is trading at ${usd.toFixed(4)} USD, outside the safe band, so quotes are paused`,
    );
  }
  const priceStr = prices.prices[inv.currency];
  const price = priceStr ? parseDecimal(priceStr) : new Decimal(0);
  if (!price.gt(0))
    throw new AppError(503, "price_unavailable", "No valid USDC price for this currency");

  const baseUnits = quoteUsdcBaseUnits(parseDecimal(inv.total), price);
  const now = deps.now?.() ?? new Date();
  const quote = await withDb(async () =>
    insertQuote(deps.db, {
      invoiceId: inv.id,
      reference: newReference(),
      recipient: inv.recipientWallet as string,
      recipientAta: await associatedTokenAddress(inv.recipientWallet as string, deps.usdcMint),
      mint: deps.usdcMint,
      network: deps.network,
      tokenAmountBaseUnits: baseUnits.toString(),
      invoiceCurrency: inv.currency,
      invoiceTotal: inv.total,
      referencePrice: priceStr as string,
      usdPrice: usd.toFixed(),
      sourceTimestamp: prices.sourceUpdatedAt,
      expiresAt: new Date(now.getTime() + deps.ttlSeconds * 1000).toISOString(),
    }),
  );
  return toQuoteDto(quote);
}
