import { cn } from "@web/lib/utils";
import { Spinner as SpinnerPrimitive } from "./shadcn/spinner";

/**
 * Loading spinner (shadcn `spinner` on MingCute loading_3). Decorative by default: pair it with
 * visible text or pass `label` to announce it (visually hidden). Keeps spinning under reduced
 * motion, just slower.
 */
export function Spinner({
  size = 20,
  label,
  className,
}: {
  size?: number;
  label?: string;
  className?: string;
}) {
  const icon = <SpinnerPrimitive size={size} aria-hidden />;
  if (!label) return <span className={cn("inline-flex shrink-0", className)}>{icon}</span>;
  return (
    <output className={cn("inline-flex shrink-0", className)}>
      {icon}
      <span className="sr-only">{label}</span>
    </output>
  );
}
