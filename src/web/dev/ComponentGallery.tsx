// DEV ONLY: every token and UI primitive on one page, for design review. Route: /dev/components
// (registered in router.tsx behind import.meta.env.DEV, lazy-loaded, never in production builds).

import { SaleStatus } from "@shared/domain";
import { CurrencyIcon, Flag, TokenIcon, type TokenSymbol } from "@web/components/ui/AssetIcon";
import { Badge, type BadgeTone } from "@web/components/ui/Badge";
import { Button, ButtonLink, type ButtonVariant } from "@web/components/ui/Button";
import { Callout } from "@web/components/ui/Callout";
import { Card, CardBody, CardFooter, CardHeader } from "@web/components/ui/Card";
import { Checkbox } from "@web/components/ui/Checkbox";
import { ChartLegend, ColumnChart } from "@web/components/ui/ColumnChart";
import { useConfirm } from "@web/components/ui/ConfirmDialog";
import { CopyValue } from "@web/components/ui/CopyValue";
import { CountrySelect } from "@web/components/ui/CountrySelect";
import { localTodayIso } from "@web/components/ui/calendar";
import { DateField } from "@web/components/ui/DateField";
import { Disclosure } from "@web/components/ui/Disclosure";
import { TextArea, TextField } from "@web/components/ui/Field";
import { InfoTip } from "@web/components/ui/InfoTip";
import {
  AlertIcon,
  ArrowLeftIcon,
  CalendarIcon,
  CheckCircleIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  CoinIcon,
  CopyIcon,
  ExternalIcon,
  GlobeIcon,
  InfoIcon,
  ReceiptIcon,
  SearchIcon,
  SpinnerIcon,
} from "@web/components/ui/icons";
import { SearchField, useListControls } from "@web/components/ui/ListControls";
import { NETWORK_NAME } from "@web/components/ui/network";
import { PageHeader } from "@web/components/ui/PageHeader";
import { Pagination } from "@web/components/ui/Pagination";
import { Picker, type PickerOption } from "@web/components/ui/Picker";
import { SegmentedControl } from "@web/components/ui/SegmentedControl";
import { Sheet } from "@web/components/ui/Sheet";
import { Spinner } from "@web/components/ui/Spinner";
import { StatCard } from "@web/components/ui/StatCard";
import { EmptyState, ErrorState, LoadingState } from "@web/components/ui/States";
import { SaleStatusBadge } from "@web/components/ui/StatusBadge";
import { UserAvatar } from "@web/components/ui/UserAvatar";
import { PayChoice, type PayChoiceValue } from "@web/features/sell/PayChoice";
import { type ReactNode, useState } from "react";

const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;
const BRAND_HEX: Record<(typeof STEPS)[number], string> = {
  50: "#f9fdee",
  100: "#f3fcd6",
  200: "#ebfdaf",
  300: "#e3fd7b",
  400: "#dbfa3d",
  500: "#c4e202",
  600: "#9ab208",
  700: "#728503",
  800: "#576604",
  900: "#455106",
  950: "#262d01",
};
// Neutral is Tailwind's own palette (not in our static @theme), so list its classes literally for
// the scanner; the token ramps are read through var(--color-…) instead.
const NEUTRAL_BG: Record<(typeof STEPS)[number], string> = {
  50: "bg-neutral-50",
  100: "bg-neutral-100",
  200: "bg-neutral-200",
  300: "bg-neutral-300",
  400: "bg-neutral-400",
  500: "bg-neutral-500",
  600: "bg-neutral-600",
  700: "bg-neutral-700",
  800: "bg-neutral-800",
  900: "bg-neutral-900",
  950: "bg-neutral-950",
};
const RAMPS = [
  { name: "brand", note: "#DBFA3D = 400. Fill only; ink text on top." },
  { name: "neutral", note: "Text, borders, surfaces. ink = neutral-950." },
  { name: "warning", note: "Tailwind amber" },
  { name: "danger", note: "Tailwind rose" },
  { name: "success", note: "Tailwind emerald" },
  { name: "info", note: "Tailwind sky" },
] as const;

const SPACING = [
  { token: "stack", px: 12, use: "gap between sibling items" },
  { token: "page", px: 16, use: "horizontal page gutter" },
  { token: "card", px: 16, use: "card padding" },
  { token: "section", px: 24, use: "gap between page sections" },
  { token: "tap", px: 44, use: "minimum touch target" },
] as const;

