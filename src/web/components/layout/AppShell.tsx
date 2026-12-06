import { AuthGate } from "@web/features/auth/AuthGate";
import { Outlet } from "react-router";
import { BottomNav } from "./BottomNav";

export function AppShell() {
  return (
    <AuthGate>
      <div className="mx-auto flex min-h-full max-w-md flex-col">
        <main className="flex-1 px-4 pt-6 pb-24">
          <Outlet />
        </main>
        <BottomNav />
      </div>
    </AuthGate>
  );
}
