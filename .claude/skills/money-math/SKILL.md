---
name: money-math
description: Rules and test cases for all monetary calculations in this app — invoice/bill line totals, discount and tax, fiat minor-unit rounding (incl. zero- and three-decimal currencies), USDC quote amounts in base units, and reporting-currency valuation. Use whenever writing or reviewing code in src/shared/money, quote creation, invoice totals, dashboard aggregates, or anything that parses, formats, stores or compares money.
---

# Money math

All of this lives in `src/shared/money/` as pure functions with colocated `*.test.ts`. The worker uses them as the source of truth. The web app may use them for previews, but the server always recalculates.

## Representations
| Kind | In code | Across API / GraphQL / DB |
|---|---|---|
| Fiat amount | `Decimal` (decimal.js) | decimal string, e.g. `"1000.00"`; Postgres `numeric` |
| Fiat price (USDC in X) | `Decimal` | decimal string; Postgres `numeric` |
| USDC amount | `bigint` base units (1 USDC = 1_000_000n) | integer string, e.g. `"1086956522"`; Postgres `numeric(20,0)` or `bigint` |
| Quantity | `Decimal` (fractional allowed) | decimal string |

- Never `parseFloat`, `Number(x)` or `+x` a money value, and never do money arithmetic on `number`.
- Configure decimal.js once (`Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP })`) in `money/decimal.ts` and import it from there.
- Hasura returns `numeric` as a string. Keep it a string until it's parsed into `Decimal` or `bigint`.

## Invoice totals (PLAN §11)
For each line: `lineTotal = round_fiat(quantity × unitPrice)`.
```
subtotal  = Σ lineTotal
discount  = round_fiat(subtotal × discountPct / 100)      # or a fixed amount, capped at subtotal
taxable   = subtotal − discount
tax       = round_fiat(taxable × taxPct / 100)            # single user-entered %, applied AFTER discount
total     = taxable + tax
```
- `round_fiat` rounds half-up to the currency's minor units from `src/shared/currencies` (ISO 4217): JPY/KRW/VND/IDR… = 0, most = 2, KWD/BHD/OMR… = 3. If a currency has no metadata, refuse it rather than defaulting to 2.
- Reject negative quantities, prices and percentages, discounts above 100 %, and empty invoices. A zero total can't be issued.

## USDC quote (PLAN §9)
```
usdcPayable  = invoiceTotal / priceUsdcInInvoiceCurrency
baseUnits    = ceil(usdcPayable × 10^6)        # ALWAYS round UP — never underquote
```
- Do the division in `Decimal`, then `toDecimalPlaces(0, Decimal.ROUND_CEIL)` on the ×10^6 value, then `BigInt(x.toFixed(0))`.
- The price must be `> 0`, present, and fresh: `now − source_timestamp ≤ PRICE_MAX_AGE_SECONDS`.
- Depeg guard: block the quote when the USDC/USD price is outside `[USDC_DEPEG_MIN, USDC_DEPEG_MAX]`.
- Store the price and source timestamp with the quote. A quote fixes a token amount. It doesn't guarantee an FX rate.

## Reporting valuation
```
reportingValue = round_fiat_reporting( (settledBaseUnits / 10^6) × priceUsdcInReportingCurrency )
```
- Use the **actual** settled amount, not the quoted one. Capture the price with its own `valuation_timestamp` at settlement and never recompute it later.
- The current wallet valuation is calculated live and shown separately as "indicative".

## Formatting (web)
- Use `Intl.NumberFormat(locale, { style: "currency", currency, minimumFractionDigits: minor, maximumFractionDigits: minor })` and pass a string, or convert with `Number()` **only at the final display step**.
- Show USDC with up to 6 dp and the network label, e.g. `1,086.956522 USDC · Solana Devnet`.

## Required tests (PLAN §14)
- Multiple lines, fractional quantity (e.g. 1.5 × 33.33), discount and tax together, discount before tax.
- Zero-decimal (JPY), three-decimal (KWD), two-decimal (EUR/MYR) rounding.
- The EUR example: 1000 EUR at 0.92 → `1086956522n` base units (1,086.956522 USDC).
- USDC round-up when the division isn't exact, and an exact division that must not be bumped.
- Invalid input: negatives, NaN strings, a zero or negative price, a stale timestamp, a depegged USDC.
- A string → Decimal → string round trip keeps precision for large values (e.g. `"999999999999.99"`).
