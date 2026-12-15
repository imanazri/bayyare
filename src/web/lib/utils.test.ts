import { describe, expect, it } from "vitest";
import { cn } from "./utils";

// Our custom tokens must merge like Tailwind's own: later wins within a group, and other groups
// are left alone. The default tables would drop or misread them.
describe("cn with our tokens", () => {
  it.each([
    ["border-hairline border-neutral-200", "border-hairline border-neutral-200"],
    ["text-ink text-label", "text-ink text-label"],
    ["text-sm text-label", "text-label"],
    ["rounded-lg rounded-control", "rounded-control"],
    ["p-4 p-card", "p-card"],
    ["min-h-8 min-h-control", "min-h-control"],
    ["shadow-xs shadow-button-brand", "shadow-button-brand"],
    ["bg-primary bg-brand-500", "bg-brand-500"],
    ["px-2 px-page", "px-page"],
    ["max-w-md max-w-app", "max-w-app"],
    ["font-semibold font-display", "font-semibold font-display"],
  ])("cn(%s) → %s", (input, expected) => {
    expect(cn(input)).toBe(expected);
  });
});
