import { mightBeSignedIn } from "./features/auth/session-hint";
import { lazyRoute } from "./lib/lazy-route";

// Every page and modal is its own chunk, and so is the signed-in chrome (SignedInLayout). This file
// only declares them (dynamic imports), so the entry can start fetching what the first URL needs
// without pulling in Privy or any page code. Once signed in, the layout prefetches the rest when
// idle.
export const OverviewPage = lazyRoute(() =>
  import("./features/home/OverviewPage").then((m) => m.OverviewPage),
);
export const SellPage = lazyRoute(() => import("./features/sell/SellPage").then((m) => m.SellPage));
export const SalesPage = lazyRoute(() =>
  import("./features/sales/SalesPage").then((m) => m.SalesPage),
);
export const SaleModal = lazyRoute(() =>
  import("./features/sales/SaleModal").then((m) => m.SaleModal),
);
export const ProductsPage = lazyRoute(() =>
  import("./features/products/ProductsPage").then((m) => m.ProductsPage),
);
export const ProductModal = lazyRoute(() =>
  import("./features/products/ProductModal").then((m) => m.ProductModal),
);
export const ProfileModal = lazyRoute(() =>
  import("./features/profile/ProfilePage").then((m) => m.ProfileModal),
);
export const ExportPage = lazyRoute(() =>
  import("./features/export/ExportPage").then((m) => m.ExportPage),
);

/** The signed-in chrome, split out so signed-out visitors (the landing) never download it. */
export const SignedInLayout = lazyRoute(() =>
  import("./components/layout/SignedInLayout").then((m) => m.SignedInLayout),
);

/** The signed-out landing. */
export const LandingPage = lazyRoute(() =>
  import("./features/landing/LandingPage").then((m) => m.LandingPage),
);

/** Privy (login, session, wallets): its own chunk, so the landing paints without it. */
export const PrivyRoot = lazyRoute(() => import("./providers/PrivyRoot").then((m) => m.PrivyRoot));

/** The signed-in route tree (layout, gates, routed modals). Needs PrivyRoot above it. */
export const AppRoutes = lazyRoute(() => import("./router").then((m) => m.AppRoutes));

/** Signed-in chunks, prefetched when idle after sign-in. Most-visited first. */
export const APP_CHUNKS = [
  OverviewPage,
  SellPage,
  SalesPage,
  ProductsPage,
  ExportPage,
  SaleModal,
  ProductModal,
  ProfileModal,
] as const;

/** Start fetching the chunks the first URL needs, in parallel, before anything renders. */
export function preloadForUrl(pathname: string) {
  const path = pathname.replace(/\/+$/, "") || "/";
  // Likely signed out: the landing is what renders. Privy waits until the page has settled
  // (features/auth/AuthRoot.tsx).
  if (!mightBeSignedIn()) return LandingPage.preload();
  PrivyRoot.preload();
  AppRoutes.preload();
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
