import type { ReactNode } from "react";

/**
 * One label/value pair in a read-only details list (`<dl>`): small grey label over the value.
 * An unset value says so (`empty`) rather than leaving a gap. `wide` spans both columns from `sm`.
 */
export function DetailItem({
  label,
  children,
  empty = "Not set",
  wide = false,
}: {
  label: string;
  children: ReactNode;
  empty?: string;
  wide?: boolean;
}) {
  const has = children !== null && children !== undefined && children !== false && children !== "";
  return (
    <div className={`flex min-w-0 flex-col gap-0.5 ${wide ? "sm:col-span-2" : ""}`}>
      <dt className="text-neutral-500 text-xs">{label}</dt>
      <dd className={`[overflow-wrap:anywhere] ${has ? "" : "text-neutral-500"}`}>
        {has ? children : empty}
      </dd>
    </div>
  );
}
