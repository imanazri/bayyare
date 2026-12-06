import type { ContactRole } from "@shared/domain";
import { Card } from "@web/components/ui/Card";
import { PageHeader } from "@web/components/ui/PageHeader";
import { useNavigate, useSearchParams } from "react-router";
import { ContactForm } from "./ContactForm";

/** `?role=supplier` preselects the role; `?returnTo=/path` goes back there with `?contactId=`. */
export function ContactNewPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const roleParam = params.get("role");
  const defaultRole: ContactRole = roleParam === "supplier" ? "supplier" : "customer";
  const returnTo = safeReturnTo(params.get("returnTo"));

  return (
    <section className="flex flex-col gap-4">
      <PageHeader title="New contact" back={{ to: returnTo ?? "/contacts", label: "Back" }} />
      <Card>
        <ContactForm
          defaultRole={defaultRole}
          onSaved={(c) => {
            if (returnTo) {
              const sep = returnTo.includes("?") ? "&" : "?";
              navigate(`${returnTo}${sep}contactId=${encodeURIComponent(c.id)}`, { replace: true });
            } else {
              navigate(`/contacts/${c.id}`, { replace: true });
            }
          }}
        />
      </Card>
    </section>
  );
}

/** Only allow in-app relative paths (no open redirects). */
function safeReturnTo(value: string | null): string | null {
  if (!value?.startsWith("/") || value.startsWith("//")) return null;
  return value;
}
