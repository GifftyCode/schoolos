import { useId, type ComponentProps, type ReactNode } from "react";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { cn } from "@/lib/cn";

interface SwitchProps extends ComponentProps<typeof SwitchPrimitive.Root> {
  label?: ReactNode;
  description?: ReactNode;
}

export function Switch({ label, description, className, id, ...props }: SwitchProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <div className={cn("flex items-start justify-between gap-4", className)}>
      {(label || description) && (
        <label htmlFor={fieldId} className="cursor-pointer select-none text-sm">
          {label && <span className="font-medium text-fg">{label}</span>}
          {description && <span className="block text-xs text-fg-subtle">{description}</span>}
        </label>
      )}
      <SwitchPrimitive.Root
        id={fieldId}
        className={cn(
          "relative h-6 w-11 shrink-0 rounded-full border border-transparent bg-line-strong",
          "transition-colors duration-200 ease-premium data-[state=checked]:bg-primary",
          "disabled:cursor-not-allowed disabled:opacity-50"
        )}
        {...props}
      >
        <SwitchPrimitive.Thumb
          className={cn(
            "block h-5 w-5 translate-x-0.5 rounded-full bg-surface shadow-soft",
            "transition-transform duration-200 ease-premium data-[state=checked]:translate-x-[1.375rem]",
            "data-[state=checked]:bg-primary-fg"
          )}
        />
      </SwitchPrimitive.Root>
    </div>
  );
}
