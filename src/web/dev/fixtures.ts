// DEV ONLY: break-UI fixtures served at the api() boundary when ?data=<mode> is set.
// Worst-case values are realistic or the schema's actual limit (see docs/decisions.md, break-ui).
// Never imported in production (api.ts loads this behind import.meta.env.DEV).
import { getFiatCurrency } from "@shared/currencies";
import type { ContactRole, InvoiceDirection, InvoiceStatus } from "@shared/domain";
import type { ContactDto } from "@shared/schemas/contact";
import type { ActivityItem, DashboardDto } from "@shared/schemas/dashboard";
import type { InvoiceDto, PublicInvoiceDto } from "@shared/schemas/invoice";
import type { CurrenciesResponse } from "@shared/schemas/market";
import type { MeResponse } from "@shared/schemas/me";
import type { PaymentDto, QuoteDto } from "@shared/schemas/payment";
import type { ProfileDto } from "@shared/schemas/profile";
import { ApiRequestError } from "../lib/api";
import type { DataMode } from "./mode";

type Mode = Exclude<DataMode, "live">;

const WALLET = "7mqxzxxEtQAZfFurwkP8x4rj1aSBragSaFGTwkAVkM4p";
const SUPPLIER_WALLET = "GCX2VZH1TgU2Ym7wPe5ahBsTqMSLrKLj33XfNikiyz8N";
const SIG =
  "5H4AdiQ8nFvXwT1bK3uGJ9sYpLm2cRz7eVhN6oWqA4xD8fBtUyCj5kPgMsHn3rEaZ1vL9wQ2iXoT7bYdF6mKpR";
const MINT = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
const explorer = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;

