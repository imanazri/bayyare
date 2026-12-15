import { usePrivy } from "@privy-io/react-auth";
import { Button } from "@web/components/ui/Button";
import {
  CloseIcon,
  ExitIcon,
  FileDownloadIcon,
  NavHomeFillIcon,
  NavHomeIcon,
  NavInvoicesFillIcon,
  NavInvoicesIcon,
  NavProductsFillIcon,
  NavProductsIcon,
  NavProfileIcon,
  NavShopFillIcon,
  NavShopIcon,
} from "@web/components/ui/icons";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@web/components/ui/shadcn/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  useSidebar,
} from "@web/components/ui/shadcn/sidebar";
import { UserAvatar } from "@web/components/ui/UserAvatar";
import { useMe } from "@web/features/home/useMe";
import { useAvatarSeed } from "@web/features/profile/useAvatarSeed";
import { useProfile } from "@web/features/profile/useProfile";
import { cn } from "@web/lib/utils";
import { type ComponentType, useRef } from "react";
import { Link, useLocation } from "react-router";
import { Logo } from "./Logo";

type IconComponent = ComponentType<{ size?: number }>;
type NavItem = {
  to: string;
  label: string;
  Icon: IconComponent;
  ActiveIcon: IconComponent;
  /** Paths that light this item (a product's sheet keeps Products lit). */
  match: (path: string) => boolean;
};

const NAV: readonly NavItem[] = [
  {
    to: "/",
    label: "Overview",
    Icon: NavHomeIcon,
    ActiveIcon: NavHomeFillIcon,
    match: (p) => p === "/",
  },
  {
    to: "/sell",
    label: "Shop",
    Icon: NavShopIcon,
    ActiveIcon: NavShopFillIcon,
    match: (p) => p === "/sell",
  },
  {
    to: "/sales",
    label: "Sales",
    Icon: NavInvoicesIcon,
    ActiveIcon: NavInvoicesFillIcon,
    match: (p) => p === "/sales" || p.startsWith("/sales/"),
  },
  {
    to: "/products",
    label: "Products",
    Icon: NavProductsIcon,
    ActiveIcon: NavProductsFillIcon,
    match: (p) => p === "/products" || p.startsWith("/products/"),
  },
  {
    to: "/export",
    label: "Export",
    Icon: FileDownloadIcon,
    ActiveIcon: FileDownloadIcon,
    match: (p) => p === "/export",
  },
];

/**
 * Rail item. Tablets and up: a 64 px tile, icon over label, lime when active (thumb-sized, and no
 * hover-only tooltips). In the phone menu: a 56 px row, icon beside a large label.
 */
function itemClass(drawer: boolean, active: boolean): string {
  return cn(
    "flex w-full items-center rounded-card font-medium transition-colors duration-(--duration-snappy) motion-reduce:transition-none",
    "outline-none focus-visible:outline-2 focus-visible:outline-ink focus-visible:-outline-offset-2",
    drawer
      ? "min-h-14 gap-3 px-2 text-lg"
      : "min-h-16 flex-col justify-center gap-1 px-1 text-xs leading-none",
    active
      ? "bg-brand-400 text-ink"
      : "text-neutral-600 hover:bg-neutral-100 hover:text-ink active:bg-neutral-200",
  );
}

/**
 * The ERP's main navigation. A fixed icon rail on tablets and desktops (always open: a till is
 * faster with every destination one tap away), a full-screen menu on phones, opened by the
 * header's Menu button at the top right.
 */
export function AppSidebar() {
  const { pathname } = useLocation();
  const { isMobile, setOpenMobile } = useSidebar();
  // In the phone drawer, picking a destination closes it.
  const done = () => {
    if (isMobile) setOpenMobile(false);
  };

  return (
    <Sidebar side={isMobile ? "right" : "left"}>
      {/* The phone menu repeats the page header (wordmark left, Close where Menu was), so the
          button that opened it is the one that closes it. The rail starts straight with the menu. */}
      {isMobile && (
        <SidebarHeader className="flex-row items-center justify-between gap-3 px-page pt-4 pb-2">
          <Link
            to="/"
            onClick={done}
            aria-label="Bayyare home"
            className="-ml-1 flex min-h-11 items-center rounded-control px-1 outline-none focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2"
          >
            <Logo alt="" />
          </Link>
          <Button variant="secondary" onClick={done} className="min-h-11 px-3.5 shadow-card">
            <CloseIcon size={18} />
            Close
          </Button>
        </SidebarHeader>
      )}

      <SidebarContent className="px-2 pt-4">
        <nav aria-label="Main">
          <SidebarMenu className={isMobile ? "gap-2" : "gap-1.5"}>
            {NAV.map((item) => {
              const active = item.match(pathname);
              const Icon = active ? item.ActiveIcon : item.Icon;
              return (
                <SidebarMenuItem key={item.to}>
                  <Link
                    to={item.to}
                    onClick={done}
                    aria-current={active ? "page" : undefined}
                    className={itemClass(isMobile, active)}
                  >
                    <Icon size={24} />
                    <span className="max-w-full truncate">{item.label}</span>
                  </Link>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </nav>
      </SidebarContent>

      <SidebarFooter className={isMobile ? "px-2 pt-2 pb-6" : "items-center px-2 pt-2 pb-4"}>
        <AccountMenu drawer={isMobile} onNavigate={done} />
      </SidebarFooter>
    </Sidebar>
  );
}

/** Profile & settings and Sign out. An avatar over "Profile" on the rail, a full row in the drawer. */
function AccountMenu({ drawer, onNavigate }: { drawer: boolean; onNavigate: () => void }) {
  const { logout } = usePrivy();
  const profile = useProfile();
  const avatarSeed = useAvatarSeed();
  const me = useMe();
  const name = profile.data?.businessName ?? null;
  const email = me.data?.email ?? "Signed in";
  // Opening Profile hands focus to its sheet, so the menu mustn't pull it back to the trigger.
  const toSheet = useRef(false);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          itemClass(drawer, false),
          "data-[state=open]:bg-neutral-100 data-[state=open]:text-ink",
          drawer && "text-left",
        )}
      >
        <UserAvatar seed={avatarSeed} className={drawer ? "size-10 shrink-0" : "size-7"} />
        {!drawer && <span className="max-w-full truncate">Profile</span>}
        {drawer && (
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            <span className="truncate text-ink">
              {profile.isPending ? "Account" : (name ?? "Account")}
            </span>
            <span className="truncate font-normal text-neutral-500 text-xs">{email}</span>
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={drawer ? "top" : "right"}
        align="end"
        sideOffset={8}
        aria-label="Account"
        className="w-64"
        onCloseAutoFocus={(e) => {
          if (toSheet.current) e.preventDefault();
          toSheet.current = false;
        }}
      >
        <DropdownMenuLabel className="flex items-center gap-2.5 px-2.5 pt-2 pb-2.5 font-normal text-ink text-sm">
          <UserAvatar seed={avatarSeed} className="size-9" />
          <div className="min-w-0">
            <p className="truncate font-semibold text-sm">{name ?? "No name yet"}</p>
            <p className="truncate text-neutral-500 text-xs">{email}</p>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="mt-0" />
        <DropdownMenuItem
          asChild
          className="min-h-11"
          onSelect={() => {
            toSheet.current = true;
            onNavigate();
          }}
        >
          <Link to="/profile">
            <NavProfileIcon size={18} />
            Profile & settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem className="min-h-11" onSelect={() => void logout()}>
          <ExitIcon size={18} />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
