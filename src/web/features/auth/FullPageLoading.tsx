/**
 * A page-sized chunk or the profile still loading: a plain blank page, not a spinner. These waits
 * are short (cached or prefetched chunks), and a flash of "Loading…" reads worse than nothing.
 */
export function FullPageLoading() {
  return <div className="min-h-full" aria-busy="true" />;
}
