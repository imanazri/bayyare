import { FileDownloadIcon } from "@web/components/ui/icons";
import { PageHeader } from "@web/components/ui/PageHeader";
import { ExportRecords } from "./ExportRecords";

/** Export (`/export`): CSV records for the merchant's accountant, a page on the rail. */
export function ExportPage() {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Export" icon={FileDownloadIcon} />
      <ExportRecords />
    </div>
  );
}
