import { Button } from "@web/components/ui/Button";
import { MenuIcon } from "@web/components/ui/icons";
import { useSidebar } from "@web/components/ui/shadcn/sidebar";
import { Link } from "react-router";
import { Logo } from "./Logo";

/**
 * Phones only: the wordmark on the left and a labelled white "Menu" button on the right, which
 * opens the full-screen menu. Tablets and up have the rail, so no top bar.
 */
export function AppHeader() {
  const { toggleSidebar, openMobile } = useSidebar();
  return (
    <header className="flex items-center justify-between gap-3 md:hidden">
      <Link
        to="/"
        aria-label="Bayyare home"
        className="-ml-1 flex min-h-11 shrink-0 items-center rounded-control px-1 focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2"
      >
        <Logo alt="" />
      </Link>
      <Button
        variant="secondary"
        aria-expanded={openMobile}
        onClick={toggleSidebar}
        className="min-h-11 px-3.5 shadow-card"
      >
        <MenuIcon size={18} />
        Menu
      </Button>
    </header>
  );
}
