import { BrowserRouter } from "react-router";
import { AppErrorBoundary } from "./components/layout/AppErrorBoundary";
import { DevDataToggle } from "./dev/DevDataToggle";
import { devRecording } from "./dev/mode";
import { AuthRoot } from "./features/auth/AuthRoot";
import { preloadForUrl } from "./pages";
import { AppProviders } from "./providers/AppProviders";

// Fetch the chunks the first URL needs (and Privy, for a returning merchant) while React starts.
preloadForUrl(window.location.pathname);

export function App() {
  // Dev only: ?record=1 photographs the Sell screens for the landing, so dev chrome is hidden
  // (the landing stamps "Example" on each shot).
  const recording = import.meta.env.DEV && devRecording();
  return (
    <AppProviders>
      <BrowserRouter>
        <AppErrorBoundary>
          <AuthRoot />
        </AppErrorBoundary>
        {import.meta.env.DEV && !recording && <DevDataToggle />}
      </BrowserRouter>
    </AppProviders>
  );
}
