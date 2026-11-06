import { useT } from "@/lib/i18n";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { hintId, errorId } from "./field-utils";

interface FieldShellProps {
  id: string;
  label?: ReactNode;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  className?: string;
  children: ReactNode;
}

/** Shared label / hint / error layout for every form control. */
export function FieldShell({ id, label, hint, error, required, className, children }: FieldShellProps) {
  const t = useT();
  const tx = (n: ReactNode) => (typeof n === "string" ? t(n) : n);
  return (
    <div className={cn("block", className)}>
      {label && (
        <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-fg">
          {tx(label)}
          {required && (
            <span className="ml-0.5 text-danger" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      {children}
      {hint && !error && (
        <p id={hintId(id)} className="mt-1.5 text-xs text-fg-subtle">
          {tx(hint)}
        </p>
      )}
      {error && (
        <p id={errorId(id)} className="mt-1.5 text-xs font-medium text-danger">
          {tx(error)}
        </p>
      )}
    </div>
  );
}
