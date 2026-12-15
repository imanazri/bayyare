import { cn } from "@web/lib/utils";
import { LogoMark } from "./LogoMark";

/**
 * The mark plus the product name in the display face. The name is real text, so the lockup reads
 * as "Bayyare". Pass `alt=""` when a parent link already names it ("Bayyare home") to hide it.
 * The name is ink; pass a text colour in `className` (e.g. `text-white`) on a dark background.
 */
export function Logo({ alt = "Bayyare", className = "" }: { alt?: string; className?: string }) {
  return (
    <span
      aria-hidden={alt === "" ? true : undefined}
      className={cn("inline-flex shrink-0 items-center gap-2 text-ink", className)}
    >
      <LogoMark size={28} />
      <span className="font-display text-xl uppercase leading-none">Bayyare</span>
    </span>
  );
}