const RADII = [
  { token: "control", cls: "rounded-control", use: "buttons, inputs" },
  { token: "card", cls: "rounded-card", use: "cards, sheets" },
  { token: "pill", cls: "rounded-pill", use: "badges, chips" },
] as const;

const BUTTONS: ButtonVariant[] = ["primary", "ink", "secondary", "danger", "destructive", "ghost"];
const TONES: BadgeTone[] = ["neutral", "brand", "info", "success", "warning", "review", "danger"];

const CURRENCIES: PickerOption[] = [
  ["usd", "US Dollar"],
  ["eur", "Euro"],
  ["gbp", "British Pound"],
  ["jpy", "Japanese Yen"],
  ["myr", "Malaysian Ringgit"],
  ["sgd", "Singapore Dollar"],
  ["idr", "Indonesian Rupiah"],
  ["inr", "Indian Rupee"],
  ["kwd", "Kuwaiti Dinar"],
  ["chf", "Swiss Franc"],
  ["aud", "Australian Dollar"],
  ["krw", "South Korean Won"],
].map(([value, description]) => ({
  value: value as string,
  label: (value as string).toUpperCase(),
  description: description as string,
  icon: <CurrencyIcon code={value as string} />,
}));

const ICONS = {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CheckIcon,
  CloseIcon,
  SearchIcon,
  CalendarIcon,
  AlertIcon,
  InfoIcon,
  CheckCircleIcon,
  ArrowLeftIcon,
  ExternalIcon,
  CopyIcon,
  CoinIcon,
  GlobeIcon,
  SpinnerIcon,
};
const TOKENS: { symbol: TokenSymbol; name: string }[] = [
  { symbol: "usdc", name: "USDC" },
  { symbol: "usdt", name: "USDT" },
  { symbol: "pyusd", name: "PYUSD" },
  { symbol: "sol", name: "Solana" },
  { symbol: "myrc", name: "MYRC" },
  { symbol: "jup", name: "JUP" },
  { symbol: "pump", name: "PUMP" },
  { symbol: "bonk", name: "BONK" },
  { symbol: "wif", name: "WIF" },
  { symbol: "zec", name: "ZEC" },
];
const FLAGS = ["my", "sg", "id", "us", "gb", "eu", "de", "jp", "kr", "in", "au", "ae", "br", "ng"];

