import { LoadingState } from "@web/components/ui/States";
import { SidebarInset, SidebarProvider } from "@web/components/ui/shadcn/sidebar";
import { preloadWhenIdle } from "@web/lib/lazy-route";
import { cn } from "@web/lib/utils";
import { type CSSProperties, Suspense, useEffect } from "react";
import { Outlet, useLocation } from "react-router";
import { AppHeader } from "./AppHeader";
import { AppSidebar } from "./AppSidebar";

type Preloadable = { preload: () => void };

/** The rail never collapses on tablets: every destination stays one tap away. */
const keepOpen = () => {};
const RAIL = { "--sidebar-width": "6rem" } as CSSProperties;

/**
 * The signed-in app chrome: the left rail (a drawer on phones), then the page. Built for a tablet
 * on the counter first; phones still work. Its own chunk: AppShell loads it only after AuthGate
 * lets the user through, so the landing never downloads it.
 *
 * The till (`/sell`) takes the whole screen on tablets: products and cart side by side, each
 * scrolling on its own, no footer. Every other page sits in a centred column.
 *
 * `prefetch`: the signed-in pages and modals (each its own chunk), fetched once the browser is idle
 * so pages and sheets open without a network wait.
 */
export function SignedInLayout({ prefetch }: { prefetch: readonly Preloadable[] }) {
  useEffect(() => preloadWhenIdle(prefetch), [prefetch]);
  // Under a routed modal this is the page behind it (Routes passes the background location).
  const { pathname } = useLocation();
  const till = pathname === "/sell";

  return (
    <SidebarProvider open onOpenChange={keepOpen} style={RAIL}>
      <AppSidebar />
      <SidebarInset>
        {/* Grey wash behind the top of the page, multiplied onto the body so
            the page grain shows through. No `isolate` on a parent, or the blend has nothing
            underneath it. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-78 bg-linear-to-b from-page-wash to-white mix-blend-multiply"
        />
        <div
          className={cn(
            "flex min-h-svh w-full flex-col gap-section px-page pt-4 pb-8 md:px-8 md:pt-8",
            till
              ? // The till fills the screen, its cart pinned to the right edge. Its left edge (title,
                // search, products) lines up with the other pages' column: the same left as a
                // centred max-w-6xl box with 32 px gutters, i.e. 32 px until the screen is wider.
                "md:h-svh md:gap-4 md:pt-6 md:pr-6 md:pb-6 md:pl-[max(2rem,calc((100%-72rem)/2+2rem))]"
              : "mx-auto max-w-6xl",
          )}
        >
          <AppHeader />
          <div className={cn("flex-1", till && "md:min-h-0")}>
            <Suspense fallback={<LoadingState />}>
              <Outlet />
            </Suspense>
          </div>
          {!till && (
            <footer className="flex items-center justify-between pt-10 font-medium text-neutral-500 text-xs">
              <span>by Iman Nazri</span>
              <span>2026</span>
            </footer>
          )}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
