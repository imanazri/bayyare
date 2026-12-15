# components/ui

Shared, feature-agnostic primitives (Button, Card, Sheet, Picker…), built on **shadcn/ui (Radix)**.

## shadcn/ui

- `shadcn/` holds the generated shadcn components (kebab-case, vendored, restyled to our tokens). Add one with `bunx --bun shadcn@latest add <name>`, then restyle it: Katagami, our radii (`rounded-control`, `rounded-card`), 40 px controls with 44 px hit areas, the ink focus outline (`focus-visible:outline-2 outline-ink outline-offset-2`), no `dark:` classes, MingCute icons from `icons.tsx` (never lucide), and overlay motion that fades with `scale-[0.97]` or slides up (sheets), never `zoom-in-95`.
- The PascalCase files here wrap them and keep our APIs. **Pages import the PascalCase components**, not `shadcn/` directly.
- Colours come from the bridge at the end of `styles.css` (primary = brand-400 with ink text, ring = ink, border = neutral-200, destructive = danger-600).
- Merge classes with `cn` from `@web/lib/utils`. It is configured with our custom tokens (`text-label`, `border-hairline`, `rounded-control`, `p-card`, `min-h-tap`…), so they override and get overridden like stock utilities. Add new token names there, with a case in `utils.test.ts`.
- Charts stay custom (`ColumnChart`, `LineChart`): shadcn's chart needs Recharts.

## Design tokens (defined in `src/web/styles.css`)

| Need | Use |
|---|---|
| UI text | default `font-sans` (Katagami Text): `font-normal`, `font-medium`, `font-semibold` only |
| Marketing heading | `font-display uppercase text-display-sm\|md\|lg` (PP Neue Corp), on the landing and marketing pages only |
| Body text / dark fill | `text-ink`, `bg-ink` |
| Secondary text | `text-neutral-500` / `text-neutral-600` |
| Brand accent | `bg-brand-400 text-ink`, as a **fill only**. Never lime text or a lime outline on white |
| Brand-tinted text on white | `text-brand-800` or darker |
| Warning (amber) | Use `<Callout tone="warning">`, or `calloutSurface("warning")` for a custom layout: a flat 50 fill, no border |
| Error (rose) | `text-danger-700`, `border-danger-500` for invalid fields |
| Success (emerald) | `bg-success-50 text-success-800/900` |
| Info (sky) | `bg-info-100 text-info-900` |
| Focus ring | `focus-visible:outline-2 focus-visible:outline-ink` |
| Page gutter / section gap | `px-page`, `gap-section` |
| Card padding / list gap | Don't pad `Card` itself: use `CardHeader` / `CardBody` / `CardFooter` (below). `gap-stack` inside a body |
| Touch target | `min-h-tap` (44 px). Buttons are `min-h-control` (40 px) with a 44 px hit area from a `::before` strip |
| Form label | `text-label` (13 px) |
| Motion | Every `transition-*` defaults to `--ease-snappy` / `--duration-snappy` (160 ms). Don't hard-code durations |
| Icons | `icons.tsx` (MingCute line, Apache-2.0, see `icons.LICENSE-mingcute.txt`). Loading: `<Button loading>` for actions, `SkeletonBox` (skullet) or `LoadingState` for content |
| Changing headline number | wrap the formatted string in torph `<TextMorph>` (balance, totals, rate). Not for table cells or lists |
| Amounts, dates, references | `tabular-nums`, which also turns on slashed zeros and `--tracking-numeric` (0) |
| Corners | `rounded-control` (buttons, inputs), `rounded-control-sm` (6px: small 32px buttons, tab pills, pager), `rounded-card`, `rounded-pill` (badges) |
| Card edges and table dividers | `border-hairline` (0.5 px) for card borders; `border-t-[0.5px]` / `divide-y-[0.5px]` with `neutral-200` inside |

Don't use raw palette hues (`red-*`, `amber-*`, `green-*`…) in components. Use the semantic name.

## Components

See them all at **`/dev/components`** (dev server only; never shipped).

