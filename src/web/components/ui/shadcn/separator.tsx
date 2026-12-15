import { cn } from "@web/lib/utils";
import { Separator as SeparatorPrimitive } from "radix-ui";
import type * as React from "react";

/** Hairline divider (0.5 px neutral-200), the same edge as card sections and table rows. Drawn as
 * a border, not a 0.5 px fill, so it never rounds away to nothing on 1x screens. */
function Separator({
  className,
  orientation = "horizontal",
  decorative = true,
  ...props
}: React.ComponentProps<typeof SeparatorPrimitive.Root>) {
  return (
    <SeparatorPrimitive.Root
      data-slot="separator"
      decorative={decorative}
      orientation={orientation}
      className={cn(
        "shrink-0 border-neutral-200 data-horizontal:w-full data-horizontal:border-t-[0.5px] data-vertical:self-stretch data-vertical:border-l-[0.5px]",
        className,
      )}
      {...props}
    />
  );
}

export { Separator };
