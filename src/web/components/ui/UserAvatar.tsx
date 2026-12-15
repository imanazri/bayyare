import { Avatar, Style } from "@dicebear/core/lite";
import loops from "@dicebear/styles/loops.json";
import { useReducedMotion } from "@web/lib/useReducedMotion";
import { useMemo } from "react";
import { SkeletonBox } from "skullet/react";

// Parsed once per page load. `lite` skips DiceBear's runtime validators: the style JSON ships
// with the package and the options below are fixed, so there's nothing untrusted to check.
const LOOPS = new Style(loops);

/**
 * The account's DiceBear "Loops" pattern (CC0 1.0, by DiceBear), seeded with the user's Privy id:
 * the SVG as a data URI plus its seeded background colour (one of Loops' twelve dark 700-shades,
 * all ≥ 4.5:1 against white). Rendered locally; the seed never leaves the browser. Animated with
 * DiceBear's CSS keyframes inside the SVG unless the user prefers reduced motion (the SVG's own
 * media query isn't reliable inside an `<img>`, so we render a still SVG instead). `animate: false`
 * always renders it still.
 */
export function useLoopsArt(
  seed: string | null,
  { round = false, animate = true }: { round?: boolean; animate?: boolean } = {},
): { src: string; color: string } | null {
  const still = useReducedMotion() || !animate;
  return useMemo(() => {
    if (!seed) return null;
    const avatar = new Avatar(LOOPS, { seed, borderRadius: round ? 50 : 0, animation: !still });
    const bg = avatar.toJSON().options.backgroundColor;
    const color = (Array.isArray(bg) ? bg[0] : bg) ?? "#1e293b";
    return { src: avatar.toDataUri(), color };
  }, [seed, still, round]);
}

/**
 * The account avatar (see `useLoopsArt`): every account gets its own pattern from the moment it's
 * created, the same on every device. Decorative: the business name or email is always next to it.
 */
export function UserAvatar({
  seed,
  className = "size-11",
}: {
  seed: string | null;
  className?: string;
}) {
  const art = useLoopsArt(seed, { round: true });
  return art ? (
    <img src={art.src} alt="" aria-hidden="true" className={`shrink-0 rounded-full ${className}`} />
  ) : (
    <span aria-hidden="true" className={`block shrink-0 overflow-hidden rounded-full ${className}`}>
      <SkeletonBox width="100%" height="100%" radius="50%" />
    </span>
  );
}