| Component | Use for | Replaces |
|---|---|---|
| `Button` / `ButtonLink` | `primary` (lime CTA), `ink`, `secondary`, `danger` (outline), `destructive` (solid), `ghost` | |
| `Badge` | Status pills. Tones: `neutral` `brand` `info` `success` `warning` `review` `danger`. `StatusBadge` builds on it (open and draft are neutral). The network is plain text (`networkLabel` in `network.ts`), not a badge | |
| `Callout` | Tinted notices with optional title, icon and action. `compact` for one-line notes | Hand-rolled tinted cards |
| `Card` + `CardHeader` / `CardBody` / `CardFooter` | Surfaces. `Card` has no padding; each section owns its padding (header `px-card pt-card`, body `p-card`, footer `px-card py-3` + divider). For forms, wrap: `<form><Card>…</Card></form>`. Extra sections: another `CardHeader` with `border-t` + `CardBody` | Ad-hoc padded boxes with `mt-*` rows |
| `PageHeader`, `States` | Page titles; loading (skullet skeleton bars, `rows`) / empty / error. `EmptyState` (shadcn `empty`) is always icon (still) → title → description → button. `bare` drops its card when it sits inside one | |
| `UserAvatar` | The account avatar: a DiceBear Loops pattern (CC0) seeded with the Privy user id, rendered locally. Decorative, always next to the name | Initials circle |
| `StatCard` | One figure in a notifying row (label, value, note). `tone="danger"` for overdue, `to` makes the tile a link. Long values step down in size instead of breaking | |
| `ColumnChart` + `ChartLegend` | Small monthly bar charts in plain HTML (no chart library). `diverging` for profit/loss around a zero line. Uses the `chart-*` tokens (`barClass` picks the series colour); every column is focusable with a tooltip. `emptyLabel` centres a message when every value is zero. Line series use `chart-lime` (brand-700), never brand-400 | |
| `LineChart` | Small time series (one y-scale) with optional markers and a dashed limit band. Crosshair tooltip on hover, ←/→ by keyboard. Values are decimal strings shown through your formatter | |
| `TableCard` (`TableHeader`, `SortMenu`, `TableNoMatches`, `tableRowsClass`, `tableRowLinkClass`, `toolButtonClass`) | Every list table (invoices, bills, contacts): title with Sort / Search / New, optional `extra` row (e.g. a small `SegmentedControl` filter), hairline rows, pagination footer. Group each row's content by meaning (identity left, amount/details right) | Per-page table headers |
| `DueCard` (`features/invoices`) | A compact "due" summary (pending / overdue, up to 3 rows) with a fixed height in every state | |
| `useListControls` + `SearchField` + `Pagination` | Long lists: client-side search and 10-per-page pagination. `Pagination` (own file) is the table footer: count, numbered pages (`page-slots.ts`), Previous/Next; pass `noun` and `nounOne`. Put it in the list card's `CardFooter` | Endless scrolling lists |
| `Flag`, `CurrencyIcon`, `TokenIcon` | Circle flags (`public/flags`, MIT), currency → flag (X-codes fall back to a coin), USDC/USDT/PYUSD/SOL logos (`public/tokens`, web3icons MIT). Decorative; always next to the code or name | |
| `CountrySelect` | `Picker` of ISO 3166 countries with flags and `Intl.DisplayNames` names | 2-letter text input |
| `TextField`, `TextArea` | Text input | |
| `Picker` | Choosing one of N options: shadcn combobox (`popover` + `command`). Search turns on automatically above 8 options; options can carry an `icon`, `description` and `keywords`; `compact` trigger variants | `<select>` |
| `CurrencySelect` | `Picker` with the live currency list and currency flags | `<select>` |
| `DateField` (+ `Calendar`) | ISO `yyyy-mm-dd` dates in a `popover` with the shadcn `calendar` (react-day-picker), `min`/`max`, full keyboard support | `<input type="date">` |
| `Checkbox` | Consent ticks. Radix checkbox; the row's label toggles it | Unstyled checkbox |
| `SegmentedControl` | 2–4 mutually exclusive filters. shadcn `toggle-group` (radiogroup), active segment lime | |
| `Switch` | One on/off setting with a label and optional description (e.g. "Charge tax"). Native `role="switch"` button, 44 px row; only the colour animates | A checkbox for settings |
| `Disclosure` | Expandable details, `boxed` or `plain`. shadcn `collapsible` | Unstyled `<details>` |
| `Sheet` | Any modal content. Built on shadcn `dialog` (Radix): a bottom sheet on phones, centred from `sm` up. `size="xl"` is a fixed-height workspace (form + preview, up to 72rem wide); `headerAction` puts a compact control (e.g. `SegmentedControl size="sm"`) on the title row; `flush` drops the body padding for content that lays out its own panes | |
| `useConfirm()` | `if (!(await confirm({ title, confirmLabel, tone: "danger" }))) return;` and render `{dialog}`. shadcn `alert-dialog`: focus starts on Cancel, Esc cancels, a backdrop tap does nothing | `window.confirm()` |
| `CopyValue`, `InfoTip` | Copy-to-clipboard row, explanatory bubble (shadcn `popover`: hover, tap or keyboard; use `tooltip` only for hover-only hints) | |
| `Change24h` | CoinGecko's signed 24 h change ("+0.31%"), worded for screen readers | |

Still native on purpose: `inputMode="decimal"` and `type="email"` keyboards, `navigator.share`, and `navigator.clipboard`.