export function ComponentGallery() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-12 px-page pt-8 pb-40">
      <header className="flex flex-col gap-2">
        <Badge tone="danger" className="self-start">
          Dev only · not shipped
        </Badge>
        <h1 className="font-display text-display-md uppercase">Components</h1>
        <p className="text-neutral-600">
          Every design token and UI primitive in one place. Tokens live in{" "}
          <code className="font-mono text-sm">src/web/styles.css</code>, components in{" "}
          <code className="font-mono text-sm">src/web/components/ui/</code>.
        </p>
        <nav aria-label="Sections" className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
          {[
            "Colour",
            "Type",
            "Spacing",
            "Buttons",
            "Icons",
            "Assets",
            "Badges",
            "Callouts",
            "Cards",
            "Fields",
            "Pickers",
            "Choices",
            "Disclosure",
            "Sheets",
            "Utilities",
            "Data",
            "States",
          ].map((s) => (
            <a key={s} href={`#${s.toLowerCase()}`} className="underline underline-offset-4">
              {s}
            </a>
          ))}
        </nav>
      </header>

      <Section id="colour" title="Colour">
        {RAMPS.map((r) => (
          <div key={r.name} className="flex flex-col gap-1.5">
            <p className="text-sm">
              <span className="font-semibold">{r.name}</span>{" "}
              <span className="text-neutral-500">· {r.note}</span>
            </p>
            <div className="grid grid-cols-11 gap-1">
              {STEPS.map((step) => (
                <div key={step} className="flex flex-col gap-1">
                  <div
                    className={`h-10 rounded-md ring-1 ring-black/5 ring-inset ${r.name === "neutral" ? NEUTRAL_BG[step] : ""}`}
                    style={
                      r.name === "neutral"
                        ? undefined
                        : { backgroundColor: `var(--color-${r.name}-${step})` }
                    }
                    title={`${r.name}-${step}`}
                  />
                  <span className="text-center text-[10px] text-neutral-500 tabular-nums">
                    {step}
                  </span>
                </div>
              ))}
            </div>
            {r.name === "brand" && (
              <p className="font-mono text-[10px] text-neutral-500 leading-relaxed">
                {STEPS.map((s) => `${s} ${BRAND_HEX[s]}`).join(" · ")}
              </p>
            )}
          </div>
        ))}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Swatch className="bg-brand-400 text-ink" label="brand-400 + ink" note="16.7 : 1 ✓" />
          <Swatch className="bg-ink text-brand-400" label="ink + brand-400" note="16.7 : 1 ✓" />
          <Swatch className="bg-white text-brand-800" label="brand-800 on white" note="6.4 : 1 ✓" />
          <Swatch
            className="bg-white text-brand-400"
            label="brand-400 on white"
            note="1.2 : 1 ✗ never"
          />
        </div>
      </Section>

      <Section id="type" title="Typography">
        <Sub title="Display · PP Neue Corp Compact Ultrabold · marketing only, uppercase">
          <p className="font-display text-display-lg uppercase">Get paid globally</p>
          <p className="font-display text-display-md uppercase">Pay globally</p>
          <p className="font-display text-display-sm uppercase">Manage locally</p>
        </Sub>
        <Sub title="UI · Katagami Text · 400 / 500 / 600">
          <div className="flex flex-col gap-2">
            {(
              [
                ["text-3xl", "30"],
                ["text-2xl", "24"],
                ["text-xl", "20"],
                ["text-lg", "18"],
                ["text-base", "16"],
                ["text-sm", "14"],
                ["text-xs", "12"],
              ] as const
            ).map(([cls, px]) => (
              <div key={cls} className="flex items-baseline gap-4">
                <span className="w-16 shrink-0 font-mono text-[11px] text-neutral-500">
                  {cls.replace("text-", "")} · {px}
                </span>
                <span className={`${cls} min-w-0 truncate`}>
                  <span className="font-normal">Sale </span>
                  <span className="font-medium">Sale </span>
                  <span className="font-semibold">Sale</span>
                </span>
              </div>
            ))}
          </div>
        </Sub>
        <Sub title="Numbers · tabular-nums for every amount">
          <p className="text-2xl font-semibold tabular-nums">1,999.800020 USDC</p>
          <p className="tabular-nums text-neutral-600">≈ MYR 8,799.12 · € 1,840.55 · ¥ 312,400</p>
        </Sub>
      </Section>

      <Section id="spacing" title="Spacing & radius">
        <Sub title="Semantic spacing (4 px grid underneath: p-1 = 4 px)">
          <div className="flex flex-col gap-2">
            {SPACING.map((s) => (
              <div key={s.token} className="flex items-center gap-3 text-sm">
                <span className="w-20 shrink-0 font-mono text-xs">{s.token}</span>
                <span className="h-4 shrink-0 rounded-sm bg-brand-400" style={{ width: s.px }} />
                <span className="text-neutral-500">
                  {s.px}px · {s.use}
                </span>
              </div>
            ))}
          </div>
        </Sub>
        <Sub title="Radius">
          <div className="flex flex-wrap gap-4">
            {RADII.map((r) => (
              <div key={r.token} className="flex flex-col items-center gap-1 text-xs">
                <div className={`size-16 border-2 border-ink bg-brand-100 ${r.cls}`} />
                <span className="font-mono">{r.token}</span>
                <span className="text-neutral-500">{r.use}</span>
              </div>
            ))}
          </div>
        </Sub>
      </Section>

      <Section id="buttons" title="Buttons">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {BUTTONS.map((v) => (
            <Button key={v} variant={v}>
              {v}
            </Button>
          ))}
        </div>
        <Sub title="Disabled">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {BUTTONS.map((v) => (
              <Button key={v} variant={v} disabled>
                {v}
              </Button>
            ))}
          </div>
        </Sub>
        <Sub title="Loading (spinner, disabled, aria-busy)">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Button loading>Saving…</Button>
            <Button variant="ink" loading>
              Sending…
            </Button>
            <Button variant="secondary" loading>
              Checking…
            </Button>
          </div>
        </Sub>
        <Sub title="Full width and ButtonLink · all 40 px (h-control), 44 px hit area">
          <Button className="w-full">Charge RM 18.00</Button>
          <ButtonLink to="/dev/components" variant="secondary">
            ButtonLink (router link styled as a button)
          </ButtonLink>
        </Sub>
        <Sub title="Motion · --ease-snappy cubic-bezier(0.23, 1, 0.32, 1) · --duration-snappy 160 ms">
          <p className="text-neutral-600 text-sm">
            Default for every <code className="font-mono">transition-*</code> utility: button press,
            dropdown open/close, chevrons, disclosure. Press a button above to feel it.
          </p>
        </Sub>
      </Section>

      <Section
        id="icons"
        title="Icons"
        note="MingCute line set (Apache-2.0), 24 px grid, currentColor."
      >
        <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {Object.entries(ICONS).map(([name, Icon]) => (
            <li
              key={name}
              className="flex flex-col items-center gap-1.5 rounded-control bg-white p-3 text-center ring-1 ring-neutral-200"
            >
              <Icon size={24} />
              <span className="w-full truncate text-[10px] text-neutral-500">
                {name.replace("Icon", "")}
              </span>
            </li>
          ))}
        </ul>
        <Sub title="Spinner · 16 / 20 / 24, use for every loading state">
          <div className="flex items-center gap-4 text-neutral-600">
            <Spinner size={16} />
            <Spinner />
            <Spinner size={24} />
            <Spinner label="Loading" className="text-ink" />
          </div>
        </Sub>
      </Section>

      <Section
        id="assets"
        title="Assets"
        note="public/flags (circle-flags, MIT) · public/tokens (web3icons, MIT; PUMP, BONK and WIF from CoinGecko; MYRC drawn for this app)."
      >
        <Sub title="Payable and swap tokens (TokenIcon)">
          <ul className="flex flex-wrap gap-4">
            {TOKENS.map((t) => (
              <li key={t.symbol} className="flex items-center gap-2 text-sm">
                <TokenIcon symbol={t.symbol} size={28} />
                {t.name}
              </li>
            ))}
          </ul>
        </Sub>
        <Sub title="Country flags (Flag)">
          <ul className="flex flex-wrap gap-3">
            {FLAGS.map((c) => (
              <li key={c} className="flex flex-col items-center gap-1 text-neutral-500 text-xs">
                <Flag code={c} size={28} />
                {c.toUpperCase()}
              </li>
            ))}
          </ul>
        </Sub>
        <Sub title="Currencies (CurrencyIcon) · X-codes fall back to a coin">
          <ul className="flex flex-wrap gap-3">
            {["usd", "eur", "gbp", "jpy", "myr", "kwd", "chf", "xaf", "xdr"].map((c) => (
              <li key={c} className="flex flex-col items-center gap-1 text-neutral-500 text-xs">
                <CurrencyIcon code={c} size={28} />
                {c.toUpperCase()}
              </li>
            ))}
          </ul>
        </Sub>
      </Section>

      <Section id="badges" title="Badges">
        <Sub title="Tones">
          <div className="flex flex-wrap gap-2">
            {TONES.map((t) => (
              <Badge key={t} tone={t}>
                {t}
              </Badge>
            ))}
          </div>
        </Sub>
        <Sub title="Sale status">
          <div className="flex flex-wrap gap-2">
            {SaleStatus.map((s) => (
              <SaleStatusBadge key={s} status={s} />
            ))}
          </div>
        </Sub>
      </Section>

      <Section id="callouts" title="Callouts">
        <Callout
          tone="warning"
          title="Add your business name"
          action={<Button>Edit profile</Button>}
        >
          Customers see it when they scan to pay.
        </Callout>
        <Callout tone="danger" title="QR expired" role="alert">
          No payment arrived in time. Make a new QR to try again.
        </Callout>
        <Callout tone="success" title="Payment verified on-chain">
          150.015002 USDC settled on Solana Devnet.
        </Callout>
        <Callout tone="info" title="Indicative values">
          Home-currency values use CoinGecko reference prices.
        </Callout>
        <Sub title="Compact (inline note, no icon)">
          <Callout tone="warning" compact>
            You have no Devnet SOL, so you can't pay transaction fees yet.
          </Callout>
          <Callout tone="danger" compact>
            The database is temporarily unavailable.
          </Callout>
        </Sub>
      </Section>

      <Section id="cards" title="Cards & headers">
        <PageHeader
          title="Sale S-0042"
          icon={ReceiptIcon}
          back={{ to: "/dev/components", label: "Home" }}
          action={<ButtonLink to="/dev/components">+ New</ButtonLink>}
        />
        <Sub title="Anatomy · Card has no padding; each section owns its own (outlined here)">
          <Card className="[&>*]:outline-1 [&>*]:outline-brand-600 [&>*]:outline-dashed [&>*]:-outline-offset-1">
            <CardHeader
              title="CardHeader"
              description="px-card pt-card · title, description, action"
              action={<Badge tone="brand">action</Badge>}
            />
            <CardBody>
              <p className="text-sm">CardBody · p-card · vertical stack, gap-stack</p>
              <p className="text-neutral-500 text-sm">Group related rows inside it.</p>
            </CardBody>
            <CardFooter>
              <p className="text-sm">CardFooter · px-card py-3 · hairline divider</p>
            </CardFooter>
          </Card>
        </Sub>
        <Sub title="Header + body + footer actions">
          <Card>
            <CardHeader title="Line items" action={<Badge>3</Badge>} />
            <CardBody>
              <dl className="grid grid-cols-[1fr_auto] gap-y-1 text-sm">
                <dt>Website redesign</dt>
                <dd className="tabular-nums">USD 2,000.00</dd>
                <dt>Hosting (12 mo)</dt>
                <dd className="tabular-nums">USD 240.00</dd>
              </dl>
            </CardBody>
            <CardFooter className="justify-end">
              <Button variant="secondary">Cancel</Button>
              <Button>Save</Button>
            </CardFooter>
          </Card>
        </Sub>
        <Sub title="Body only (stat) · grouped label, value, note">
          <Card>
            <CardBody className="gap-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-neutral-500 text-xs uppercase tracking-wide">USDC balance</p>
                <span className="text-neutral-500 text-xs">{NETWORK_NAME}</span>
              </div>
              <p className="flex items-center gap-2 font-semibold text-3xl tabular-nums">
                <TokenIcon symbol="usdc" size={28} />
                19.00 <span className="font-medium text-base text-neutral-500">USDC</span>
              </p>
              <p className="text-neutral-600 text-sm">≈ MYR 83.60 indicative</p>
            </CardBody>
          </Card>
        </Sub>
        <Sub title="Multiple sections (form) · divided headers">
          <Card>
            <CardHeader title="Details" />
            <CardBody>
              <TextField label="Name" value="Acme Sdn Bhd" onChange={() => {}} />
            </CardBody>
            <CardHeader title="Payments" titleAs="h3" className="border-neutral-100 border-t" />
            <CardBody>
              <TextField
                label="Wallet"
                value="7mqx…kM4p"
                onChange={() => {}}
                inputClassName="font-mono"
              />
            </CardBody>
            <CardFooter className="flex-col items-stretch">
              <Button>Save changes</Button>
            </CardFooter>
          </Card>
        </Sub>
      </Section>

      <Fields />
      <Pickers />
      <Choices />

      <Section id="disclosure" title="Disclosure">
        <Disclosure summary="Payment details">
          <p className="text-neutral-600">
            Reference rate, price time, network and recipient go here.
          </p>
        </Disclosure>
        <Disclosure variant="plain" summary="Details (step: sign)" className="text-neutral-500">
          <pre className="whitespace-pre-wrap text-xs">
            WalletSignTransactionError: User rejected
          </pre>
        </Disclosure>
      </Section>

      <Sheets />

      <Section id="utilities" title="Utilities">
        <Card>
          <CardBody className="gap-1">
            <p className="text-neutral-500 text-xs uppercase tracking-wide">CopyValue</p>
            <CopyValue
              value="7mqxzxxEtQAZfFurwkP8x4rj1aSBragSaFGTwkAVkM4p"
              label="Copy wallet address"
            />
          </CardBody>
        </Card>
        <p className="text-sm">
          InfoTip next to a term{" "}
          <InfoTip label="About transaction fees">
            Network fee plus a one-time account deposit for new recipients.
          </InfoTip>
        </p>
      </Section>

      <DataViews />

      <Section id="states" title="States">
        <LoadingState label="Loading your dashboard…" />
        <EmptyState
          icon={<ReceiptIcon size={26} />}
          title="No sales yet"
          action={<ButtonLink to="/dev/components">New sale</ButtonLink>}
        >
          Ring one up at the till.
        </EmptyState>
        <ErrorState
          message="The database is temporarily unavailable. Please try again in a moment."
          onRetry={() => {}}
        />
      </Section>
    </main>
  );
}

