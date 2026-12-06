import { Route, Routes } from "react-router";
import { AppShell } from "./components/layout/AppShell";
import { CheckoutPage } from "./features/checkout/CheckoutPage";
import { ContactDetailPage } from "./features/contacts/ContactDetailPage";
import { ContactNewPage } from "./features/contacts/ContactNewPage";
import { ContactsPage } from "./features/contacts/ContactsPage";
import { HomePage } from "./features/home/HomePage";
import { InvoiceDetailPage } from "./features/invoices/InvoiceDetailPage";
import { InvoiceEditPage, InvoiceNewPage } from "./features/invoices/InvoiceEditorPage";
import { InvoicesPage } from "./features/invoices/InvoicesPage";
import { PayPage } from "./features/pay/PayPage";
import { ProfilePage } from "./features/profile/ProfilePage";

// Five tabs live inside AppShell (bottom nav; NavLink highlights the parent tab on nested routes).
// Invoices (receivables) and bills (payables) share the same pages, parameterised by direction.
// Public checkout is standalone — no nav, no login.
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="invoices" element={<InvoicesPage />} />
        <Route path="invoices/new" element={<InvoiceNewPage direction="RECEIVABLE" />} />
        <Route path="invoices/:id" element={<InvoiceDetailPage direction="RECEIVABLE" />} />
        <Route path="invoices/:id/edit" element={<InvoiceEditPage direction="RECEIVABLE" />} />
        <Route path="pay" element={<PayPage />} />
        <Route path="pay/bills/new" element={<InvoiceNewPage direction="PAYABLE" />} />
        <Route path="pay/bills/:id" element={<InvoiceDetailPage direction="PAYABLE" />} />
        <Route path="pay/bills/:id/edit" element={<InvoiceEditPage direction="PAYABLE" />} />
        <Route path="contacts" element={<ContactsPage />} />
        <Route path="contacts/new" element={<ContactNewPage />} />
        <Route path="contacts/:id" element={<ContactDetailPage />} />
        <Route path="profile" element={<ProfilePage />} />
      </Route>
      <Route path="checkout/:token" element={<CheckoutPage />} />
    </Routes>
  );
}
