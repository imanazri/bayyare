# Hackathon Project Plan — Multi-Currency Business Payments

> Implementation brief for a Claude coding agent. Treat this document as the current scope baseline. Product name is intentionally undecided.

## 1. Product thesis

Build a lightweight, mobile-first financial **web application** for globally connected solopreneurs and micro-businesses to receive international payments, pay overseas suppliers and track cash flow in their preferred fiat currency.

**Tagline:** Get paid globally. Pay globally. Manage locally.

The product separates invoice denomination, settlement asset and reporting currency. Users can invoice in any supported fiat currency, settle exclusively in USDC on Solana, and report income and expenses in their home currency. Privy abstracts wallet creation and authentication; CoinGecko supplies reference market data; Solana executes and verifies transfers.

The economic thesis is to reduce payment friction and unnecessary conversion cycles, particularly when a business receives USDC and reuses it to pay suppliers. Do not claim that every fiat-funded payment is cheaper than a bank transfer or that blockchain finality guarantees fiat payout speed.

## 2. Target users

- Solopreneurs and micro-businesses, typically 1–9 people, with owner-managed finances.
- Initial positioning: Southeast Asia, with international counterparties. This is a market hypothesis, not a restriction on invoice currency selection.
- **Service-based businesses:** independent consultants, freelancers, digital agencies, software studios, creators and micro SaaS operators receiving overseas client payments.
- **Trade-based businesses:** small importers/exporters, independent brands, e-commerce merchants, wholesalers and small manufacturers paying international suppliers for materials and goods.
- Initial users must be willing and able to receive or acquire USDC; counterparties must be able to lawfully transact in USDC. Currency support does not imply legal availability in the associated jurisdiction (especially mainland China).

## 3. Problems and value proposition

| Problem | Product response |
|---|---|
| International invoices are denominated in different currencies | Dynamic fiat currency selection and USDC quotation |
| Traditional transfers may have intermediary fees and delays | Direct, verifiable Solana settlement |
| Manual crypto conversion and reconciliation | CoinGecko quotations and verified invoice references |
| Wallet setup is difficult for non-crypto users | Privy social login and embedded Solana wallets |
| Customer and supplier records are fragmented | Lightweight contact management and invoicing |
| Repeated fiat conversions can be costly | Receive, hold and reuse USDC |
| Owners lack a consolidated view of payments | Home-currency balance and income/expense summary |

## 4. Scope and product decisions

### Must have

- Responsive mobile-browser UI (Safari and Chrome); desktop responsive as a secondary experience. No native app or installation requirement.
- Google login via Privy (other social methods optional), automatically provisioned user-controlled Solana embedded wallet, explicit user approval for transfers.
- Business profile: name, billing details and preferred reporting currency.
- Customer and supplier CRUD through one Contacts module; a contact may have either or both roles.
- Customer invoices with line items, quantities, unit prices, configurable discount and manually entered tax percentages; invoice number, date, due date, currency, totals and status.
- Supplier bills using the same invoice model with payable direction; register bill and pay the supplier's verified wallet address.
- Shareable public invoice payment link; payer can authenticate through Privy if needed, without having to create a business profile.
- Dynamic support for **all fiat currencies returned by CoinGecko**, for invoice/bill denomination and reporting. No hardcoded small currency shortlist. Exclude crypto and non-fiat units from fiat selectors.
- USDC-only settlement on Solana; no asset swaps. SOL is used only for network fees.
- Fresh, time-limited payment quotes; exact token amount and fiat reference valuation before approval.
- Verified transactions and automatic invoice reconciliation; transaction signatures and settlement snapshots.
- Home dashboard: wallet USDC balance and indicative home-currency value, recorded income/expense totals, outstanding invoices/bills, recent activity.
- Basic transfer to an external Solana wallet (user-controlled, no platform fiat off-ramp).

### Stretch goals

- Optional Privy fiat funding via card, Apple Pay, Google Pay or bank transfer where supported. No mandatory onboarding deposit. Real funding only if compatible with chosen jurisdiction, asset, network and provider; otherwise demonstrate with clearly labelled Devnet funding.
- Sponsored Solana transaction fees, subject to strict backend validation and abuse controls. Otherwise provide test SOL to demo wallets for fees.
- Additional social login methods, QR payment links, downloadable PDF invoices, historical charts, enhanced depeg warnings.

### Explicitly out of scope

