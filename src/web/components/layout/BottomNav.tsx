import { NavLink } from "react-router";

const tabs = [
  { to: "/", label: "Home" },
  { to: "/invoices", label: "Invoices" },
  { to: "/pay", label: "Pay" },
  { to: "/contacts", label: "Contacts" },
  { to: "/profile", label: "Profile" },
] as const;

export function BottomNav() {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 border-neutral-200 border-t bg-white pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto grid max-w-md grid-cols-[repeat(5,minmax(0,1fr))]">
        {tabs.map((tab) => (
          <li key={tab.to}>
            <NavLink
              to={tab.to}
              end={tab.to === "/"}
              className={({ isActive }) =>
                `flex min-h-14 items-center justify-center px-0.5 text-xs font-medium ${
                  isActive ? "text-neutral-900" : "text-neutral-500"
                }`
              }
            >
              <span className="truncate">{tab.label}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