function Fields() {
  const [name, setName] = useState("Lim Design Studio");
  const [notes, setNotes] = useState("");
  return (
    <Section id="fields" title="Text fields">
      <TextField label="Business name" value={name} onChange={setName} />
      <TextField
        label="Email"
        value="not-an-email"
        onChange={() => {}}
        error="Enter a valid email"
      />
      <TextField label="Disabled" value="Locked after issue" onChange={() => {}} disabled />
      <TextField
        label="Amount (USDC)"
        value="1.25"
        onChange={() => {}}
        inputMode="decimal"
        inputClassName="tabular-nums"
      />
      <TextArea label="Notes (optional)" value={notes} onChange={setNotes} />
    </Section>
  );
}

function Pickers() {
  const [currency, setCurrency] = useState("myr");
  const [country, setCountry] = useState("MY");
  const [role, setRole] = useState("");
  const [issue, setIssue] = useState(localTodayIso());
  const [due, setDue] = useState("");
  return (
    <Section
      id="pickers"
      title="Pickers"
      note="Anchored dropdowns (no modal) replacing <select> and <input type=date>."
    >
      <Picker
        label="Home currency"
        value={currency}
        onChange={setCurrency}
        options={CURRENCIES}
        searchPlaceholder="Search currency"
        hint="Searchable: more than 8 options. CurrencySelect uses this with the live list."
      />
      <CountrySelect
        label="Country (optional)"
        value={country}
        onChange={setCountry}
        allowEmpty
        hint="CountrySelect · flags, localised names"
      />
      <Picker
        label="Entries close"
        value={role}
        onChange={setRole}
        placeholder="Choose when"
        options={[
          { value: "acme", label: "In 1 hour", description: "Short and sweet" },
          { value: "berlin", label: "In 24 hours" },
          { value: "tokyo", label: "In 7 days" },
        ]}
        hint="Not searchable: 8 options or fewer"
      />
      <Picker
        label="With error"
        value=""
        onChange={() => {}}
        options={CURRENCIES.slice(0, 3)}
        error="Choose a currency"
      />
      <Picker label="Loading" value="" onChange={() => {}} options={[]} loading />
      <div className="grid grid-cols-2 gap-3">
        <DateField label="Opens" value={issue} onChange={setIssue} />
        <DateField
          label="Closes"
          value={due}
          onChange={setDue}
          min={issue}
          hint="Days before it opens are disabled"
        />
      </div>
      <DateField
        label="Date with error"
        value=""
        onChange={() => {}}
        error="Pick when entries close"
      />
    </Section>
  );
}

