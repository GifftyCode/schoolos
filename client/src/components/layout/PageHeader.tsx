import type { ReactNode } from "react";
import { useT } from "@/lib/i18n";

interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  eyebrow?: string;
  actions?: ReactNode;
}

/** Consistent page title block. Exactly one <h1> per page. */
export function PageHeader({ title, description, eyebrow, actions }: PageHeaderProps) {
  const t = useT();
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && (
          <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-accent-strong">{eyebrow}</p>
        )}
        <h1 className="font-display text-3xl font-medium tracking-tight text-fg">{t(title)}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-fg-muted">{typeof description === "string" ? t(description) : description}</p>}
      </div>
      {actions && <div className="flex items-center gap-3">{actions}</div>}
    </div>
  );
}
