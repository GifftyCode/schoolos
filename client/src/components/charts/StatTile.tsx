import { useT } from "@/lib/i18n";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/cn";

interface StatTileProps {
  label: string;
  value: ReactNode;
  /** Context under the value: a named period, a comparison, a count. */
  hint?: ReactNode;
  icon?: LucideIcon;
  tone?: "default" | "warning" | "danger" | "success";
  to?: string;
}

const HINT_TONE = {
  default: "text-fg-muted",
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
} as const;

/** Headline number. Sans, proportional figures: a big value isn't a table column. */
export function StatTile({ label, value, hint, icon: Icon, tone = "default", to }: StatTileProps) {
  const t = useT();
  const body = (
    <div
      className={cn(
        "flex h-full flex-col rounded-card border border-line bg-surface p-4 shadow-soft sm:p-5",
        "transition-[box-shadow,transform,border-color] duration-300 ease-premium",
        to && "hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lift"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-fg-muted">{t(label)}</p>
        {Icon && (
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-soft text-accent-strong">
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
        )}
      </div>
      <p className="mt-auto pt-3 text-2xl font-semibold sm:text-3xl tracking-tight text-fg">{value}</p>
      {/* Always reserve the hint line so tiles in a row stay the same height. */}
      <p className={cn("mt-1.5 min-h-4 text-xs", HINT_TONE[tone])}>{typeof hint === "string" ? t(hint) : hint}</p>
    </div>
  );
  return to ? (
    <Link to={to} className="block rounded-card">
      {body}
    </Link>
  ) : (
    body
  );
}
