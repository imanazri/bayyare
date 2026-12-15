// The store's picture: one of these DiceBear "Loops" patterns (the account avatar's style), or
// null for the account's own pattern, seeded with its Privy id (decisions.md, 2026-12-15 "The
// store icon is a Loops pattern"). Each value is the seed the web renders locally. An allowlist,
// so the API only stores values the UI can draw. Seeds are fixed: changing one changes the
// picture of every store that chose it.

export type StoreIcon = { value: string; label: string };

/** One per Loops background colour, named for it, in hue order. */
export const STORE_ICONS: readonly StoreIcon[] = [
  { value: "loops-22", label: "Rose" },
  { value: "loops-7", label: "Pink" },
  { value: "loops-9", label: "Fuchsia" },
  { value: "loops-8", label: "Violet" },
  { value: "loops-6", label: "Indigo" },
  { value: "loops-20", label: "Blue" },
  { value: "loops-3", label: "Sky" },
  { value: "loops-30", label: "Teal" },
  { value: "loops-14", label: "Emerald" },
  { value: "loops-2", label: "Amber" },
  { value: "loops-1", label: "Orange" },
  { value: "loops-4", label: "Slate" },
];

const KNOWN = new Map(STORE_ICONS.map((i) => [i.value, i]));

export const isStoreIcon = (value: string): boolean => KNOWN.has(value);

/** The icon's name for screen readers, or null for a value not in the list. */
export const storeIconLabel = (value: string | null | undefined): string | null =>
  (value && KNOWN.get(value)?.label) ?? null;

/**
 * A stored value the UI can draw, or null. Stores set up before the patterns hold an emoji; they
 * read as "no choice" (the account's own pattern) until the merchant picks one.
 */
export const knownStoreIcon = (value: string | null | undefined): string | null =>
  value && KNOWN.has(value) ? value : null;
