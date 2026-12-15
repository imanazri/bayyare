import { Calendar as DayCalendar } from "@web/components/ui/shadcn/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@web/components/ui/shadcn/popover";
import { useId, useState } from "react";
import { Button } from "./Button";
import { clampIso, isOutOfRange, localTodayIso, parseIsoDate, toIsoDate } from "./calendar";
import { controlClass, describedBy, type FieldCommon, FieldShell } from "./Field";
import { CalendarIcon } from "./icons";

// Dates are UTC-midnight (see calendar.ts) and the calendar runs in UTC, so every formatter pins
// timeZone to UTC: the user's own zone can never shift a day.
const fieldFmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" });
const monthFmt = new Intl.DateTimeFormat(undefined, {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const dayLabelFmt = new Intl.DateTimeFormat(undefined, { dateStyle: "full", timeZone: "UTC" });
const weekdayFmt = new Intl.DateTimeFormat(undefined, { weekday: "narrow", timeZone: "UTC" });

type WeekDay = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** Locale's first day of the week (0 = Sunday … 6 = Saturday); Monday when the browser can't say. */
function localeWeekStart(): WeekDay {
  try {
    const locale = new Intl.Locale(navigator.language) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number };
      weekInfo?: { firstDay: number };
    };
    const firstDay = locale.getWeekInfo?.().firstDay ?? locale.weekInfo?.firstDay;
    return firstDay === undefined ? 1 : ((firstDay % 7) as WeekDay); // Intl uses 7 for Sunday
  } catch {
    return 1;
  }
}

/**
 * Replacement for <input type="date">: a field-styled trigger opening an anchored calendar
 * (shadcn Popover + Calendar). Value is ISO "yyyy-mm-dd" ("" = empty). `min`/`max` disable days
 * outside the range.
 */
export function DateField({
  label,
  value,
  onChange,
  error,
  hint,
  className,
  min,
  max,
  placeholder = "Choose a date",
  disabled,
}: FieldCommon & {
  value: string;
  onChange: (value: string) => void;
  min?: string | undefined;
  max?: string | undefined;
  placeholder?: string;
  disabled?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const selected = parseIsoDate(value);

  function choose(iso: string) {
    onChange(iso);
    setOpen(false); // the popover hands focus back to the trigger
  }

  const today = localTodayIso();
  const todayAllowed = !isOutOfRange(today, min, max);

  return (
    <FieldShell id={id} label={label} error={error} hint={hint} className={className}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            disabled={disabled}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy(id, error, hint)}
            // @container: the icon hides when the field is too narrow (half-width on a 320–375 px
            // phone) so the full date always fits.
            className={controlClass(
              error,
              "@container flex items-center justify-between gap-2 text-left",
            )}
          >
            <span className={`min-w-0 truncate ${selected ? "tabular-nums" : "text-neutral-500"}`}>
              {selected ? fieldFmt.format(selected) : placeholder}
            </span>
            <CalendarIcon className="hidden shrink-0 text-neutral-500 @[8.5rem]:block" />
          </button>
        </PopoverTrigger>

        <PopoverContent
          aria-label={label}
          align="start"
          sideOffset={6}
          collisionPadding={16}
          className="w-auto gap-2 p-2"
          // The calendar focuses the chosen day (or today) itself.
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <Calendar value={value} onSelect={choose} min={min} max={max} autoFocus />
          <div className="flex justify-end border-neutral-100 border-t pt-2">
            <Button variant="ghost" disabled={!todayAllowed} onClick={() => choose(today)}>
              Today
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </FieldShell>
  );
}

/**
 * One month of days on ISO strings (shadcn Calendar, react-day-picker, in UTC). Arrows move a day
 * or a week, Home / End the week, PageUp / PageDown a month (Shift: a year), Enter picks.
 * Opens on `focusIso`'s month, else the chosen day's, else today's (clamped to `min`/`max`).
 */
export function Calendar({
  value,
  onSelect,
  min,
  max,
  focusIso,
  autoFocus = false,
}: {
  value: string;
  onSelect: (iso: string) => void;
  min?: string | undefined;
  max?: string | undefined;
  focusIso?: string;
  /** Focus the chosen day (or today) on mount. */
  autoFocus?: boolean;
}) {
  const weekStart = useState(localeWeekStart)[0];
  const today = parseIsoDate(localTodayIso()) ?? undefined;
  const minDate = min ? parseIsoDate(min) : null;
  const maxDate = max ? parseIsoDate(max) : null;
  const startMonth = parseIsoDate(clampIso(focusIso || value || localTodayIso(), min, max));

  return (
    <DayCalendar
      mode="single"
      required
      timeZone="UTC"
      weekStartsOn={weekStart}
      fixedWeeks
      autoFocus={autoFocus}
      selected={parseIsoDate(value) ?? undefined}
      onSelect={(date: Date) => onSelect(toIsoDate(date))}
      defaultMonth={startMonth ?? today}
      today={today}
      disabled={[
        ...(minDate ? [{ before: minDate }] : []),
        ...(maxDate ? [{ after: maxDate }] : []),
      ]}
      formatters={{
        formatCaption: (date) => monthFmt.format(date),
        formatWeekdayName: (date) => weekdayFmt.format(date),
      }}
      labels={{
        labelDayButton: (date, modifiers) =>
          `${modifiers.today ? "Today, " : ""}${dayLabelFmt.format(date)}${modifiers.selected ? ", selected" : ""}`,
        labelPrevious: () => "Previous month",
        labelNext: () => "Next month",
      }}
    />
  );
}
