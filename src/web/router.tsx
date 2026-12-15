import { Suspense } from "react";
import { type Location, Route, Routes, useLocation } from "react-router";
import { AppShell, SignedInLayout } from "./components/layout/AppShell";
import { preloadLanding } from "./features/auth/AuthGate";
import { mightBeSignedIn } from "./features/auth/session-hint";
import { lazyRoute } from "./lib/lazy-route";
import { useModalBackground } from "./lib/useModalBackground";

// Every page and modal is its own chunk, and so is the signed-in chrome (AppShell): the entry bundle
// carries only Privy and the auth gate. The signed-out landing is its own chunk too (AuthGate).
// Once signed in, the layout prefetches the rest when idle.
const OverviewPage = lazyRoute(() =>
  import("./features/home/OverviewPage").then((m) => m.OverviewPage),
);
const SellPage = lazyRoute(() => import("./features/sell/SellPage").then((m) => m.SellPage));
const SalesPage = lazyRoute(() => import("./features/sales/SalesPage").then((m) => m.SalesPage));
const SaleModal = lazyRoute(() => import("./features/sales/SaleModal").then((m) => m.SaleModal));
const ProductsPage = lazyRoute(() =>
  import("./features/products/ProductsPage").then((m) => m.ProductsPage),
);
const ProductModal = lazyRoute(() =>
  import("./features/products/ProductModal").then((m) => m.ProductModal),
);
const ProfileModal = lazyRoute(() =>
  import("./features/profile/ProfilePage").then((m) => m.ProfileModal),
);
const ExportPage = lazyRoute(() =>
  import("./features/export/ExportPage").then((m) => m.ExportPage),
);

/** Signed-in chunks, prefetched when idle after sign-in. Most-visited first. */
const APP_CHUNKS = [
  OverviewPage,
  SellPage,
  SalesPage,
  ProductsPage,
  ExportPage,
  SaleModal,
  ProductModal,
  ProfileModal,
] as const;

// DEV ONLY: component gallery. The dynamic import sits in a dead branch in production builds, so
// the gallery is never bundled.
const ComponentGallery = import.meta.env.DEV
  ? lazyRoute(() => import("./dev/ComponentGallery").then((m) => m.ComponentGallery))
  : null;

/** Start fetching the chunks the first URL needs while Privy initialises. */
function preloadForUrl(pathname: string) {
  const path = pathname.replace(/\/+$/, "") || "/";
  // Likely signed out: the landing is what renders, so fetch its chunk while Privy initialises.
  if (!mightBeSignedIn()) return preloadLanding();
  SignedInLayout.preload();
  if (path === "/sell") return SellPage.preload();
  if (path.startsWith("/sales")) {
    SalesPage.preload();
    if (path !== "/sales") SaleModal.preload();
    return;
  }
  if (path.startsWith("/products")) {
    ProductsPage.preload();
    if (path !== "/products") ProductModal.preload();
    return;
  }
  if (path === "/export") return ExportPage.preload();
  OverviewPage.preload();
  if (path === "/profile") ProfileModal.preload();
}
preloadForUrl(window.location.pathname);

// Signed in: five pages in the sidebar (Overview, Shop, Sales, Products, Export) and three routed
// modals over them (a sale, a product, Profile & settings) using react-router's "background
// location" pattern (lib/modal-paths.ts).
export function AppRoutes() {
  const location = useLocation();
  const background = useModalBackground();
  return (
    <>
      <PageRoutes location={background ?? location} />
      {background && (
        <Suspense fallback={null}>
          <Routes>
            <Route path="profile" element={<ProfileModal />} />
            <Route path="products/:id" element={<ProductModal />} />
            <Route path="sales/:id" element={<SaleModal />} />
          </Routes>
        </Suspense>
      )}
    </>
  );
}

function PageRoutes({ location }: { location: Partial<Location> }) {
  return (
    <Routes location={location}>
      <Route element={<AppShell prefetch={APP_CHUNKS} />}>
        <Route index element={<OverviewPage />} />
        <Route path="sell" element={<SellPage />} />
        <Route path="sales" element={<SalesPage />} />
        <Route path="products" element={<ProductsPage />} />
        <Route path="export" element={<ExportPage />} />
      </Route>
      {ComponentGallery && (
        <Route
          path="dev/components"
          element={
            <Suspense fallback={null}>
              <ComponentGallery />
            </Suspense>
          }
        />
      )}
    </Routes>
  );
}
