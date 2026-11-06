import { Children, cloneElement, isValidElement } from "react";
import { useT } from "@/lib/i18n";
import { useId, type ComponentProps, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { FieldShell } from "./FieldShell";
import { controlClass, describedBy } from "./field-utils";
import { cn } from "@/lib/cn";

export interface SelectFieldProps extends ComponentProps<"select"> {
  label?: ReactNode;
  hint?: ReactNode;
  error?: string;
}

/** Native <select>: best-in-class mobile pickers and zero accessibility risk. */
export function SelectField({ label, hint, error, className, id, required, children, ...props }: SelectFieldProps) {
  const autoId = useId();
  const t = useT();
  const fieldId = id ?? autoId;
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error} required={required} className={className}>
      <div className="relative">
        <select
          id={fieldId}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(fieldId, hint, error)}
          className={cn(controlClass(!!error), "appearance-none pr-10")}
          {...props}
        >
          {Children.map(children, (c) => isValidElement<{ children?: unknown }>(c) && c.type === "option" && typeof c.props.children === "string" ? cloneElement(c, undefined, t(c.props.children)) : c)}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle"
          aria-hidden="true"
        />
      </div>
    </FieldShell>
  );
}
