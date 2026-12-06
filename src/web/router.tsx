import { Route, Routes } from "react-router";
import { AppShell } from "./components/layout/AppShell";
import { CheckoutPage } from "./features/checkout/CheckoutPage";
import { ContactsPage } from "./features/contacts/ContactsPage";
import { HomePage } from "./features/home/HomePage";
import { InvoicesPage } from "./features/invoices/InvoicesPage";
import { PayPage } from "./features/pay/PayPage";
import { ProfilePage } from "./features/profile/ProfilePage";

// Five tabs live inside AppShell (bottom nav). Public checkout is standalone — no nav, no business profile needed.
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="invoices" element={<InvoicesPage />} />
        <Route path="pay" element={<PayPage />} />
        <Route path="contacts" element={<ContactsPage />} />
        <Route path="profile" element={<ProfilePage />} />
      </Route>
      <Route path="checkout/:token" element={<CheckoutPage />} />
    </Routes>
  );
}
