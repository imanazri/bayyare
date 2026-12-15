import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "@web/components/ui/icons";
import { cn } from "@web/lib/utils";
import * as React from "react";
import { type DayButton, DayPicker, getDefaultClassNames, type Locale } from "react-day-picker";

/** 40 px round arrow button, as on our other icon buttons. */
const navButtonClass =
  "inline-flex size-(--cell-size) items-center justify-center rounded-pill text-ink transition-colors select-none hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2 aria-disabled:pointer-events-none aria-disabled:opacity-40";

/**
 * Month grid (react-day-picker) in our look: 40 px day cells, the selected day filled with the
 * brand lime and ink text, today marked with a hairline ring, outside days in neutral-400 and
 * disabled days struck through. No movement: colours only.
 */
function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  captionLayout = "label",
  locale,
  formatters,
  components,
  ...props
}: React.ComponentProps<typeof DayPicker>) {
  const defaultClassNames = getDefaultClassNames();

  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn(
        "group/calendar bg-white p-1 text-ink [--cell-size:--spacing(10)] in-data-[slot=popover-content]:bg-transparent",
        String.raw`rtl:**:[.rdp-button\_next>svg]:rotate-180`,
        String.raw`rtl:**:[.rdp-button\_previous>svg]:rotate-180`,
        className,
      )}
      captionLayout={captionLayout}
      locale={locale}
      formatters={{
        formatMonthDropdown: (date) => date.toLocaleString(locale?.code, { month: "short" }),
        ...formatters,
      }}
      classNames={{
        root: cn("w-fit", defaultClassNames.root),
        months: cn("relative flex flex-col gap-4 md:flex-row", defaultClassNames.months),
        month: cn("flex w-full flex-col gap-2", defaultClassNames.month),
        nav: cn(
          "absolute inset-x-0 top-0 flex w-full items-center justify-between gap-1",
          defaultClassNames.nav,
        ),
        button_previous: cn(navButtonClass, defaultClassNames.button_previous),
        button_next: cn(navButtonClass, defaultClassNames.button_next),
        month_caption: cn(
          "flex h-(--cell-size) w-full items-center justify-center px-(--cell-size)",
          defaultClassNames.month_caption,
        ),
        dropdowns: cn(
          "flex h-(--cell-size) w-full items-center justify-center gap-1.5 font-semibold text-base",
          defaultClassNames.dropdowns,
        ),
        dropdown_root: cn("relative rounded-control-sm", defaultClassNames.dropdown_root),
        dropdown: cn("absolute inset-0 bg-white opacity-0", defaultClassNames.dropdown),
        caption_label: cn(
          "font-semibold text-base select-none",
          captionLayout !== "label" &&
            "flex items-center gap-1 rounded-control-sm [&>svg]:size-3.5 [&>svg]:text-neutral-500",
          defaultClassNames.caption_label,
        ),
        month_grid: cn("w-full border-collapse", defaultClassNames.month_grid),
        weekdays: cn("flex", defaultClassNames.weekdays),
        weekday: cn(
          "w-(--cell-size) flex-1 py-1 font-normal text-neutral-500 text-xs select-none",
          defaultClassNames.weekday,
        ),
        week: cn("mt-1 flex w-full", defaultClassNames.week),
        week_number_header: cn("w-(--cell-size) select-none", defaultClassNames.week_number_header),
        week_number: cn("text-neutral-500 text-xs select-none", defaultClassNames.week_number),
        day: cn(
          "group/day relative aspect-square h-full w-full p-0 text-center select-none",
          defaultClassNames.day,
        ),
        // Range ends are lime like a single selection; the days between get the brand tint.
        range_start: cn("rounded-l-pill bg-brand-100", defaultClassNames.range_start),
        range_middle: cn("bg-brand-100", defaultClassNames.range_middle),
        range_end: cn("rounded-r-pill bg-brand-100", defaultClassNames.range_end),
        today: cn(defaultClassNames.today),
        outside: cn(defaultClassNames.outside),
        disabled: cn(defaultClassNames.disabled),
        hidden: cn("invisible", defaultClassNames.hidden),
        ...classNames,
      }}
      components={{
        Root: ({ className, rootRef, ...props }) => {
          return <div data-slot="calendar" ref={rootRef} className={cn(className)} {...props} />;
        },
        Chevron: ({ className, orientation, ...props }) => {
          if (orientation === "left") {
            return <ChevronLeftIcon className={cn("size-5", className)} {...props} />;
          }

          if (orientation === "right") {
            return <ChevronRightIcon className={cn("size-5", className)} {...props} />;
          }

          return <ChevronDownIcon className={cn("size-4", className)} {...props} />;
        },
        DayButton: ({ ...props }) => <CalendarDayButton locale={locale} {...props} />,
        WeekNumber: ({ children, ...props }) => {
          return (
            <td {...props}>
              <div className="flex size-(--cell-size) items-center justify-center text-center">
                {children}
              </div>
            </td>
          );
        },
        ...components,
      }}
      {...props}
    />
  );
}

function CalendarDayButton({
  className,
  day,
  modifiers,
  locale,
  ...props
}: React.ComponentProps<typeof DayButton> & { locale?: Partial<Locale> }) {
  const defaultClassNames = getDefaultClassNames();

  // Follow keyboard moves with real focus. No scroll: the popover may not be positioned yet.
  const ref = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (modifiers.focused) ref.current?.focus({ preventScroll: true });
  }, [modifiers.focused]);

  const selected = Boolean(modifiers.selected && !modifiers.range_middle);

  return (
    <button
      ref={ref}
      type="button"
      data-day={day.date.toLocaleDateString(locale?.code)}
      data-selected-single={
        modifiers.selected &&
        !modifiers.range_start &&
        !modifiers.range_end &&
        !modifiers.range_middle
      }
      data-range-start={modifiers.range_start}
      data-range-end={modifiers.range_end}
      data-range-middle={modifiers.range_middle}
      className={cn(
        "relative mx-auto inline-flex aspect-square size-(--cell-size) items-center justify-center rounded-pill text-sm tabular-nums transition-colors",
        "focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-1",
        "disabled:cursor-not-allowed disabled:text-neutral-300 disabled:line-through",
        selected
          ? "bg-brand-400 font-semibold text-ink"
          : modifiers.outside
            ? "text-neutral-400 hover:bg-neutral-100"
            : "text-ink hover:bg-neutral-100",
        modifiers.today && !selected && "font-semibold ring-1 ring-neutral-300 ring-inset",
        defaultClassNames.day_button,
        className,
      )}
      {...props}
    />
  );
}

export { Calendar, CalendarDayButton };
