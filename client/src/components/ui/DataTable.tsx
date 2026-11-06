import { useT } from "@/lib/i18n";
import type { ReactNode } from "react";
import { EmptyState } from "./EmptyState";
import { Skeleton } from "./Skeleton";
import { cn } from "@/lib/cn";

export interface Column<T> {
  key: string;
  header: ReactNode;
  render?: (row: T) => ReactNode;
  align?: "left" | "right" | "center";
  className?: string;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  loading?: boolean;
  emptyMessage?: string;
  /** Accessible name for the table (announced by screen readers). */
  caption?: string;
  onRowClick?: (row: T) => void;
}

const ALIGN = { left: "text-left", right: "text-right", center: "text-center" } as const;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function DataTable<T extends Record<string, any>>({
  columns,
  rows,
  loading,
  emptyMessage = "Nothing here yet.",
  caption,
  onRowClick,
}: DataTableProps<T>) {
  const t = useT();
  return (
    <div className="overflow-hidden rounded-card border border-line bg-surface shadow-soft">
      {/* tabIndex lets keyboard users scroll wide tables */}
      <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label={caption ?? "Data table"}>
        <table className="min-w-full text-sm" aria-busy={loading || undefined}>
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead className="bg-sunken/70">
            <tr>
              {columns.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={cn(
                    "whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wider text-fg-subtle",
                    ALIGN[c.align ?? "left"]
                  )}
                >
                  {typeof c.header === "string" ? t(c.header) : c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {loading ? (
              Array.from({ length: 5 }, (_, i) => (
                <tr key={i}>
                  {columns.map((c) => (
                    <td key={c.key} className="px-4 py-3.5">
                      <Skeleton className="h-4 w-3/4" />
                    </td>
                  ))}
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length}>
                  <EmptyState title={emptyMessage} />
                </td>
              </tr>
            ) : (
              rows.map((row, i) => (
                <tr
                  key={row._id ?? i}
                  className={cn(
                    "transition-colors hover:bg-sunken/60",
                    onRowClick && "cursor-pointer focus-within:bg-sunken/60"
                  )}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                >
                  {columns.map((c) => (
                    <td
                      key={c.key}
                      className={cn("whitespace-nowrap px-4 py-3.5 text-fg", ALIGN[c.align ?? "left"], c.className)}
                    >
                      {c.render ? c.render(row) : (row[c.key] as ReactNode)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
