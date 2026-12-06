import { BrowserRouter } from "react-router";
import { DevDataToggle } from "./dev/DevDataToggle";
import { AppProviders } from "./providers/AppProviders";
import { AppRoutes } from "./router";

export function App() {
  return (
    <AppProviders>
      <BrowserRouter>
        <AppRoutes />
        {import.meta.env.DEV && <DevDataToggle />}
      </BrowserRouter>
    </AppProviders>
  );
}
