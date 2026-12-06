import type { ContactRole } from "@shared/domain";

export const ROLE_LABEL: Record<ContactRole, string> = {
  customer: "Customer",
  supplier: "Supplier",
  both: "Customer & supplier",
};
