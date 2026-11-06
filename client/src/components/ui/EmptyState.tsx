import type { ReactNode } from "react";
import { Inbox, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n";

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  /** Heading level, so the page outline never skips a level. */
  headingLevel?: 2 | 3;
}

export function EmptyState({ icon: Icon = Inbox, title, description, action, className, headingLevel = 2 }: EmptyStateProps) {
  const t = useT();
  const Heading = `h${headingLevel}` as const;
  return (
    <div className={cn("flex flex-col items-center px-6 py-12 text-center", className)}>
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent-strong">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </div>
      <Heading className="font-display text-base font-medium text-fg">{t(title)}</Heading>
      {description && <p className="mt-1 max-w-sm text-sm text-fg-muted">{typeof description === "string" ? t(description) : description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
