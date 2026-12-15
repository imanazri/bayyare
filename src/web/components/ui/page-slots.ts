/** One slot in a numbered pager: a page number or a gap ("…"). */
export type PageSlot = { kind: "page"; page: number } | { kind: "gap"; key: "start" | "end" };

/**
 * Page numbers to show for `page` of `count`: always the first and last page, the current page
 * with one neighbour each side, and a gap wherever pages are skipped. At most 7 slots, so the
 * pager keeps one width while you page through. A gap never stands in for a single page.
 */
export function pageSlots(page: number, count: number): PageSlot[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => ({ kind: "page", page: i + 1 }));
  const current = Math.min(Math.max(page, 1), count);
  // Keep the middle window 3 wide, sliding it in from the ends so the slot count stays 7.
  const lo = Math.min(Math.max(current - 1, 3), count - 4);
  const hi = lo + 2;
  const slots: PageSlot[] = [{ kind: "page", page: 1 }];
  if (lo === 3) slots.push({ kind: "page", page: 2 });
  else slots.push({ kind: "gap", key: "start" });
  for (let p = lo; p <= hi; p++) slots.push({ kind: "page", page: p });
  if (hi === count - 2) slots.push({ kind: "page", page: count - 1 });
  else slots.push({ kind: "gap", key: "end" });
  slots.push({ kind: "page", page: count });
  return slots;
}
