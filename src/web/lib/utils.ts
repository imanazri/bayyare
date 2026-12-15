// shadcn/ui class merging (clsx + tailwind-merge semantics, via the `cn` package), taught our
// custom tokens from styles.css. Without this, merging silently drops them: `text-label` was read
// as a colour (so `text-ink text-label` lost the ink), and `border-hairline` as a border colour.
// Add a token here whenever styles.css gains a new size, radius, spacing, shadow or width name.
import { createCn } from "cn/config";

export const cn = createCn({
  extend: {
    theme: {
      text: ["label", "display-sm", "display-md", "display-lg"],
      radius: ["control", "control-sm", "card", "pill"],
      spacing: ["page", "section", "card", "stack", "tap", "control"],
      shadow: ["button-brand", "button-ink", "nav", "segment-track", "segment", "card"],
      container: ["app", "app-desktop"],
      ease: ["snappy"],
      tracking: ["mono", "numeric", "display"],
    },
    classGroups: {
      "border-w": [{ border: ["hairline"] }],
    },
  },
});