- Jupiter or any other swap integration; token swaps; multiple settlement assets or chains; proprietary token; custom smart contracts.
- Fiat off-ramp, bank payouts, managed currency exchange, fiat bank balances, lending, escrow, trade financing.
- Native mobile apps, mandatory PWA installation, offline support, push notifications.
- Full accounting/ERP, inventory, shipping/customs, procurement workflows, payroll, automated tax compliance or statutory e-invoicing, complex approval workflows, CRM beyond contacts.
- Production regulatory infrastructure. Prototype is not a licensed payment service or a tax-compliant invoicing guarantee.

## 5. Currency model

| Layer | Rule |
|---|---|
| Invoice/bill currency | Any recognised fiat denomination supported by CoinGecko |
| Settlement | USDC on Solana only |
| Reporting | User-selected supported fiat currency |
| Network fee | SOL |
| Funding | Existing/incoming USDC; optional fiat on-ramp through Privy partners |
| Fiat withdrawal | User handles externally; not provided by application |

Example (illustrative rates): invoice EUR 1,000, USDC/EUR = 0.92, USDC/MYR = 4.40. Required USDC = 1,000 / 0.92 = 1,086.956522 USDC (rounded up to six decimals). Indicative MYR value is RM4,782.61. These are reference values, not executable FX rates. The user receives USDC, not EUR or MYR in a bank account.

## 6. User journeys

### A. Onboarding

1. Open website in mobile browser; sign in with Google via Privy.
2. Provision or retrieve embedded Solana wallet; do not create duplicate wallets on repeated login.
3. Enter business name and home currency. Business billing details can be completed when needed.
4. Arrive at Home; no deposit required to create invoices or receive funds.

### B. Get paid (receivable)

1. Select/create customer; create invoice with items, discount, tax, currency and due date.
2. Issue invoice and share opaque public payment URL.
3. Customer opens link, sees business and invoice details, requests a fresh quote.
4. Backend fetches CoinGecko prices, calculates exact USDC amount, stores immutable quote with expiry and unique Solana reference.
5. Customer authenticates with Privy if using embedded wallet; if balance insufficient, explain funding options. No business profile needed for payer.
6. Customer reviews recipient, token amount, reference rate, expiry and any fees; explicitly authorises transfer.
7. Solana executes transfer; backend verifies finalised transaction against quote.
8. Mark invoice paid atomically, show receipt and record income in reporting currency. No payment screenshots or manual hash entry required in normal flow.

### C. Pay supplier (payable)

1. Select/create supplier; enter bill reference, items or total, currency and due date.
2. Confirm supplier wallet address (do not infer identity from address alone; encourage out-of-band verification for new/changed addresses).
3. Generate USDC quote; show balance and network fees. If insufficient, offer existing external USDC transfer or optional funding integration.
4. User approves transaction through Privy; backend verifies finalised payment and records expense; bill marked paid.

### D. External wallet transfer

User enters and confirms destination, USDC amount and network; signs transfer. Record separately as a wallet transfer, not automatically a business expense. Do not imply a fiat withdrawal.

### E. Optional funding

Use Privy's supported funding flow only after checking provider availability and fees. Funding proceeds to the user's wallet, not a platform-controlled pooled account. On-ramp provider handles its own identity checks and conversion. Top-ups are not income; external transfers are not automatically invoice payments.

## 7. UX and navigation

Five main sections: Home, Invoices, Pay, Contacts, Profile. Public checkout is a separate route; invoice detail/create and contact detail/edit are nested views.

- Home: actual USDC balance, clearly labelled indicative fiat value; Get paid / Pay supplier actions; simple income/expense and outstanding totals; recent activity.
- Invoices: list, create, detail, share link, status (draft/open/paid/void and pending/review states as appropriate).
- Pay: supplier bill list, create, review and settle; external transfer action.
- Contacts: all/customers/suppliers filters, create/edit, name, email, country, billing address, preferred currency, optional wallet address.
- Profile: business details, reporting currency, wallet address/copy, supported wallet recovery/export flow.
- Public checkout: invoice details, fresh quote, payment approval, pending/finalised state and receipt.

Design mobile-first, touch-friendly, simple forms and clear error messages. Use familiar fiat labels but always disclose actual USDC transfer amounts and network; never imply the app holds fiat bank balances. Keep crypto market charts and trading UI out. Ensure keyboard accessibility and meaningful loading, empty, error and retry states.

## 8. Proposed technical stack

