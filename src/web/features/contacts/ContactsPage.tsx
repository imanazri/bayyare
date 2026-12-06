import { ButtonLink } from "@web/components/ui/Button";
import { errorMessage } from "@web/components/ui/form-errors";
import { PageHeader } from "@web/components/ui/PageHeader";
import { SegmentedControl } from "@web/components/ui/SegmentedControl";
import { EmptyState, ErrorState, LoadingState } from "@web/components/ui/States";
import { Link, useSearchParams } from "react-router";
import { ROLE_LABEL } from "./contact-labels";
import { type ContactRoleFilter, useContacts } from "./useContacts";

const FILTERS = [
  { value: "all", label: "All" },
  { value: "customer", label: "Customers" },
  { value: "supplier", label: "Suppliers" },
] as const satisfies ReadonlyArray<{ value: ContactRoleFilter; label: string }>;

function parseRole(value: string | null): ContactRoleFilter {
  return value === "customer" || value === "supplier" ? value : "all";
}

export function ContactsPage() {
  const [params, setParams] = useSearchParams();
  const role = parseRole(params.get("role"));
  const contacts = useContacts(role);

  return (
    <section className="flex flex-col gap-4">
      <PageHeader
        title="Contacts"
        action={
          <ButtonLink to={role === "all" ? "/contacts/new" : `/contacts/new?role=${role}`}>
            + New
          </ButtonLink>
        }
      />
      <SegmentedControl
        label="Filter contacts"
        options={FILTERS}
        value={role}
        onChange={(next) => setParams(next === "all" ? {} : { role: next }, { replace: true })}
      />

      {contacts.isPending && <LoadingState label="Loading contacts…" />}
      {contacts.isError && (
        <ErrorState
          message={errorMessage(contacts.error)}
          onRetry={() => void contacts.refetch()}
        />
      )}
      {contacts.data && contacts.data.contacts.length === 0 && (
        <EmptyState
          title={role === "all" ? "No contacts yet" : `No ${role}s yet`}
          action={<ButtonLink to="/contacts/new">Add a contact</ButtonLink>}
        >
          Add the customers you invoice and the suppliers you pay.
        </EmptyState>
      )}
      {contacts.data && contacts.data.contacts.length > 0 && (
        <ul className="divide-y divide-neutral-200 overflow-hidden rounded-2xl border border-neutral-200 bg-white">
          {contacts.data.contacts.map((c) => (
            <li key={c.id}>
              <Link
                to={`/contacts/${c.id}`}
                className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 focus-visible:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-neutral-900 focus-visible:-outline-offset-2"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium" title={c.name}>
                    {c.name}
                  </span>
                  <span className="block text-neutral-500 text-xs">{ROLE_LABEL[c.roles]}</span>
                </span>
                <span className="shrink-0 text-neutral-500 text-xs">
                  {c.preferredCurrency ? c.preferredCurrency.toUpperCase() : ""}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
