import { useId, type ComponentProps, type ReactNode } from "react";
import { FieldShell } from "./FieldShell";
import { controlClass, describedBy } from "./field-utils";
import { cn } from "@/lib/cn";

export interface TextareaProps extends ComponentProps<"textarea"> {
  label?: ReactNode;
  hint?: ReactNode;
  error?: string;
}

export function Textarea({ label, hint, error, className, id, required, rows = 4, ...props }: TextareaProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error} required={required} className={className}>
      <textarea
        id={fieldId}
        rows={rows}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, hint, error)}
        className={cn(controlClass(!!error), "resize-y")}
        {...props}
      />
    </FieldShell>
  );
}
