import { useT } from "@/lib/i18n";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { cn } from "@/lib/cn";

interface TabsProps {
  tabs: { value: string; label: string }[];
  active: string;
  onChange: (value: string) => void;
  className?: string;
}

/** Arrow-key navigable tab list (roving focus). Callers render the active panel. */
export function Tabs({ tabs, active, onChange, className }: TabsProps) {
  const tr = useT();
  return (
    <TabsPrimitive.Root value={active} onValueChange={onChange} className={className}>
      <TabsPrimitive.List className="-mb-px flex gap-6 overflow-x-auto border-b border-line" aria-label={tr("Sections")}>
        {tabs.map((t) => (
          <TabsPrimitive.Trigger
            key={t.value}
            value={t.value}
            // Callers render the panel themselves, so don't point at a Radix panel that doesn't exist.
            aria-controls={undefined}
            className={cn(
              "relative whitespace-nowrap border-b-2 border-transparent px-1 pb-3 pt-1 text-sm font-medium",
              "text-fg-subtle transition-colors duration-200 hover:text-fg",
              "data-[state=active]:border-accent data-[state=active]:text-fg"
            )}
          >
            {tr(t.label)}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
    </TabsPrimitive.Root>
  );
}
