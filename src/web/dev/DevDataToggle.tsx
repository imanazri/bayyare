// DEV ONLY: break-UI data switch, fixed bottom-centre above the tab bar. Plain chrome on purpose.
import { DATA_MODES, type DataMode, devDataMode, setDevDataMode } from "./mode";

const LABEL: Record<DataMode, string> = {
  live: "Live",
  demo: "Demo",
  worst: "Worst",
  empty: "Empty",
  one: "One",
  huge: "1,000",
  error: "Error",
};

export function DevDataToggle() {
  const active: DataMode = devDataMode() ?? "live";
  return (
    <nav
      aria-label="Dev data mode"
      className="fixed bottom-[76px] left-1/2 z-50 flex w-max max-w-[calc(100vw-1rem)] -translate-x-1/2 flex-wrap justify-center gap-0.5 rounded-full bg-neutral-200/95 p-0.5 font-sans text-[11px] shadow"
    >
      {DATA_MODES.map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={m === active}
          onClick={() => setDevDataMode(m)}
          className={`rounded-full px-1.5 py-1 ${m === active ? "bg-white font-semibold text-neutral-900" : "text-neutral-600"}`}
        >
          {LABEL[m]}
        </button>
      ))}
    </nav>
  );
}
