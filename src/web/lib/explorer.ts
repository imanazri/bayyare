import { CLIENT_NETWORK } from "@web/components/ui/network";
import { useSyncExternalStore } from "react";
import { explorerUrl as buildExplorerUrl, type Explorer } from "./explorer-url";

export { EXPLORER_LOGO, EXPLORER_NAME, EXPLORERS, type Explorer } from "./explorer-url";

// Which block explorer "View on Explorer" links open: a per-device display preference (Profile &
// settings → Settings → Advanced), Solana's official explorer until the user picks another. Links
// are built from the signature or address on the client, so the choice applies everywhere.

/** Explorer URL on the client's cluster unless a payment's own network is given. */
export function explorerUrl(
  explorer: Explorer,
  kind: "tx" | "address",
  id: string,
  network: string = CLIENT_NETWORK,
): string {
  return buildExplorerUrl(explorer, kind, id, network);
}

const KEY = "bayyare.explorer";
const DEFAULT: Explorer = "solana";
const listeners = new Set<() => void>();

function read(): Explorer {
  try {
    const v = localStorage.getItem(KEY);
    return v === "solscan" || v === "solana" ? v : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

export function setExplorer(explorer: Explorer) {
  try {
    localStorage.setItem(KEY, explorer);
  } catch {
    // Private mode or storage full: the choice just won't persist.
  }
  for (const l of listeners) l();
}

export function useExplorer(): Explorer {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => DEFAULT,
  );
}
