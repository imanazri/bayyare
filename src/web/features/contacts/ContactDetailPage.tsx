import { Button } from "@web/components/ui/Button";
import { Card } from "@web/components/ui/Card";
import { errorMessage } from "@web/components/ui/form-errors";
import { PageHeader } from "@web/components/ui/PageHeader";
import { ErrorState, LoadingState } from "@web/components/ui/States";
import { ApiRequestError } from "@web/lib/api";
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { ContactForm } from "./ContactForm";
import { useContact, useDeleteContact } from "./useContacts";

export function ContactDetailPage() {
  const { id = "" } = useParams();
  const contact = useContact(id);
  const [saved, setSaved] = useState(false);

  return (
    <section className="flex flex-col gap-4">
      <PageHeader
        title={contact.data?.name ?? "Contact"}
        back={{ to: "/contacts", label: "Contacts" }}
      />
      {contact.isPending && <LoadingState label="Loading contact…" />}
      {contact.isError && (
        <ErrorState
          message={
            contact.error instanceof ApiRequestError && contact.error.status === 404
              ? "This contact doesn't exist or was deleted."
              : errorMessage(contact.error)
          }
          onRetry={() => void contact.refetch()}
        />
      )}
      {contact.data && (
        <>
          <Card>
            <ContactForm contact={contact.data} onSaved={() => setSaved(true)} />
            {saved && (
              <p className="mt-2 text-green-800 text-sm" aria-live="polite">
                Saved.
              </p>
            )}
          </Card>
          <DeleteContact id={contact.data.id} name={contact.data.name} />
        </>
      )}
    </section>
  );
}

function DeleteContact({ id, name }: { id: string; name: string }) {
  const navigate = useNavigate();
  const del = useDeleteContact(id);

  return (
    <Card>
      <Button
        variant="danger"
        className="w-full"
        disabled={del.isPending}
        onClick={() => {
          if (!window.confirm(`Delete ${name}? This can't be undone.`)) return;
          del.mutate(undefined, { onSuccess: () => navigate("/contacts", { replace: true }) });
        }}
      >
        {del.isPending ? "Deleting…" : "Delete contact"}
      </Button>
      {del.isError && (
        <p className="mt-2 text-red-700 text-sm" role="alert">
          {errorMessage(del.error)}
        </p>
      )}
    </Card>
  );
}
