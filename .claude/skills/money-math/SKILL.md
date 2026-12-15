---
name: money-math
description: Rules and test cases for all monetary calculations in this app — base units for USDC, SOL and MYRC from the token registry, fiat minor-unit rounding (incl. zero- and three-decimal currencies), converting a fiat sale total to an asset amount (rounded up), the at-par rule and peg bands for stablecoins, stale or missing price blocks, valuation at settlement, decimal.js sums in analytics, and money in CSV exports. Use whenever writing or reviewing code in src/shared/money, src/shared/tokens.ts, product prices, cart pricing, quotes, settlement valuation, analytics, exports, or anything that parses, formats, stores or compares money.
---

# Money math

Pure functions live in `src/shared/money/` with colocated `*.test.ts`. The Worker is the source of truth. The web app may use them for display, but the server always recalculates, and cart prices come from the DB, never the client.

## Representations
| Kind | In code | Across API / GraphQL / DB |
|---|---|---|
| Fiat amount (prices, totals) | `Decimal` (decimal.js) | decimal string, e.g. `"12.50"`; Postgres `numeric(20,3)` |
| Price (1 unit of an asset in X) | `Decimal` | decimal string; Postgres `numeric` |
| USDC, MYRC amount | `bigint` base units (1 = 1_000_000n) | integer string; Postgres `numeric(20,0)` |
| SOL amount | `bigint` lamports (1 SOL = 1_000_000_000n) | integer string; Postgres `numeric(20,0)` |
| Stock, quantities | `number` (integers) | integer; they're counts, not money |

- Never `parseFloat`, `Number(x)` or `+x` a money value, and never do money arithmetic on `number`.
- decimal.js is configured once in `money/decimal.ts` (a clone with `precision: 40`). Import `Decimal` from there, never from `decimal.js` directly. `parseDecimal` rejects exponents, `NaN` and spaces. `decimalFromApiNumber` turns a CoinGecko JSON number into a `Decimal` via its shortest string form.
- Hasura returns `numeric` as a string. Keep it a string until it's parsed into `Decimal` or `bigint`.

## Assets (`src/shared/tokens.ts`, `money/asset.ts`)
- Decimals come from the registry `PAY_TOKENS`: USDC 6, SOL 9, MYRC 6. Never hard-code them; call `assetDecimals(asset)`.
- `baseUnitsToDecimalString(units, asset)` always writes the asset's full scale (`"1.500000"` USDC, `"0.001500000"` SOL).
- `decimalStringToBaseUnits(value, asset)` rejects more decimal places than the asset has, rather than rounding.
- `money/usdc.ts` holds older USDC-only helpers. New code uses the asset helpers.

## Fiat rounding (`money/fiat.ts`)
- `roundFiat` rounds half-up to the currency's ISO 4217 minor units (`src/shared/currencies`): JPY/KRW/VND/IDR… = 0, most = 2, KWD/BHD/OMR… = 3.
- `formatFiatAmount` writes a fixed-scale string ("1000.00", "160000", "12.500").
- A currency with no metadata is refused (`fiatMinorUnits` throws), never defaulted to 2.
- Product and custom-line prices must already fit the currency's minor units (`assertPriceFits` in `services/products.ts`). A price is never rounded silently.
- Line total = unit price × qty; sale total = the sum of line totals. `insert_sale_lines` re-checks both in Postgres.

## Fiat → asset (`fiatToAssetBaseUnits`)
```
baseUnits = ceil(fiatTotal / priceOfOneUnitInFiat × 10^decimals)    # ALWAYS round UP: never short
```
- Divide in `Decimal`, then `toDecimalPlaces(0, Decimal.ROUND_CEIL)`, then `BigInt(x.toFixed(0))`.
- It throws on a zero, negative or non-finite price or total.
- The payment request freezes the result (`amount_base_units`) with the price and `price_at` it used. The amount is fixed for the request's life (`PAY_REQUEST_TTL_SECONDS`); a requote is a new request.

## Price rules (`services/market.ts` → `getAssetPrices`, `priceForQuote`)
- One CoinGecko `simple/price` call prices every registry asset in the sale currency plus each stablecoin's peg currency.
- A missing or nonpositive price leaves the asset out; it is never substituted. Quoting it is a 503 `price_unavailable`.
- A price older than `PRICE_MAX_AGE_SECONDS` is a 503 `price_stale`.
- **Peg band:** a stablecoin's price in its peg currency must sit inside its band, or the quote is a 409 `stablecoin_depegged`. USDC/USD: `USDC_DEPEG_MIN/MAX` (0.99–1.01). MYRC/MYR: `MYRC_DEPEG_MIN/MAX` (0.97–1.03). A missing peg price is a 503.
- **At par:** when the sale currency is the stablecoin's peg currency (a ringgit sale paid in MYRC, a dollar sale in USDC), the price is exactly 1 and `at_par` is stored. It is still issued only after a fresh, in-band price.
- `money/peg.ts` (`stablecoinPegCheck`) is a warning-only cross-check of USDC against other dollar stablecoins. It never changes a price.

