import { useId, type ComponentProps, type ReactNode } from "react";
import { FieldShell } from "./FieldShell";
import { controlClass, describedBy } from "./field-utils";
import { cn } from "@/lib/cn";

export interface TextFieldProps extends Omit<ComponentProps<"input">, "size"> {
  label?: ReactNode;
  hint?: ReactNode;
  error?: string;
}

export function TextField({ label, hint, error, className, id, required, ...props }: TextFieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error} required={required} className={className}>
      <input
        id={fieldId}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, hint, error)}
        className={cn(controlClass(!!error))}
        {...props}
      />
    </FieldShell>
  );
}