These are implementation defaults, not hard requirements if an existing repository dictates compatible alternatives, except Nhost is the selected database platform and Privy remains the authentication/wallet provider.

| Layer | Technology |
|---|---|
| Frontend/backend | Next.js App Router, React, TypeScript, server routes |
| Styling | Tailwind CSS; shadcn/ui if useful |
| Database | Nhost managed PostgreSQL |
| Database access | Nhost Hasura GraphQL API, server-side only |
| Auth / wallets | Privy React SDK, embedded Solana wallets |
| Market data | CoinGecko API |
| Payments | Solana Pay references/payment request conventions, SPL Token Program |
| Chain access | Solana RPC and compatible Solana SDK |
| Deployment | Vercel |
| Demo network | Solana Devnet with verified Devnet USDC mint or clearly labelled test token |

Use current official SDK documentation and verify compatible package versions before writing integration code. Privy embedded wallet signing can be used directly for in-app transactions; external Solana Pay checkout can be optional if it complicates the mobile flow. Preserve unique reference semantics either way. Do not require a custom on-chain program.

### Nhost database integration

Official docs: https://docs.nhost.io/

- Use Nhost managed PostgreSQL for persistence and its Hasura GraphQL API from Next.js server routes. Keep the browser on our existing REST API boundaries; do not expose privileged GraphQL access to clients.
- Privy remains the sole user authentication provider. Do not introduce Nhost Auth, a second login, or assume Privy JWTs are automatically accepted by Hasura. Verify Privy access tokens server-side and resolve the verified subject to an internal application user UUID.
- Use a server-only GraphQL client with parameterised GraphQL variables and the Hasura admin secret for the prototype. Admin access bypasses Hasura permissions: enforce ownership in every application query/mutation, derive owner IDs from verified sessions, and never trust client-provided owner IDs. Do not forward arbitrary client GraphQL operations. Deny anonymous/direct client access to all business tables in Hasura metadata. A narrower service role is a future hardening option.
- Maintain version-controlled SQL migrations and Hasura metadata using the Nhost CLI workflow. Track tables and relationships; use an application schema or clearly named business tables separate from Nhost-managed auth/storage schemas. Do not modify Nhost system tables. Apply migrations and metadata to local/staging and hosted environments consistently.
- Use database constraints and a transactional PostgreSQL function (tracked as a server-only Hasura mutation where appropriate) for final settlement reconciliation: lock the invoice, insert the verified payment idempotently, and update invoice/quote status in one transaction. Do not split the critical update across independent GraphQL calls. Validate the exact function exposure with current Nhost/Hasura docs.
- Environment placeholders: `NHOST_GRAPHQL_URL`, `NHOST_ADMIN_SECRET` (server only), plus existing Privy, CoinGecko and Solana configuration. Never prefix admin secrets with `NEXT_PUBLIC_`. Use a direct PostgreSQL connection only if needed for migrations or a verified transactional server implementation; keep credentials server-side.
- Nhost Storage, Nhost Auth and Nhost Functions are not required for the MVP. Keep application logic and scheduled reconciliation in the existing Next.js backend/deployment design.

## 9. CoinGecko integration

Official docs: https://docs.coingecko.com/

### Required endpoints

1. `GET /api/v3/simple/supported_vs_currencies`
   - Load supported quote currencies dynamically.
   - Intersect returned codes with recognised fiat currency metadata (e.g. ISO 4217 fiat allowlist); exclude crypto, metals and non-fiat units. Do not impose an arbitrary geographic shortlist.
   - Cache the resulting list; retain a last-known-good list on temporary API failure.
2. `GET /api/v3/simple/price`
   - Example query: `ids=usd-coin,solana&vs_currencies=usd,myr,eur&include_last_updated_at=true`.
   - Request relevant invoice and reporting currencies dynamically, plus USD for USDC reference checks. SOL price is optional for network-fee display.
   - Keep API credentials server-side; cache/batch requests and handle rate limits.

### Quotation rules

