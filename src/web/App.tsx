import { BrowserRouter } from "react-router";
import { DevDataToggle } from "./dev/DevDataToggle";
import { devRecording } from "./dev/mode";
import { AppProviders } from "./providers/AppProviders";
import { AppRoutes } from "./router";

export function App() {
  // Dev only: ?record=1 photographs the Sell screens for the landing, so dev chrome is hidden
  // (the landing stamps "Example" on each shot).
  const recording = import.meta.env.DEV && devRecording();
  return (
    <AppProviders>
      <BrowserRouter>
        <AppRoutes />
        {import.meta.env.DEV && !recording && <DevDataToggle />}
      </BrowserRouter>
    </AppProviders>
  );
}
