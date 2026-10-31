import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

/** Placeholder shimmer. Decorative: pair with a labelled loading region. */
export function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return <div aria-hidden="true" className={cn("skeleton h-4 w-full", className)} {...props} />;
}
