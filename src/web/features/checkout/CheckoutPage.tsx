import { PagePlaceholder } from "@web/components/layout/PagePlaceholder";
import { useParams } from "react-router";

export function CheckoutPage() {
  const { token } = useParams();
  return (
    <div className="mx-auto max-w-md px-4 pt-6">
      <PagePlaceholder title="Pay invoice">
        Public checkout for invoice token <code>{token}</code>: details, fresh quote, approval,
        pending/finalised state, receipt (PLAN §6B, §7).
      </PagePlaceholder>
    </div>
  );
}
