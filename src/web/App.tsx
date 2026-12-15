import { BrowserRouter } from "react-router";
import { DevDataToggle } from "./dev/DevDataToggle";
import { devRecording } from "./dev/mode";
import { AppProviders } from "./providers/AppProviders";
import { AppRoutes } from "./router";

export function App() {
  // Dev only: ?record=1 films the landing's till video, so dev chrome gives way to an
  // "Example" badge on every frame.
  const recording = import.meta.env.DEV && devRecording();
  return (
    <AppProviders>
      <BrowserRouter>
        <AppRoutes />
        {import.meta.env.DEV && !recording && <DevDataToggle />}
        {recording && (
          <div className="pointer-events-none fixed top-2 left-1/2 z-[100] -translate-x-1/2 rounded-pill bg-ink px-3 py-1 font-semibold text-white text-xs uppercase tracking-wide">
            Example
          </div>
        )}
      </BrowserRouter>
    </AppProviders>
  );
}
