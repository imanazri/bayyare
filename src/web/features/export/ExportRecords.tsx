import { EXPORT_FILES, exportQuery } from "@shared/schemas/export";
import { Button } from "@web/components/ui/Button";
import { Card, CardBody, CardHeader } from "@web/components/ui/Card";
import { DateField } from "@web/components/ui/DateField";
import { errorMessage, issuesToFieldErrors } from "@web/components/ui/form-errors";
import { InfoTip } from "@web/components/ui/InfoTip";
import { FileDownloadIcon } from "@web/components/ui/icons";
import { Picker } from "@web/components/ui/Picker";
import { useApiDownload } from "@web/lib/useApi";
import { useState } from "react";

type Preset = "year" | "lastYear" | "quarter" | "month" | "all" | "custom";

const PRESET_LABELS: Record<Preset, string> = {
  year: "This year",
  lastYear: "Last year",
  quarter: "This quarter",
  month: "This month",
  all: "All time",
  custom: "Custom range",
};

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

/** Inclusive UTC calendar range for a preset (the server files sales by UTC date). */
export function rangeFor(
  preset: Exclude<Preset, "custom">,
  now = new Date(),
): { from: string; to: string } {
  const y = now.getUTCFullYear();
  const today = ymd(now);
  if (preset === "year") return { from: `${y}-01-01`, to: today };
  if (preset === "lastYear") return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
  if (preset === "month") return { from: `${today.slice(0, 8)}01`, to: today };
  if (preset === "quarter") {
    const q = Math.floor(now.getUTCMonth() / 3) * 3;
    return { from: `${y}-${pad(q + 1)}-01`, to: today };
  }
  return { from: "2020-01-01", to: today };
}

function save(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

/**
 * CSV records for the merchant's accountant (sales, line items, payments and products) as one card:
 * Download in the header, the period below.
 */
export function ExportRecords() {
  const download = useApiDownload();
  const [preset, setPreset] = useState<Preset>("year");
  const [custom, setCustom] = useState(() => rangeFor("year"));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [state, setState] = useState<
    | { kind: "idle" }
    | { kind: "busy" }
    | { kind: "done"; files: number }
    | { kind: "error"; message: string }
  >({ kind: "idle" });

  const range = preset === "custom" ? custom : rangeFor(preset);

  async function run() {
    const parsed = exportQuery.safeParse(range);
    if (!parsed.success) {
      setErrors(issuesToFieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    setState({ kind: "busy" });
    try {
      const q = new URLSearchParams(parsed.data).toString();
      // Fetch every file first so a failure never leaves a partial set.
      const files = await Promise.all(EXPORT_FILES.map((f) => download(`/exports/${f}.csv?${q}`)));
      for (const f of files) save(f.blob, f.filename);
      setState({ kind: "done", files: files.length });
    } catch (err) {
      setState({ kind: "error", message: errorMessage(err) });
    }
  }

  return (
    <Card as="section" aria-labelledby="export-title">
      <CardHeader
        titleId="export-title"
        title={
          <span className="inline-flex items-center gap-1">
            CSV records
            <InfoTip label="What's in the export">
              Four CSV files: sales, line items, Solana payments and products. Sales by sale date,
              payments by settlement date (UTC). Fiat values on payments are indicative, captured
              when each payment settled.
            </InfoTip>
          </span>
        }
        description="Sales, line items, Solana payments and products. Fiat values are indicative. Not tax advice."
        action={
          <Button variant="secondary" onClick={() => void run()} loading={state.kind === "busy"}>
            {state.kind !== "busy" && <FileDownloadIcon size={18} />}
            {state.kind === "busy" ? "Preparing…" : "Download CSV"}
          </Button>
        }
      />
      <CardBody>
        <Picker
          label="Period"
          value={preset}
          options={(Object.keys(PRESET_LABELS) as Preset[]).map((p) => ({
            value: p,
            label: PRESET_LABELS[p],
            ...(p === "custom"
              ? {}
              : { description: (({ from, to }) => `${from} to ${to}`)(rangeFor(p)) }),
          }))}
          onChange={(p) => {
            setPreset(p as Preset);
            setErrors({});
            setState({ kind: "idle" });
          }}
        />
        {preset === "custom" && (
          <div className="grid grid-cols-1 gap-stack min-[360px]:grid-cols-2">
            <DateField
              label="From"
              value={custom.from}
              onChange={(from) => setCustom((c) => ({ ...c, from }))}
              error={errors.from}
            />
            <DateField
              label="To"
              value={custom.to}
              onChange={(to) => setCustom((c) => ({ ...c, to }))}
              error={errors.to}
            />
          </div>
        )}
        <div aria-live="polite" className="text-sm empty:hidden">
          {state.kind === "done" && (
            <p className="text-success-800">
              Downloaded {state.files} files: sales, items, payments and products.
            </p>
          )}
          {state.kind === "error" && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="text-danger-700" role="alert">
                {state.message}
              </p>
              <Button variant="ghost" onClick={() => void run()}>
                Retry
              </Button>
            </div>
          )}
        </div>
      </CardBody>
    </Card>
  );
}
