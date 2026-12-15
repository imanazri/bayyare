// Pure calendar-date helpers for DateField. Dates are ISO "yyyy-mm-dd" strings at the edges and
// UTC-midnight Date objects inside, so the user's time zone can never shift a day. The month grid
// and keyboard moves are react-day-picker's (shadcn/calendar.tsx, run in UTC).

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseIsoDate(iso: string): Date | null {
  const m = ISO.exec(iso);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  const date = new Date(Date.UTC(y, mo, d));
  // Reject overflow like 2026-02-30 (Date would roll it into March).
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo && date.getUTCDate() === d
    ? date
    : null;
}

export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Today's calendar date in the user's local time zone, as ISO. */
export function localTodayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** ISO strings compare correctly as strings; null bounds are open. */
export function isOutOfRange(iso: string, min?: string, max?: string): boolean {
  return (
    (min !== undefined && min !== "" && iso < min) || (max !== undefined && max !== "" && iso > max)
  );
}

export function clampIso(iso: string, min?: string, max?: string): string {
  if (min && iso < min) return min;
  if (max && iso > max) return max;
  return iso;
}
