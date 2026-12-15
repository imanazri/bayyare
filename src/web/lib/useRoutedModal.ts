import { usePrivy } from "@privy-io/react-auth";
import { useConfirm } from "@web/components/ui/ConfirmDialog";
import { devDataMode } from "@web/dev/mode";
import { useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { backgroundOf, modalFallbackPath } from "./modal-paths";

const EXIT_MS = 160; // --duration-snappy: let the sheet animate out before the route changes

/**
 * Open state, auth and close-to-background for a routed modal (see modal-paths.ts): the invoice/bill
 * editor and the new-contact sheet. Closing with unsaved input (`dirty`) asks before discarding;
 * render `confirmDialog` next to the sheet.
 */
export function useRoutedModal() {
  const { ready, authenticated } = usePrivy();
  const navigate = useNavigate();
  const location = useLocation();
  const background = backgroundOf(location.state);
  const [open, setOpen] = useState(true);
  /** Set by the form: closing asks before discarding unsaved input. */
  const dirty = useRef(false);
  const { confirm, dialog } = useConfirm();

  // Same rule as AuthGate (which guards the page behind): signed in, or a dev fixture mode.
  const devBypass = import.meta.env.DEV && devDataMode() !== null;
  const signedIn = devBypass || (ready && authenticated);

  function close() {
    setOpen(false);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(
      () => {
        // In-app: the background is the previous history entry. Direct visit: show the fallback.
        if (background) navigate(-1);
        else navigate(modalFallbackPath(location.pathname) ?? "/", { replace: true });
      },
      reduce ? 0 : EXIT_MS,
    );
  }

  async function requestClose() {
    if (dirty.current) {
      const discard = await confirm({
        title: "Discard your changes?",
        confirmLabel: "Discard",
        cancelLabel: "Keep editing",
        tone: "danger",
      });
      if (!discard) return;
    }
    close();
  }

  return { signedIn, background, open, close, requestClose, dirty, confirmDialog: dialog };
}
