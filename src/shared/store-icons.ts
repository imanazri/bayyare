// The store's picture: an emoji from this list until photo upload exists (decisions.md,
// 2026-12-15 "Onboarding: store icon, first product, wallet last"). An allowlist, so the API only
// stores values the UI can draw.

export type StoreIcon = { emoji: string; label: string };

export const STORE_ICONS: readonly StoreIcon[] = [
  { emoji: "☕", label: "Coffee" },
  { emoji: "🧋", label: "Bubble tea" },
  { emoji: "🍜", label: "Noodles" },
  { emoji: "🍛", label: "Rice and curry" },
  { emoji: "🍔", label: "Burger" },
  { emoji: "🥐", label: "Bakery" },
  { emoji: "🍰", label: "Cake" },
  { emoji: "🍦", label: "Ice cream" },
  { emoji: "🥗", label: "Salad" },
  { emoji: "🍎", label: "Fruit" },
  { emoji: "🛍️", label: "Shopping bag" },
  { emoji: "👕", label: "Clothes" },
  { emoji: "💐", label: "Flowers" },
  { emoji: "📚", label: "Books" },
  { emoji: "✂️", label: "Salon" },
  { emoji: "🔧", label: "Repairs" },
];

const KNOWN = new Map(STORE_ICONS.map((i) => [i.emoji, i]));

export const isStoreIcon = (value: string): boolean => KNOWN.has(value);

/** The icon's name for screen readers, or null for a value not in the list. */
export const storeIconLabel = (value: string | null | undefined): string | null =>
  (value && KNOWN.get(value)?.label) ?? null;
