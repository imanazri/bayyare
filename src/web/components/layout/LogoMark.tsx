/**
 * The Bayyare mark (the user's logo, 2026-12-15): a lime chevron-and-Y on deep green. The same
 * drawing is `public/favicon.svg`. Decorative: put the name in text or an aria-label beside it.
 */
export function LogoMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 ${className}`}
    >
      <rect width="48" height="48" fill="#00531E" />
      <path
        d="M6.125 6.8125H14.7188L24 16.0938L33.2812 6.8125H41.875L24 24.6875L6.125 6.8125Z"
        fill="#D7FF2A"
      />
      <path
        d="M5.78125 19.875L10.25 15.4062L24 29.1562L37.75 15.4062L42.2188 19.875L27.7812 34.3125V41.1875H20.2188V34.3125L5.78125 19.875Z"
        fill="#D7FF2A"
      />
    </svg>
  );
}
