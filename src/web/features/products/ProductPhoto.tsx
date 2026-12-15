import { useProductPhoto } from "@web/features/commerce/queries";
import { cn } from "@web/lib/utils";

/** "Kaya toast set" → "KT"; "☕" → "☕". */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.slice(0, 2).map((w) => Array.from(w)[0] ?? "");
  return letters.join("").toUpperCase() || "?";
}

/**
 * A product's photo, filling its box (give it a size or an aspect ratio). Without a photo: the
 * product's initials on grey. Decorative: the name is always next to it in text.
 *
 * `src` shows a photo that isn't saved yet (the editor's preview).
 */
export function ProductPhoto({
  product,
  src,
  className,
  initialsClassName = "text-sm",
}: {
  product: { id?: string | null; name: string; imageVersion?: string | null };
  src?: string | null;
  className?: string;
  initialsClassName?: string;
}) {
  const photo = useProductPhoto(src === undefined ? product.id : null, product.imageVersion);
  const shown = src === undefined ? photo.data : src;
  const waiting = src === undefined && Boolean(product.imageVersion) && photo.isPending;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative grid shrink-0 place-items-center overflow-hidden bg-neutral-100 text-neutral-500",
        waiting && "motion-safe:animate-pulse",
        className,
      )}
    >
      {shown ? (
        <img src={shown} alt="" draggable={false} className="size-full object-cover" />
      ) : waiting ? null : (
        <span className={cn("select-none font-semibold leading-none", initialsClassName)}>
          {initials(product.name)}
        </span>
      )}
    </span>
  );
}