- `USDC payable = invoice total / USDC price in invoice currency`.
- Round up to the smallest supported USDC unit (six decimals for canonical USDC); use decimal arithmetic, not JavaScript floating point for monetary calculations.
- `reporting value = actual USDC settled × USDC price in reporting currency`.
- Persist quote price, source timestamp, creation time, expiry, amount in token base units, currency, recipient, mint, network and unique reference. Suggested quote TTL: 60 seconds, configurable and subject to API update cadence. Validate source freshness independently; reject missing, stale or nonpositive prices. A quote is an agreed token amount, not an exchange-rate guarantee.
- Store reporting valuation at detection/settlement with its own timestamp; never silently overwrite historical records with current rates. Display current wallet valuation separately.
- Basic depeg check: optionally block new quotes when USDC/USD is outside a configured tolerance (suggested 0.99–1.01). Do not treat this as a guarantee of peg or liquidity.
- An expired quote cannot start a new payment. If funds arrive late or after expiry, record the actual transfer and flag for review; never ignore received funds or automatically retry a transfer.

## 10. Solana and Privy integration

Official docs: https://docs.privy.io/ ; https://solana.com/docs ; https://solana.com/developers/docs/tools/solana-pay/overview

- Configure Privy for Google login and Solana embedded wallet creation; verify mobile-browser auth and signing on real devices early. Server validates Privy session tokens and user ownership on every private route.
- Wallet configuration must preserve user control and explicit signing approval; do not store private keys in the app database or grant unrestricted server signing authority.
- Configure chain/network and verified USDC mint explicitly; never accept an arbitrary token merely labelled USDC. Use correct token program, decimals and associated token accounts.
- Construct transfer with unique quote reference, recipient, token amount and mint. Account creation may require SOL rent funding; handle missing token accounts and insufficient SOL/USDC.
- Use Solana RPC (e.g. `getSignaturesForAddress`, `getTransaction`, `getSignatureStatuses`) and compatible Solana Pay utilities where applicable. Poll or use a simple background reconciliation worker; do not depend solely on the payer's browser staying open.
- Validate successful finalised transaction, correct configured network/mint, intended recipient token account and owner, actual received amount, unique reference, expected payer for outgoing transactions and transaction signature uniqueness. Do not trust client-submitted success or a reference alone.
- Persist transaction signatures and use idempotent database updates. Handle duplicate, underpaid, overpaid, late, failed and ambiguous transfers explicitly; no automatic repeat payments or refunds in MVP.
- If a transaction is pending, show pending and reconcile before enabling retry. Mark paid only after verified finality and matching payment details.
- For demo, use Devnet test assets with conspicuous labels; live CoinGecko mainnet prices are illustrative valuation only, not a claim that test assets have monetary value.

## 11. Data model (proposed six core tables)

Use Nhost SQL migrations, Hasura tracked relationships, foreign keys, indexes, ownership constraints and appropriate decimal/integer types. `user_id` references `app_users.id`, not Nhost `auth.users`. Preserve numeric precision across GraphQL serialisation; use decimal strings or integer base units as appropriate. Field names can be adapted to repository conventions.

| Table | Key fields |
|---|---|
| app_users | id, privy_user_id (unique), wallet_address, business_name, billing_details, reporting_currency, created_at |
| contacts | id, user_id, name, email, country, billing_address, roles (customer/supplier/both), preferred_currency, wallet_address, created_at |
| invoices | id, user_id, contact_id, direction (RECEIVABLE/PAYABLE), invoice_number, external_bill_ref, description, issue_date, due_date, currency, subtotal, discount, tax, total, status, public_token (unique for receivable), recipient snapshot, created_at |
| invoice_items | id, invoice_id, description, quantity, unit_price, sort_order |
| quotes | id, invoice_id, reference (unique), recipient, mint, network, token_amount_base_units, invoice_currency, reference_price, source_timestamp, created_at, expires_at, status |
| payments | id, user_id, invoice_id (nullable for external transfers), quote_id (nullable), direction/type, signature (unique for MVP single-transfer transactions), sender, recipient, mint, token_amount_base_units, network, status, settlement_time, reporting_currency, reporting_price, reporting_value, valuation_timestamp |

Store invoice/contact snapshots necessary to prevent later contact edits changing issued invoice payment destinations or historical billing details. Drafts can be edited; issued invoices should not silently change amounts/recipient after quotes are generated. Taxes: single user-entered percentage applied after discount for MVP; no jurisdiction-specific tax logic. Use fiat minor-unit rounding based on currency metadata, including zero-decimal currencies. Recalculate totals server-side.

Access control: private records scoped to authenticated owner; public invoice lookup via high-entropy opaque token and a minimal read-only response. Do not expose all business/contact records, Privy tokens, or database service keys. Configure Hasura metadata to deny direct anonymous/client access; enforce ownership server-side for every operation, including child records via their parent invoice. Hasura admin-secret requests bypass permissions, so do not rely on Hasura permissions or PostgreSQL RLS alone to protect these requests. Store sensitive invoice information off-chain; only opaque payment references on-chain.

