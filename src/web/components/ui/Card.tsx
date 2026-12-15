import type { ReactNode } from "react";
import {
  CardAction,
  CardContent,
  CardDescription,
  CardFooter as CardFooterPrimitive,
  CardHeader as CardHeaderPrimitive,
  Card as CardPrimitive,
  CardTitle,
} from "./shadcn/card";

/**
 * Card surface (shadcn `card`, restyled). It has no padding of its own: content goes in sections
 * that each own their padding, so spacing never depends on what sits next to it.
 *
 *   <Card>
 *     <CardHeader title="Items" action={<Badge>3</Badge>} />
 *     <CardBody>…</CardBody>
 *     <CardFooter><Button>Save</Button></CardFooter>
 *   </Card>
 *
 * Header: px-card + pt-card (the body's top padding is the gap below it; pb-card when it's last).
 * Body: p-card, a vertical stack with gap-stack. Footer: px-card py-3 with a hairline divider.
 */
export function Card({
  children,
  className,
  as: As = "div",
  ...rest
}: {
  children: ReactNode;
  className?: string;
  as?: "div" | "section" | "article";
  "aria-labelledby"?: string;
}) {
  return (
    <CardPrimitive asChild className={className} {...rest}>
      <As>{children}</As>
    </CardPrimitive>
  );
}

export function CardHeader({
  title,
  description,
  action,
  titleId,
  titleAs: Title = "h2",
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** Trailing element on the title row (badge, link, small button). */
  action?: ReactNode;
  titleId?: string;
  titleAs?: "h2" | "h3" | "p";
  className?: string;
}) {
  return (
    <CardHeaderPrimitive className={className}>
      <CardTitle asChild>
        <Title id={titleId}>{title}</Title>
      </CardTitle>
      {action && <CardAction>{action}</CardAction>}
      {description && <CardDescription>{description}</CardDescription>}
    </CardHeaderPrimitive>
  );
}

export function CardBody({ children, className }: { children: ReactNode; className?: string }) {
  return <CardContent className={className}>{children}</CardContent>;
}

/** Action row. Pass `className="justify-end"` etc. to change alignment; buttons wrap on narrow screens. */
export function CardFooter({ children, className }: { children: ReactNode; className?: string }) {
  return <CardFooterPrimitive className={className}>{children}</CardFooterPrimitive>;
}