const day = (offset: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const ts = (offsetMinutes: number) => new Date(Date.now() + offsetMinutes * 60_000).toISOString();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

// ---------- worst-case values (realistic, or the schema limit) ----------
const LONG_BUSINESS = "Wiśniewska-Kowalczyk Design & Brand Consultancy Sp. z o.o.";
const LONG_EMAIL = "bartholomew.fitzgerald@northwind-industries-holdings.example.com";
const LONG_ADDRESS =
  "Unit 23-08, Tower B, The Vertical Business Suite, Bangsar South City, No. 8 Jalan Kerinchi, 59200 Kuala Lumpur, Wilayah Persekutuan, Malaysia";
const LONG_BILL_REF = "PO-2026-NORTHWIND-HOLDINGS-APAC-Q4-REVISED-FINAL-v12"; // max 120
const LONG_ITEM =
  "Brand identity system: primary and secondary logo lockups, colour palette with accessible contrast pairs, typography scale, iconography set (48 icons), stationery templates, and a 40-page usage guideline PDF, including two rounds of revisions";
const LONG_NOTES =
  "Payment terms: net 14 days from the issue date. Please include the invoice number in your payment reference. Late payments may incur a 1.5% monthly charge. All deliverables remain the property of the studio until paid in full. Thank you for your business — it was a pleasure working with your team on this project.";

const NAMES = [
  "Aleksandra Wiśniewska-Kowalczyk",
  "Jo",
  "Nguyễn Thị Minh Khai Trading Co., Ltd.",
  "株式会社サンプル商事",
  "مؤسسة الخليج للتجارة",
  "🍜 Ramen Bros",
  "Northwind Industries Holdings (Asia Pacific) Private Limited",
  "Sir Charles Montgomery III",
];

// ---------- builders ----------
function contact(n: number, over: Partial<ContactDto> = {}): ContactDto {
  const roles: ContactRole[] = ["customer", "supplier", "both"];
  return {
    id: id(n),
    name: `Contact ${n}`,
    email: null,
    country: null,
    billingAddress: null,
    roles: roles[n % 3] ?? "customer",
    preferredCurrency: null,
    walletAddress: null,
    createdAt: ts(-n * 60),
    updatedAt: ts(-n * 60),
    ...over,
  };
}

function payment(n: number, over: Partial<PaymentDto> = {}): PaymentDto {
  return {
    id: id(9000 + n),
    type: "INVOICE_RECEIPT",
    status: "finalized",
    reviewReason: null,
    signature: SIG,
    explorerUrl: explorer(SIG),
    sender: SUPPLIER_WALLET,
    recipient: WALLET,
    usdcAmount: "33.215184",
    network: "devnet",
    settledAt: ts(-n * 90),
    reportingCurrency: "myr",
    reportingPrice: "4.4",
    reportingValue: "146.15",
    valuationTimestamp: ts(-n * 90),
    ...over,
  };
}

function invoice(n: number, over: Partial<InvoiceDto> = {}): InvoiceDto {
  const direction: InvoiceDirection = over.direction ?? "RECEIVABLE";
  const status: InvoiceStatus = over.status ?? "open";
  const issued = status !== "draft";
  const name = over.contactName ?? `Contact ${n}`;
  return {
    id: id(1000 + n),
    direction,
    invoiceNumber:
      direction === "RECEIVABLE"
        ? `INV-${String(n).padStart(4, "0")}`
        : `BILL-${String(n).padStart(4, "0")}`,
    externalBillRef: null,
    contactId: id(n),
    contactName: name,
    issueDate: day(-10),
    dueDate: day(4),
    currency: "usd",
    total: "150.00",
    status,
    createdAt: ts(-n * 120),
    description: null,
    discountPercent: "0",
    taxPercent: "0",
    subtotal: "150.00",
    discountAmount: "0.00",
    taxAmount: "0.00",
    items: [
      {
        id: id(5000 + n),
        description: "Design work",
        quantity: "1",
        unitPrice: "150",
        lineTotal: "150.00",
      },
    ],
    publicPath: direction === "RECEIVABLE" && issued ? `/checkout/demo-token-${n}` : null,
    recipientWallet: issued ? (direction === "RECEIVABLE" ? WALLET : SUPPLIER_WALLET) : null,
    contactSnapshot: issued ? { name, email: null, country: null, billingAddress: null } : null,
    issuedAt: issued ? ts(-n * 100) : null,
    updatedAt: ts(-n * 100),
    payments: [],
    ...over,
  };
}

function activity(n: number, over: Partial<ActivityItem> = {}): ActivityItem {
  return {
    id: id(9500 + n),
    type: "INVOICE_RECEIPT",
    status: "finalized",
    reviewReason: null,
    direction: "in",
    usdcAmount: "150.015002",
    network: "devnet",
    counterparty: "Contact 1",
    invoiceId: id(1001),
    invoiceNumber: "INV-0001",
    settledAt: ts(-n * 300),
    signature: SIG,
    explorerUrl: explorer(SIG),
    reportingValue: "660.07",
    reportingCurrency: "myr",
    ...over,
  };
}

// ---------- datasets ----------
type Dataset = {
  me: MeResponse;
  profile: ProfileDto;
  dashboard: DashboardDto;
  contacts: ContactDto[];
  invoices: InvoiceDto[];
  publicInvoice: PublicInvoiceDto | null;
  quote: QuoteDto;
};

const me = (usdc: string, sol: string): MeResponse => ({
  privyUserId: "did:privy:dev",
  email: "dev@example.com",
  wallet: { address: WALLET, network: "devnet", usdcMint: MINT },
  balances: { sol, usdc, usdcBaseUnits: usdc.replace(".", "") },
});

const profile = (over: Partial<ProfileDto> = {}): ProfileDto => ({
  businessName: "Lim Design Studio",
  billingDetails: { address: "12 Jalan Telawi, Bangsar", email: "hello@limdesign.my", taxId: null },
  reportingCurrency: "myr",
  walletAddress: WALLET,
  email: "dev@example.com",
  ...over,
});

const emptyTotals = { total: "0.00", count: 0, unvalued: 0 };
const noOutstanding = { count: 0, overdue: 0, byCurrency: [], indicativeTotal: "0.00" };

function quoteFor(total: string, currency: string, usdc: string): QuoteDto {
  return {
    reference: "97jkaMPmveHoYsAQbqzBZcHamXoXotZUE8uobYrFz1Yv",
    invoiceCurrency: currency,
    invoiceTotal: total,
    usdcAmount: usdc,
    usdcBaseUnits: usdc.replace(".", "").replace(/^0+/, ""),
    usdcPrice: "160.6513",
    priceSourceAt: ts(-0.5),
    createdAt: ts(0),
    expiresAt: ts(1),
    recipient: WALLET,
    network: "devnet",
    mint: MINT,
  };
}

function publicFrom(
  inv: InvoiceDto,
  biz: ProfileDto,
  receipt: PublicInvoiceDto["receipt"],
): PublicInvoiceDto {
  return {
    invoiceNumber: inv.invoiceNumber,
    status: inv.status,
    issueDate: inv.issueDate,
    dueDate: inv.dueDate,
    currency: inv.currency,
    description: inv.description,
    items: inv.items.map(({ id: _id, ...rest }) => rest),
    discountPercent: inv.discountPercent,
    taxPercent: inv.taxPercent,
    subtotal: inv.subtotal,
    discountAmount: inv.discountAmount,
    taxAmount: inv.taxAmount,
    total: inv.total,
    business: {
      businessName: biz.businessName,
      billingAddress: biz.billingDetails.address ?? null,
      email: biz.billingDetails.email ?? null,
      taxId: biz.billingDetails.taxId ?? null,
    },
    billedTo: { name: inv.contactName },
    recipientWallet: inv.recipientWallet ?? WALLET,
    network: "devnet",
    receipt,
  };
}

function demo(): Dataset {
  const contacts = [
    contact(1, {
      name: "Acme Sdn Bhd",
      email: "ap@acme.my",
      roles: "customer",
      preferredCurrency: "usd",
    }),
    contact(2, {
      name: "Tokyo Print Co",
      roles: "supplier",
      walletAddress: SUPPLIER_WALLET,
      preferredCurrency: "jpy",
    }),
    contact(3, { name: "Berlin Labs GmbH", roles: "both", country: "DE" }),
  ];
  const invoices = [
    invoice(1, { contactName: "Acme Sdn Bhd", status: "open" }),
    invoice(2, {
      contactName: "Berlin Labs GmbH",
      currency: "eur",
      total: "420.00",
      subtotal: "420.00",
      status: "paid",
      payments: [payment(1, { usdcAmount: "456.521740", reportingValue: "2008.70" })],
    }),
    invoice(3, { contactName: "Acme Sdn Bhd", status: "draft", total: "80.00" }),
    invoice(4, {
      direction: "PAYABLE",
      contactName: "Tokyo Print Co",
      currency: "jpy",
      total: "15000",
      subtotal: "15000",
      items: [
        {
          id: id(5004),
          description: "Business cards",
          quantity: "500",
          unitPrice: "30",
          lineTotal: "15000",
        },
      ],
    }),
  ];
  const p = profile();
  return {
    me: me("19.000000", "4.98"),
    profile: p,
    contacts,
    invoices,
    dashboard: {
      reportingCurrency: "myr",
      wallet: {
        address: WALLET,
        network: "devnet",
        usdc: "19.000000",
        sol: "4.98",
        indicativeValue: "83.60",
        priceAsOf: ts(-1),
      },
      income: { total: "2008.70", count: 1, unvalued: 0 },
      expense: emptyTotals,
      receivables: {
        count: 1,
        overdue: 0,
        byCurrency: [{ currency: "usd", total: "150.00", count: 1 }],
        indicativeTotal: "659.93",
      },
      payables: {
        count: 1,
        overdue: 0,
        byCurrency: [{ currency: "jpy", total: "15000", count: 1 }],
        indicativeTotal: "438.54",
      },
      needsReview: 0,
      recent: [
        activity(1, {
          counterparty: "Berlin Labs GmbH",
          invoiceNumber: "INV-0002",
          usdcAmount: "456.52174",
          reportingValue: "2008.70",
        }),
      ],
    },
    publicInvoice: publicFrom(invoices[0] as InvoiceDto, p, null),
    quote: quoteFor("150.00", "usd", "149.985002"),
  };
}

function worst(): Dataset {
  const contacts = NAMES.map((name, i) =>
    contact(i + 1, {
      name,
      email: i % 2 === 0 ? LONG_EMAIL : null,
      country: i === 0 ? "PL" : i === 2 ? "VN" : null,
      billingAddress: i === 0 ? LONG_ADDRESS : null,
      preferredCurrency: ["kwd", "jpy", "vnd", null][i % 4] ?? null,
      walletAddress: i % 3 === 1 ? SUPPLIER_WALLET : null,
    }),
  );
  const reviewPayments: PaymentDto[] = [
    payment(1, {
      status: "review",
      reviewReason: "underpaid",
      usdcAmount: "7781.229999",
      reportingValue: null,
      reportingCurrency: null,
    }),
    payment(2, {
      status: "review",
      reviewReason: "invoice_void",
      usdcAmount: "1234567890.123457",
      reportingValue: "5432098716.54",
      reportingCurrency: "myr",
    }),
    payment(3, {
      status: "finalized",
      reviewReason: null,
      usdcAmount: "0.000001",
      reportingValue: "0.00",
    }),
  ];
  const statuses: InvoiceStatus[] = [
    "review",
    "open",
    "draft",
    "paid",
    "void",
    "pending",
    "open",
    "open",
  ];
  const invoices = NAMES.map((name, i) => {
    const cur = ["kwd", "jpy", "vnd", "usd", "idr", "eur", "myr", "bhd"][i] ?? "usd";
    const minor = getFiatCurrency(cur)?.minorUnits ?? 2;
    const big =
      [
        "1234567.891",
        "123456789012345",
        "987654321000",
        "999999999999999.99",
        "45000000000",
        "0.01",
        "1284500.00",
        "12.345",
      ][i] ?? "1.00";
    return invoice(i + 1, {
      direction: i === 5 ? "PAYABLE" : "RECEIVABLE",
      contactName: name,
      invoiceNumber: i === 5 ? "BILL-10284" : `INV-${String(10284 + i)}`,
      externalBillRef: i === 5 ? LONG_BILL_REF : null,
      currency: cur,
      total: big,
      subtotal: big,
      status: statuses[i] ?? "open",
      dueDate: i % 2 === 0 ? day(-400) : day(1),
      description: i === 0 ? LONG_NOTES : null,
      discountPercent: i === 0 ? "12.5" : "0",
      taxPercent: i === 0 ? "8.25" : "0",
      discountAmount: i === 0 ? "154320.986" : (0).toFixed(minor),
      taxAmount: i === 0 ? "89113.149" : (0).toFixed(minor),
      items: [
        {
          id: id(5100 + i),
          description: LONG_ITEM,
          quantity: "1250.7500",
          unitPrice: "987.654321",
          lineTotal: big,
        },
        {
          id: id(5200 + i),
          description: "Rush fee",
          quantity: "1",
          unitPrice: "0.000001",
          lineTotal: (0).toFixed(minor),
        },
        {
          id: id(5300 + i),
          description: "印刷 — 名刺 両面カラー",
          quantity: "0.0001",
          unitPrice: "999999999999999",
          lineTotal: big,
        },
      ],
      contactSnapshot:
        statuses[i] === "draft"
          ? null
          : { name, email: LONG_EMAIL, country: "PL", billingAddress: LONG_ADDRESS },
      payments:
        i === 0
          ? reviewPayments
          : i === 3
            ? [payment(4, { usdcAmount: "999999899999999.990001" })]
            : [],
    });
  });
  const p = profile({
    businessName: LONG_BUSINESS,
    billingDetails: {
      address: LONG_ADDRESS,
      email: LONG_EMAIL,
      taxId: "PL-5260250995-VAT-EU-REG-0001",
    },
    reportingCurrency: "kwd",
    email: LONG_EMAIL,
  });
  const currencies = [
    "bhd",
    "eur",
    "idr",
    "jpy",
    "krw",
    "kwd",
    "myr",
    "usd",
    "vnd",
    "chf",
    "gbp",
    "inr",
  ];
  return {
    me: { ...me("1234567890.123456", "0.000005"), email: LONG_EMAIL },
    profile: p,
    contacts,
    invoices,
    dashboard: {
      reportingCurrency: "kwd",
      wallet: {
        address: WALLET,
        network: "devnet",
        usdc: "1234567890.123456",
        sol: "0.000005",
        indicativeValue: "379506148.236",
        priceAsOf: ts(-4),
      },
      income: { total: "98765432109.876", count: 1284, unvalued: 37 },
      expense: { total: "0.000", count: 1, unvalued: 1 },
      receivables: {
        count: 1283,
        overdue: 1001,
        byCurrency: currencies.map((c, i) => ({
          currency: c,
          total: i === 3 ? "123456789012345" : "9876543210.99",
          count: i + 1,
        })),
        indicativeTotal: null,
      },
      payables: {
        count: 1,
        overdue: 1,
        byCurrency: [{ currency: "idr", total: "45000000000", count: 1 }],
        indicativeTotal: "880.531",
      },
      needsReview: 1,
      recent: [
        activity(1, {
          counterparty: NAMES[6] ?? "",
          invoiceNumber: "INV-10290",
          usdcAmount: "1234567890.123457",
          reportingValue: "379506148.236",
          reportingCurrency: "kwd",
        }),
        activity(2, {
          type: "EXTERNAL_TRANSFER",
          direction: "out",
          counterparty: SUPPLIER_WALLET,
          invoiceId: null,
          invoiceNumber: null,
          reportingValue: null,
          reportingCurrency: null,
          usdcAmount: "0.000001",
        }),
        activity(3, {
          status: "review",
          reviewReason: "invoice_void",
          counterparty: NAMES[0] ?? "",
          invoiceNumber: "INV-10284",
          reportingValue: null,
          reportingCurrency: null,
        }),
        activity(4, {
          type: "BILL_PAYMENT",
          direction: "out",
          counterparty: NAMES[3] ?? "",
          invoiceNumber: "BILL-10284",
          reportingCurrency: "myr",
          reportingValue: "12.34",
        }),
        activity(5, { counterparty: "Jo", invoiceNumber: "INV-10285", status: "pending" }),
      ],
    },
    publicInvoice: publicFrom(invoices[0] as InvoiceDto, p, {
      signature: SIG,
      explorerUrl: explorer(SIG),
      usdcAmount: "7781.229999",
      settledAt: ts(-3),
    }),
    quote: quoteFor("1234567.891", "kwd", "4012345.678902"),
  };
}

function empty(): Dataset {
  return {
    me: me("0.000000", "0"),
    profile: profile({ businessName: null, billingDetails: {}, reportingCurrency: "usd" }),
    contacts: [],
    invoices: [],
    dashboard: {
      reportingCurrency: "usd",
      wallet: {
        address: WALLET,
        network: "devnet",
        usdc: "0.000000",
        sol: "0",
        indicativeValue: "0.00",
        priceAsOf: ts(-1),
      },
      income: emptyTotals,
      expense: emptyTotals,
      receivables: noOutstanding,
      payables: noOutstanding,
      needsReview: 0,
      recent: [],
    },
    publicInvoice: null,
    quote: quoteFor("1.00", "usd", "0.999901"),
  };
}

function one(): Dataset {
  const c = contact(1, { name: "Jo", roles: "customer" });
  const inv = invoice(1, {
    contactName: "Jo",
    items: [
      { id: id(5001), description: "Logo", quantity: "1", unitPrice: "1", lineTotal: "1.00" },
    ],
    total: "1.00",
    subtotal: "1.00",
    status: "review",
    payments: [
      payment(1, {
        status: "review",
        reviewReason: "late",
        usdcAmount: "1.000000",
        reportingValue: "1.00",
        reportingCurrency: "usd",
      }),
    ],
  });
  const p = profile({ businessName: "J", reportingCurrency: "usd" });
  return {
    me: me("1.000000", "1"),
    profile: p,
    contacts: [c],
    invoices: [inv],
    dashboard: {
      reportingCurrency: "usd",
      wallet: {
        address: WALLET,
        network: "devnet",
        usdc: "1.000000",
        sol: "1",
        indicativeValue: "1.00",
        priceAsOf: ts(-1),
      },
      income: { total: "1.00", count: 1, unvalued: 1 },
      expense: { total: "1.00", count: 1, unvalued: 0 },
      receivables: {
        count: 1,
        overdue: 1,
        byCurrency: [{ currency: "usd", total: "1.00", count: 1 }],
        indicativeTotal: "1.00",
      },
      payables: {
        count: 1,
        overdue: 0,
        byCurrency: [{ currency: "eur", total: "1.00", count: 1 }],
        indicativeTotal: "1.09",
      },
      needsReview: 1,
      recent: [
        activity(1, {
          counterparty: "Jo",
          usdcAmount: "1.000000",
          reportingValue: "1.00",
          reportingCurrency: "usd",
        }),
      ],
    },
    publicInvoice: publicFrom(inv, p, null),
    quote: quoteFor("1.00", "usd", "0.999901"),
  };
}

function huge(): Dataset {
  const base = worst();
  const contacts = Array.from({ length: 1000 }, (_, i) =>
    contact(i + 1, {
      name: `${NAMES[i % NAMES.length]} ${i + 1}`,
      email: i % 4 === 0 ? LONG_EMAIL : null,
    }),
  );
  const statuses: InvoiceStatus[] = ["open", "paid", "draft", "review", "void", "pending"];
  const invoices = Array.from({ length: 1000 }, (_, i) =>
    invoice(i + 1, {
      direction: i % 5 === 4 ? "PAYABLE" : "RECEIVABLE",
      contactName: contacts[i]?.name ?? "",
      status: statuses[i % statuses.length] ?? "open",
      total: `${(i + 1) * 1000}.00`,
      dueDate: day((i % 30) - 15),
    }),
  );
  return { ...base, contacts, invoices };
}

const BUILDERS: Record<Exclude<Mode, "error">, () => Dataset> = { demo, worst, empty, one, huge };
let cache: { mode: Mode; data: Dataset } | undefined;

const notFound = () => new ApiRequestError(404, { code: "not_found", message: "Not found" });

/** Answer an /api request from the fixture for `mode`. Actions (POST/PATCH/DELETE) are refused,
 * except quotes, so the quote panels can be stress-tested too. */
export async function devFixture(mode: Mode, path: string, init: RequestInit): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 150)); // let loading states paint
  if (mode === "error") {
    throw new ApiRequestError(503, {
      code: "database_unavailable",
      message: "The database is temporarily unavailable. Please try again in a moment.",
    });
  }
  if (cache?.mode !== mode) cache = { mode, data: BUILDERS[mode]() };
  const d = cache.data;
  const url = new URL(path, "https://dev.local");
  const method = (init.method ?? "GET").toUpperCase();
  const parts = url.pathname.split("/").filter(Boolean);

  if (method === "POST" && parts.at(-1) === "quote") return d.quote;
  if (method !== "GET") {
    throw new ApiRequestError(400, {
      code: "dev_fixture",
      message: "Dev data mode: actions are disabled. Switch the toggle to Live to make changes.",
    });
  }

  switch (parts[0]) {
    case "me":
      return d.me;
    case "profile":
      return d.profile;
    case "dashboard":
      return d.dashboard;
    case "currencies": {
      const codes = [
        "usd",
        "eur",
        "jpy",
        "myr",
        "kwd",
        "bhd",
        "idr",
        "vnd",
        "krw",
        "gbp",
        "sgd",
        "inr",
      ];
      return {
        currencies: codes.flatMap((c) => {
          const f = getFiatCurrency(c);
          return f ? [{ code: c, name: f.name, minorUnits: f.minorUnits }] : [];
        }),
        source: "snapshot",
        asOf: null,
      } satisfies CurrenciesResponse;
    }
    case "contacts": {
      if (parts[1]) return d.contacts.find((c) => c.id === parts[1]) ?? Promise.reject(notFound());
      const role = url.searchParams.get("role");
      return {
        contacts: role
          ? d.contacts.filter((c) => c.roles === role || c.roles === "both")
          : d.contacts,
      };
    }
    case "invoices": {
      if (parts[1]) return d.invoices.find((i) => i.id === parts[1]) ?? Promise.reject(notFound());
      const direction = url.searchParams.get("direction");
      return { invoices: d.invoices.filter((i) => i.direction === direction) };
    }
    case "public":
      if (d.publicInvoice) return d.publicInvoice;
      throw notFound();
    default:
      throw notFound();
  }
}
