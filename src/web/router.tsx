import { Suspense } from "react";
import { type Location, Route, Routes, useLocation } from "react-router";
import { AppShell } from "./components/layout/AppShell";
import { lazyRoute } from "./lib/lazy-route";
import { useModalBackground } from "./lib/useModalBackground";
import {
  APP_CHUNKS,
  ExportPage,
  OverviewPage,
  ProductModal,
  ProductsPage,
  ProfileModal,
  SaleModal,
  SalesPage,
  SellPage,
} from "./pages";

// The signed-in route tree. Its own chunk (pages.ts → AppRoutes), rendered by AuthRoot inside
// PrivyRoot only for a signed-in merchant (or a dev fixture mode).

// DEV ONLY: component gallery. The dynamic import sits in a dead branch in production builds, so
// the gallery is never bundled.
const ComponentGallery = import.meta.env.DEV
  ? lazyRoute(() => import("./dev/ComponentGallery").then((m) => m.ComponentGallery))
  : null;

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
