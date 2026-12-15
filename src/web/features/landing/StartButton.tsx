import { cn } from "@web/lib/utils";
import { COPY } from "./content";

/** The landing's primary CTA, "Start selling": an ink pill on white, a lime one on the dark cloth. */
export function StartButton({
  onClick,
  tone = "ink",
  className,
}: {
  onClick: () => void;
  tone?: "ink" | "lime";
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex min-h-12 items-center justify-center rounded-pill px-7 font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
        tone === "lime"
          ? "bg-brand-400 text-ink hover:bg-brand-300 focus-visible:outline-brand-400"
          : "bg-ink text-white hover:bg-neutral-800 focus-visible:outline-ink",
        className,
      )}
    >
      {COPY.start}
    </button>
  );
}
