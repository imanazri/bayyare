import { cn } from "@web/lib/utils";
import { LogoMark } from "./LogoMark";

/**
 * The mark plus the product name in the display face. The name is real text, so the lockup reads
 * as "Bayyare". Pass `alt=""` when a parent link already names it ("Bayyare home") to hide it.
 * The name is ink; pass a text colour in `className` (e.g. `text-white`) on a dark background.
 * `size="sm"` is 16 px tall, to sit on a line of small print (the landing footer).
 */
export function Logo({
  alt = "Bayyare",
  className = "",
  size = "md",
}: {
  alt?: string;
  className?: string;
  size?: "md" | "sm";
}) {
  const sm = size === "sm";
  return (
    <span
      aria-hidden={alt === "" ? true : undefined}
      className={cn(
        "inline-flex shrink-0 items-center text-ink",
        sm ? "gap-1.5" : "gap-2",
        className,
      )}
    >
      <LogoMark size={sm ? 16 : 28} />
      <span className={cn("font-display uppercase leading-none", sm ? "text-xs" : "text-xl")}>
        Bayyare
      </span>
    </span>
  );
}