## Swap-token amounts (`money/swap.ts`, `services/swap.ts`)
- The merchant's amount N is the ordinary USDC quote above. The customer's token amount is `tokenInForUsdc`: N × usdcUsd ÷ tokenUsd × (1 + (`SWAP_SLIPPAGE_BPS` + `SWAP_BUFFER_BPS`)/10,000), **rounded up** to the token's base units (BONK 5 dp, ZEC 8 dp, the rest 6). Prices are CoinGecko on-chain USD prices of the real Mainnet mints, parsed with decimal.js.
- `deviationBps` compares a route's implied price (`impliedTokenUsd`) or a Devnet pool's spot price (`whirlpoolPrice`) with CoinGecko's. `whirlpoolSwapOut` estimates a Whirlpool swap's output at its current liquidity after the fee; the Devnet route refuses when it is below N.
- Pool setup math (`sqrtPriceAtTick`, `tickAtSqrtPrice`, `alignTick`, `liquidityForAmountA/B`, `amountsForLiquidity`) is bigint Q64.64, like Orca's program. Ticks are integers, not money.
- The request's estimate is indicative; the exact token amount is computed when the wallet scans, and the chain's figure is stored on the payment (`paid_base_units`).

## Valuation
- **Indicative** (display): `assetToIndicativeFiat(amount, price, currency)` → a fixed-scale string in the currency's minor units ("2.5" SOL at 600 MYR → `"1500.00"`). Show it with "≈", next to the exact asset amount and the network.
- **At settlement** (`services/settlement.ts`): the received amount × a fresh market price in the sale currency, stored on the payment (`value_currency`, `value_price`, `value_amount`, `value_at`). Written once and never recomputed (`payments` is immutable). If the price is stale or missing, the value stays null rather than a guess.
- Valuation uses the market price even for an at-par quote, so a ringgit sale paid in MYRC may be valued slightly off its total.

## Analytics (`services/analytics.ts`)
- Only paid sales count, in the merchant's base currency (`reporting_currency`). Sales in other currencies are converted at CoinGecko's current fiat rate (`getFiatRates`: USDC-in-base ÷ USDC-in-code, fresh only), listed in `converted` with the rate; a currency with no fresh rate is left out and listed in `otherCurrencies`. Sales themselves are never rewritten.
- Sum with `Decimal`, then format with `formatFiatAmount`. Average order = gross ÷ orders, rounded to minor units; zero with no orders.
- Asset totals sum `bigint` base units, then convert with `baseUnitsToDecimalString`.
- At most 5,000 rows (`ANALYTICS_ROW_CAP`); past it, `truncated: true`.

## CSV exports (`services/exports.ts`, `lib/csv.ts`)
- Fiat columns go through `formatPrice` (the currency's minor units). Asset amounts use `baseUnitsToDecimalString` (full scale). No currency symbols or grouping, so spreadsheets read numbers.
- Money and date columns are `value` cells (not formula-guarded). Text cells starting with `= + - @`, tab or CR get a leading `'`.
- Values are the ones frozen at the sale and at settlement, tax included (`sales.csv` has the sale's tax columns). No tax filing.

## Store tax (`shared/money/tax.ts`)
- One store-wide rule (`TaxRule`: rate as a decimal string, `inclusive`), read from the DB in `priceCart`, never from the client.
- Computed **once per sale** on the line total, rounded half-up to the currency's minor units. Added: `tax = round(lines × r/100)`, `total = lines + tax`. Included: `tax = round(lines × r/(100+r))`, `subtotal = lines − tax`, total unchanged.
- A sale stores `tax_amount` and the rule it used; subtotal = total − tax_amount. Overview gross is before tax; payment breakdowns include it.
- Tests: MYR added, SGD inclusive, JPY (0 dp) both modes, KWD (3 dp), half-up at the boundary, a 0 % or null rule, rejected rates.

## Formatting (web, `features/commerce/format.ts`, `components/ui/format.ts`)
- `formatAssetAmount` groups digits and trims trailing zeros; stablecoins keep at least 2 dp. Show the asset and network with it, e.g. `25.00 USDC · Solana`.
- Fiat goes through `Intl.NumberFormat` with the currency's minor units. Pass a string, or convert with `Number()` **only at the final display step**.

## Required tests
- Asset helpers: full-scale formatting for 6- and 9-dp assets and MYRC's registry decimals; parsing that rejects extra precision.
- Fiat → asset: rounds up, an exact division isn't bumped, JPY (0 dp) and KWD (3 dp) totals, rejects zero or negative prices and totals.
- Fiat rounding: half-up, JPY/EUR/KWD minor units, unknown codes refused.
- Quotes: at par for a peg-currency sale, priced otherwise; a stale, missing or nonpositive price blocks; a depegged stablecoin blocks with 409.
- Settlement value captured once, null when the price is stale.
- Analytics sums and the other-currency split; CSV escaping, BOM, CRLF and the formula guard.
- A string → Decimal → string round trip keeps precision for large values (e.g. `"999999999999.99"`).
