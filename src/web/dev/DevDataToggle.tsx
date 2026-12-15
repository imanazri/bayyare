// DEV ONLY: break-UI data switch, fixed bottom-centre above the tab bar. Plain chrome on purpose.
import { DATA_MODES, type DataMode, devDataMode, setDevDataMode } from "./mode";

const LABEL: Record<DataMode, string> = {
  live: "Live",
  demo: "Demo",
  worst: "Worst",
  empty: "Empty",
  one: "One",
  huge: "1,000",
  "first-run": "New",
  error: "Error",
};

/** Hidden in Live mode so real testing (e.g. on a phone via the tunnel) can't be switched to fake
 * data by a stray tap. Open any page with ?data=worst (or demo/empty/one/huge/first-run/error) to show it. */
export function DevDataToggle() {
  const mode = devDataMode();
  if (!mode) return null;
  const active: DataMode = mode;
  return (
    <div className="fixed bottom-[calc(6.5rem+env(safe-area-inset-bottom))] md:bottom-[calc(0.75rem+env(safe-area-inset-bottom))] left-1/2 z-50 flex w-max max-w-[calc(100vw-1rem)] -translate-x-1/2 flex-col items-center gap-1 font-sans">
      <p className="rounded-full bg-danger-600 px-2 py-0.5 font-semibold text-[10px] text-white uppercase tracking-wide">
        Fake data · not your account
      </p>
      <nav
        aria-label="Dev data mode"
        className="flex flex-wrap justify-center gap-0.5 rounded-full bg-neutral-200/95 p-0.5 font-sans text-[11px] shadow"
      >
        {DATA_MODES.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={m === active}
            onClick={() => setDevDataMode(m)}
            className={`rounded-full px-1.5 py-1 ${m === active ? "bg-white font-semibold text-ink" : "text-neutral-600"}`}
          >
            {LABEL[m]}
          </button>
        ))}
      </nav>
    </div>
  );
}