function Choices() {
  const [a, setA] = useState(false);
  const [b, setB] = useState(true);
  const [seg, setSeg] = useState<"pending" | "approved" | "rejected">("pending");
  const [pay, setPay] = useState<PayChoiceValue>({ asset: "USDC", payToken: "BONK" });
  return (
    <Section id="choices" title="Choices" note="Checkbox, SegmentedControl and PayChoice.">
      <Checkbox checked={a} onChange={setA}>
        I know everyone I approved
      </Checkbox>
      <Checkbox checked={b} onChange={setB} description="A description under the label.">
        Checked, with a description
      </Checkbox>
      <Checkbox checked={false} onChange={() => {}} disabled>
        Disabled
      </Checkbox>
      <Checkbox
        checked={a}
        onChange={setA}
        className="rounded-control bg-warning-50 p-3 text-warning-900"
      >
        On a warning surface
      </Checkbox>
      <SegmentedControl
        label="Payment method"
        value={seg}
        onChange={setSeg}
        options={[
          { value: "pending", label: "Solana QR" },
          { value: "approved", label: "Cash" },
          { value: "rejected", label: "Card" },
        ]}
      />
      <PayChoice
        payAssets={["USDC", "SOL", "MYRC"]}
        swapTokens={["JUP", "PUMP", "BONK", "WIF", "ZEC"]}
        value={pay}
        onChange={setPay}
      />
    </Section>
  );
}

