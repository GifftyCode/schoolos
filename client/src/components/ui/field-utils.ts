import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export const hintId = (id: string) => `${id}-hint`;
export const errorId = (id: string) => `${id}-error`;

export function describedBy(id: string, hint?: ReactNode, error?: string): string | undefined {
  if (error) return errorId(id);
  if (hint) return hintId(id);
  return undefined;
}

/** Shared control chrome so inputs, selects and textareas look identical. */
export const controlClass = (invalid: boolean) =>
  cn(
    "w-full rounded-control border bg-surface px-3.5 py-2.5 text-sm text-fg shadow-soft",
    "placeholder:text-fg-subtle",
    "transition-[border-color,box-shadow] duration-200 ease-premium",
    "hover:border-line-strong focus:outline-hidden focus:border-accent focus:shadow-focus",
    "disabled:cursor-not-allowed disabled:bg-sunken disabled:opacity-70",
    invalid ? "border-danger" : "border-line"
  );
