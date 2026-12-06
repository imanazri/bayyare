export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="grid auto-cols-fr grid-flow-col rounded-xl bg-neutral-100 p-1">
      <legend className="sr-only">{label}</legend>
      {options.map((o) => (
        <label
          key={o.value}
          className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg font-medium text-sm has-focus-visible:outline-2 has-focus-visible:outline-neutral-900 ${
            o.value === value ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500"
          }`}
        >
          <input
            type="radio"
            className="sr-only"
            name={label}
            value={o.value}
            checked={o.value === value}
            onChange={() => onChange(o.value)}
          />
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}