## 12. Suggested API boundaries

- `GET /api/currencies` — cached filtered fiat list.
- `GET /api/prices?currencies=...` — server-mediated reference prices.
- `GET/PATCH /api/profile` — authenticated profile.
- `GET/POST /api/contacts`, `PATCH /api/contacts/:id` — owned contacts.
- `GET/POST /api/invoices`, `GET/PATCH /api/invoices/:id` — owned invoices/bills.
- `GET /api/public/invoices/:token` — minimal public invoice view.
- `POST /api/.../quote` — server-computed immutable quote, with access checks appropriate to direction.
- `POST /api/payments/prepare` — validated transaction preparation.
- `POST /api/payments/verify` — initiate idempotent verification; client signature is an untrusted hint.
- Reconciliation job/route — protected, periodic lookup of pending or outstanding payment references.
- `GET /api/dashboard` — user-scoped summaries and actual wallet balance.

Exact routes are implementation suggestions. Public quoting and verification require rate limits. Never let clients set paid status or authoritative payment totals directly.

## 13. Development phases and acceptance gates

### Phase 0 — Integration spike (highest risk first)
- [ ] Inspect repository, existing conventions and package versions; establish env configuration and README.
- [ ] Privy Google login and automatic wallet creation on mobile Safari/Chrome.
- [ ] Fund two Devnet wallets with test USDC and SOL, verify mint/network.
- [ ] Complete real Devnet transfer with explicit embedded-wallet signing and finality verification.
- [ ] Fetch CoinGecko currencies and reference prices server-side.
- [ ] Provision Nhost project/local environment; apply a test migration and metadata, verify server-side GraphQL connectivity and Privy-to-application-user mapping.
- Gate: prove Privy, CoinGecko, Solana and Nhost integrations work before building complete UI.

### Phase 1 — Business foundation
- [ ] Nhost SQL migrations, Hasura metadata and server-side ownership/access-control rules; verify direct anonymous GraphQL access is denied.
- [ ] Profile, dynamic currency selector, contacts CRUD with roles.
- [ ] Invoice/bill CRUD, item totals, manual tax/discount calculations, issue status and public link.
- Gate: two users cannot access one another's private records; invoice totals agree with server calculations.

### Phase 2 — Payment engine
- [ ] Quote generation, freshness, expiry, decimal precision, unique reference.
- [ ] Public checkout and supplier payment review/signing.
- [ ] Finality verification, atomic PostgreSQL reconciliation through Nhost, idempotency and pending/review states.
- [ ] External USDC transfer and history classification.
- Gate: customer payment and supplier payment both complete end-to-end on Devnet; wrong mint/recipient/amount or duplicate signature cannot falsely mark paid.

### Phase 3 — Dashboard and mobile polish
- [ ] Wallet balance and indicative home-currency valuation.
- [ ] Income/expense totals based on verified invoice settlements; exclude top-ups/transfers from business income/expenses.
- [ ] Outstanding receivables/payables and recent transaction list.
- [ ] Mobile layout, error/empty/loading states, receipts and demo seed data.
- Gate: full demo flows can be performed from a mobile browser without an external wallet extension.

### Phase 4 — Stretch only
- [ ] Privy funding provider integration if supported and demonstrable.
- [ ] Sponsored network fees with strict transaction constraints, caps and rate limits.
- [ ] Additional login methods, QR/PDF and optional enhancements.

## 14. Testing checklist

- Currency list includes all supported recognised fiat codes, excludes crypto and handles API failure; no hardcoded limited list.
- Invoice math: multiple items, fractional quantities, discount, tax, zero-decimal fiat, six-decimal USDC, invalid/negative amounts.
- Auth and access: expired Privy token, cross-user reads/writes (including nested invoice items), direct anonymous Hasura access denied, admin secret absent from client bundles, public token guessing/rate limits, sensitive fields not leaked.
- Nhost: migrations and metadata reproducible, GraphQL precision preserved, atomic reconciliation rollback on failure, concurrent payment verification cannot double-settle an invoice.
- Wallet: repeated login, insufficient USDC/SOL, missing token account, user cancels signing, wrong network, invalid recipient.
- Quotes: stale/missing prices, expiration, quote cannot be tampered with, late payment review.
- Settlement: failed/pending/finalised, wrong mint/recipient/amount/reference, duplicate signature, concurrent attempts, reconciliation after browser closed.
- Reporting: current balance vs historical settlement valuation; top-ups and external transfers not counted as invoice revenue/expense.
- Mobile: real iOS Safari and Android Chrome login/approval/checkout, narrow viewport, link sharing, touch targets.