function Sheets() {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();
  return (
    <Section id="sheets" title="Sheets & confirm" note="useConfirm() replaces window.confirm().">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Button variant="secondary" onClick={() => setSheetOpen(true)}>
          Open sheet
        </Button>
        <Button
          variant="secondary"
          onClick={async () => {
            const ok = await confirm({
              title: "Record this sale?",
              body: "It's logged as paid in cash and takes the items out of stock.",
              confirmLabel: "Record sale",
            });
            setResult(ok ? "Confirmed" : "Cancelled");
          }}
        >
          Confirm (default)
        </Button>
        <Button
          variant="danger"
          onClick={async () => {
            const ok = await confirm({
              title: "Void this sale?",
              body: "The items go back into stock. This can't be undone.",
              confirmLabel: "Void sale",
              tone: "danger",
            });
            setResult(ok ? "Voided" : "Cancelled");
          }}
        >
          Confirm (danger)
        </Button>
      </div>
      {result && (
        <p className="text-neutral-600 text-sm" role="status">
          Last result: {result}
        </p>
      )}
      {dialog}
      <Sheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Bottom sheet"
        description="Native <dialog> underneath: focus trap, Esc and top layer for free."
        footer={<Button onClick={() => setSheetOpen(false)}>Done</Button>}
      >
        <p className="text-neutral-600 text-sm">
          Slides up on phones, centres on wider screens. Tap the backdrop, press Esc or use the X to
          close.
        </p>
      </Sheet>
    </Section>
  );
}

