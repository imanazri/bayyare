import { OPTION_LIMITS, type OptionGroup } from "@shared/product-options";
import { Button } from "@web/components/ui/Button";
import { TextField } from "@web/components/ui/Field";
import { CloseIcon, PlusIcon } from "@web/components/ui/icons";

/** An option group as typed: blank extra prices are free, and rows get stable ids for React. */
export type DraftGroup = { id: number; name: string; choices: DraftChoice[] };
export type DraftChoice = { id: number; name: string; extra: string };

let nextId = 1;
const uid = () => nextId++;
const blankChoice = (): DraftChoice => ({ id: uid(), name: "", extra: "" });

export function toDraftGroups(groups: readonly OptionGroup[]): DraftGroup[] {
  return groups.map((g) => ({
    id: uid(),
    name: g.name,
    choices: g.choices.map((c) => ({
      id: uid(),
      name: c.name,
      // A free choice shows as blank rather than "0.00".
      extra: /^0*(\.0*)?$/.test(c.priceDelta) ? "" : c.priceDelta,
    })),
  }));
}

/**
 * The groups as the API takes them. Fully blank rows and groups are dropped (an "Add choice" the
 * merchant didn't fill isn't an error); anything half-filled is kept for the schema to flag.
 */
export function fromDraftGroups(groups: readonly DraftGroup[]): OptionGroup[] {
  return groups.flatMap((g) => {
    const choices = g.choices
      .filter((c) => c.name.trim() !== "" || c.extra.trim() !== "")
      .map((c) => ({ name: c.name.trim(), priceDelta: c.extra.trim() || "0" }));
    if (g.name.trim() === "" && choices.length === 0) return [];
    return [{ name: g.name.trim(), choices }];
  });
}

/** Comparable form for the unsaved-changes check. */
export const draftKey = (groups: readonly DraftGroup[]) => JSON.stringify(fromDraftGroups(groups));

/**
 * Up to two options (Size, Milk…), each with its choices and an optional extra price. The till
 * asks for one choice per option. Errors use the schema's paths ("options.0.choices.1.name").
 */
export function OptionsEditor({
  groups,
  onChange,
  currency,
  errors,
}: {
  groups: DraftGroup[];
  onChange: (groups: DraftGroup[]) => void;
  currency: string;
  errors: Record<string, string>;
}) {
  const editGroup = (gi: number, patch: (g: DraftGroup) => DraftGroup) =>
    onChange(groups.map((g, i) => (i === gi ? patch(g) : g)));
  const editChoice = (gi: number, ci: number, patch: Partial<DraftChoice>) =>
    editGroup(gi, (g) => ({
      ...g,
      choices: g.choices.map((c, i) => (i === ci ? { ...c, ...patch } : c)),
    }));
  const extraLabel = currency ? `Extra (${currency.toUpperCase()})` : "Extra";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-sm">Options</p>
          <p className="text-neutral-600 text-sm">Sizes, flavours, colours</p>
        </div>
        {groups.length < OPTION_LIMITS.groups && (
          <Button
            variant="secondary"
            className="min-h-11 shrink-0"
            onClick={() =>
              onChange([
                ...groups,
                { id: uid(), name: "", choices: [blankChoice(), blankChoice()] },
              ])
            }
          >
            <PlusIcon size={16} />
            Add option
          </Button>
        )}
      </div>
      {errors.options && (
        <p role="alert" className="text-danger-700 text-sm">
          {errors.options}
        </p>
      )}

      {groups.map((g, gi) => {
        const label = g.name.trim() || `Option ${gi + 1}`;
        const choicesError = errors[`options.${gi}.choices`];
        return (
          <fieldset
            key={g.id}
            className="flex min-w-0 flex-col gap-3 border-neutral-200 border-t-[0.5px] pt-4"
          >
            <legend className="sr-only">{label}</legend>
            <div className="grid grid-cols-[minmax(0,1fr)_2.75rem] items-start gap-2">
              <TextField
                label="Option"
                value={g.name}
                onChange={(v) => editGroup(gi, (x) => ({ ...x, name: v }))}
                error={errors[`options.${gi}.name`]}
                placeholder={gi === 0 ? "e.g. Size" : "e.g. Milk"}
                maxLength={OPTION_LIMITS.name}
                autoComplete="off"
              />
              <Button
                variant="ghost"
                aria-label={`Remove ${label}`}
                className="mt-6 size-11 px-0"
                onClick={() => onChange(groups.filter((_, i) => i !== gi))}
              >
                <CloseIcon size={18} />
              </Button>
            </div>

            <div className="flex flex-col gap-2">
              <div
                aria-hidden="true"
                className="grid grid-cols-[minmax(0,1fr)_7rem_2.75rem] gap-2 text-neutral-600 text-sm"
              >
                <span>Choices</span>
                <span>{extraLabel}</span>
              </div>
              {g.choices.map((c, ci) => (
                <div
                  key={c.id}
                  className="grid grid-cols-[minmax(0,1fr)_7rem_2.75rem] items-start gap-2"
                >
                  <TextField
                    label={`${label} choice ${ci + 1}`}
                    labelHidden
                    value={c.name}
                    onChange={(v) => editChoice(gi, ci, { name: v })}
                    error={errors[`options.${gi}.choices.${ci}.name`]}
                    placeholder={ci === 0 ? (gi === 0 ? "Regular" : "Dairy") : ""}
                    maxLength={OPTION_LIMITS.name}
                    autoComplete="off"
                  />
                  <TextField
                    label={`${label} choice ${ci + 1} extra price`}
                    labelHidden
                    value={c.extra}
                    onChange={(v) => editChoice(gi, ci, { extra: v })}
                    error={errors[`options.${gi}.choices.${ci}.priceDelta`]}
                    inputMode="decimal"
                    placeholder="0.00"
                    autoComplete="off"
                    inputClassName="tabular-nums"
                  />
                  <Button
                    variant="ghost"
                    aria-label={`Remove ${c.name.trim() || `choice ${ci + 1}`}`}
                    className="size-11 px-0"
                    disabled={g.choices.length === 1}
                    onClick={() =>
                      editGroup(gi, (x) => ({
                        ...x,
                        choices: x.choices.filter((_, i) => i !== ci),
                      }))
                    }
                  >
                    <CloseIcon size={16} />
                  </Button>
                </div>
              ))}
              {choicesError && (
                <p role="alert" className="text-danger-700 text-sm">
                  {choicesError}
                </p>
              )}
              {g.choices.length < OPTION_LIMITS.choices && (
                <Button
                  variant="ghost"
                  className="min-h-11 self-start"
                  onClick={() =>
                    editGroup(gi, (x) => ({ ...x, choices: [...x.choices, blankChoice()] }))
                  }
                >
                  <PlusIcon size={16} />
                  Add choice
                </Button>
              )}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}