## 15. Demo narrative

A Malaysian independent furniture/design business provides services internationally and sources materials overseas.

1. Sign in with Google; Privy automatically creates wallet.
2. Create overseas customer and supplier contacts.
3. Issue USD 2,000 invoice with line items and optional tax; share link.
4. Customer pays in test USDC; CoinGecko prices the quote; Solana finalises; invoice automatically marked paid.
5. Register EUR 1,000 supplier bill and pay from the received balance.
6. Dashboard displays verified income, expense and remaining USDC, with MYR reporting values.
7. Show payment signatures and timestamps, explaining what was verified on-chain and what remains off-chain.

Illustrative rates: if USDC/USD = 1 and USDC/EUR = 0.92, the first payment is 2,000 USDC and second is 1,086.956522 USDC, leaving 913.043478 USDC before any USDC-denominated fees. Network fees are separate in SOL unless sponsored. The actual demo should use fetched reference rates and clearly labelled test balances.

## 16. Economics and pitch guardrails

Illustrative prior model for RM10,000 equivalent outgoing payment: conventional bank RM153.36 fixed + 1.5% FX = RM303.36; card-funded USDC at 3.5% + proposed 0.2% platform fee + RM0.01 network budget = RM370.01; bank-funded USDC at assumed 0.5% + same fees = RM70.01; existing USDC = RM20.01. These are hypothetical costs, not verified live offers. Exclude off-ramp costs; if recipient needs fiat, those costs must be included in a real comparison. No platform fee collection required for hackathon; proposed fee is a future business model hypothesis. Network fees may vary and token account creation costs are extra.

Core advantage is reuse of USDC and simpler verified payment workflows, not guaranteed cheaper fiat remittance. Privy funding availability, fees, KYC and commercial plan limits need verification. No claim of regulatory approval or universal supplier acceptance. Benchmark against modern providers as well as banks before production launch.

## 17. Instructions for the coding agent

- Start by inspecting the existing project and reporting current state, integration risks and a concise implementation sequence. If no repository exists, initialise the proposed stack.
- Use this document as scope baseline; do not introduce Jupiter, swaps, fiat off-ramp, native apps or custom smart contracts.
- Check current official Privy, Solana, CoinGecko and Nhost/Hasura documentation before selecting packages or assuming APIs, especially Devnet support, embedded signing, funding and authentication.
- Build integration spike first. Use real Devnet transactions, not fabricated successful payments. Mock prices only in tests or clearly labelled fallback demos; never silently substitute fake live prices.
- Implement incrementally, with migrations, typed service boundaries, shared validation and focused tests. Keep business logic separate from UI and provider-specific adapters.
- Keep secrets server-side; create `.env.example` with placeholder keys only. Document Nhost project setup, migrations and metadata deployment, server-only GraphQL configuration, network, mint, funding test wallets, local run and deployment. Do not commit credentials or private keys.
- Preserve mobile-first UX and keep the implementation lightweight. Reuse invoice/bill and contact components.
- After each phase, run applicable lint, typecheck, tests and build; report results, blockers and any deviations. Do not claim untested integrations work.
- Prioritise a working receive → reuse → supplier payment demo over stretch features. Ask for decisions only when a genuine blocker cannot be resolved from the plan or repository.

## 18. Open decisions / validation

- Product name and visual identity are undecided.
- Exact hackathon track eligibility and submission requirements are not supplied.
- Confirm Nhost project region, plan limits, CLI/migration workflow, GraphQL access and transactional reconciliation approach. No live Nhost project has been provisioned or tested yet.
- Confirm current Privy SDK, Devnet support, funding providers and any usage limits; real fiat top-up remains optional.
- Confirm canonical Devnet USDC mint and test funding method; choose explicit test token fallback only if needed.
- Confirm CoinGecko plan, rate limits and update cadence; configure quote TTL and freshness rules accordingly.
- Verify mobile browser signing and recovery before expanding features.
- Production regulatory obligations, real payment corridors, cost competitiveness and user demand remain unvalidated.

**Scope rule:** Multi-currency at the interface. USDC-only at the settlement layer. Trim infrastructure complexity, not core business utility.