function Section({
  id,
  title,
  note,
  children,
}: {
  id: string;
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="flex scroll-mt-6 flex-col gap-stack">
      <h2
        id={`${id}-h`}
        className="border-neutral-200 border-b pb-2 font-display text-display-sm uppercase"
      >
        {title}
      </h2>
      {note && <p className="-mt-1 text-neutral-500 text-sm">{note}</p>}
      {children}
    </section>
  );
}

function Sub({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-neutral-500 text-xs uppercase tracking-wide">{title}</p>
      {children}
    </div>
  );
}

function Swatch({ className, label, note }: { className: string; label: string; note: string }) {
  return (
    <div className={`rounded-control p-3 ring-1 ring-black/5 ring-inset ${className}`}>
      <p className="font-semibold text-sm">{label}</p>
      <p className="text-xs">{note}</p>
    </div>
  );
}

const MONTHS = ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const NET = ["830.00", "1980.00", "-244.60", "2070.00", "1293.80", "2008.70"];
const NAMES = Array.from({ length: 23 }, (_, i) => `Product ${i + 1}`);

function DataViews() {
  const list = useListControls(NAMES, (n) => n, 5);
  return (
    <Section id="data" title="Data" note="Notifying rows, charts, search and pagination.">
      <Sub title="UserAvatar · DiceBear Loops, seeded by account id (null = loading)">
        <div className="flex items-center gap-3">
          {["did:privy:dev", "did:privy:alice", "did:privy:bob"].map((seed) => (
            <UserAvatar key={seed} seed={seed} />
          ))}
          <UserAvatar seed={null} />
        </div>
      </Sub>
      <Sub title="StatCard · notifying row (tone, link)">
        <div className="grid grid-cols-2 gap-3">
          <StatCard
            label="Gross sales"
            value="RM 659.93"
            note="+12% vs previous period"
            to="/dev/components"
          />
          <StatCard label="Needs review" tone="danger" value="2" note="Sales to check" />
        </div>
      </Sub>
      <Sub title="ColumnChart · diverging (P&L), chart tokens, hover/focus tooltips">
        <Card>
          <CardBody>
            <ColumnChart
              diverging
              label="Net per month"
              data={NET.map((v, i) => ({
                key: MONTHS[i] ?? String(i),
                axis: MONTHS[i] ?? "",
                value: v,
                label: `${MONTHS[i] ?? ""} · net MYR ${v}`,
              }))}
            />
            <ChartLegend
              items={[
                { label: "Profit", swatch: "bg-chart-positive" },
                { label: "Loss", swatch: "bg-chart-negative" },
              ]}
            />
          </CardBody>
        </Card>
      </Sub>
      <Sub title="Search + pagination (useListControls, 5 per page)">
        <Card>
          <CardBody>
            <SearchField value={list.query} onChange={list.setQuery} label="Search products" />
            <ul className="text-sm">
              {list.pageItems.map((n) => (
                <li key={n} className="py-1">
                  {n}
                </li>
              ))}
            </ul>
          </CardBody>
          <CardFooter>
            <Pagination
              page={list.page}
              pageCount={list.pageCount}
              from={list.from}
              to={list.to}
              matches={list.matches}
              onPage={list.setPage}
              noun="products"
              nounOne="product"
            />
          </CardFooter>
        </Card>
      </Sub>
    </Section>
  );
}
