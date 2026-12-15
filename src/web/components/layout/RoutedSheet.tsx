import { Sheet } from "@web/components/ui/Sheet";
import { useRoutedModal } from "@web/lib/useRoutedModal";
import type { ReactNode } from "react";

/**
 * A detail view opened from a table row (or the account menu) as a routed modal over the page
 * behind it: a bottom sheet on phones, a centred dialog from `sm`. Closing returns to that page.
 */
export function RoutedSheet({
  title,
  children,
  tinted = false,
  titleAddon,
  leading,
  description,
  subheader,
  footer,
}: {
  title: string;
  children: ReactNode;
  /** Grey body, for content made of cards (or a document on its "desk"). */
  tinted?: boolean;
  titleAddon?: ReactNode;
  leading?: ReactNode;
  description?: ReactNode;
  /** Fixed under the title (e.g. tabs). */
  subheader?: ReactNode;
  /** The modal's actions (create, edit, delete…), pinned at the bottom. */
  footer?: ReactNode;
}) {
  const modal = useRoutedModal();
  if (!modal.signedIn) return null;
  return (
    <>
      <Sheet
        open={modal.open}
        onClose={modal.requestClose}
        title={title}
        titleAddon={titleAddon}
        leading={leading}
        description={description}
        subheader={subheader}
        footer={footer}
        size="lg"
        bodyClassName={tinted ? "bg-neutral-50 border-neutral-100 border-t" : ""}
      >
        {children}
      </Sheet>
      {modal.confirmDialog}
    </>
  );
}
