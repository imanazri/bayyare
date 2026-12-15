import { cn } from "@web/lib/utils";
import type { ReactNode } from "react";
import { AlertIcon, CheckCircleIcon, InfoIcon } from "./icons";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "./shadcn/alert";

export type CalloutTone = "info" | "success" | "warning" | "danger";

const surfaces: Record<CalloutTone, string> = {
  info: "bg-info-50",
  success: "bg-success-50",
  warning: "bg-warning-50",
  danger: "bg-danger-50",
};

// Colour comes from the alert's tone (it tints any direct <svg> child).
const icons: Record<CalloutTone, ReactNode> = {
  info: <InfoIcon />,
  success: <CheckCircleIcon />,
  warning: <AlertIcon />,
  danger: <AlertIcon />,
};

/**
 * Tinted surface shared by every notice: the tone's flat 50 fill. No border, ring or shadow.
 * Use it for hand-built notices that need a custom layout; prefer <Callout> otherwise.
 */
export function calloutSurface(tone: CalloutTone, extra = ""): string {
  return cn(surfaces[tone], extra);
}

/**
 * Tinted notice (shadcn `alert`, restyled): warnings, review flags, success confirmations,
 * errors. `compact` drops the icon and title padding for one-line inline notes. Pass
 * `role="alert"` for errors that just appeared.
 */
export function Callout({
  tone = "info",
  title,
  children,
  action,
  compact = false,
  role,
  className,
}: {
  tone?: CalloutTone;
  title?: ReactNode;
  children?: ReactNode;
  /** Button(s) under the body. */
  action?: ReactNode;
  compact?: boolean;
  role?: "alert" | "status" | "note";
  className?: string;
}) {
  return (
    <Alert role={role} variant={tone} size={compact ? "compact" : "default"} className={className}>
      {!compact && icons[tone]}
      {title && <AlertTitle>{title}</AlertTitle>}
      {children && <AlertDescription>{children}</AlertDescription>}
      {action && <AlertAction>{action}</AlertAction>}
    </Alert>
  );
}
