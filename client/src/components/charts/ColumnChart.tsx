import { useState } from "react";
import { cn } from "@/lib/cn";

export interface Column { label: string; value: number; note?: string }

interface ColumnChartProps {
  items: Column[];
  /** Accessible name, e.g. "Fees received per month". */
  ariaLabel: string;
  formatValue: (n: number) => string;
  /** Shorter form for the axis ticks, e.g. "₦1.2M". */
  formatTick?: (n: number) => string;
  height?: number;
  emptyText?: string;
}

/**
 * Vertical columns for a handful of periods. One hue, 4px rounded tops on a square baseline, hairline grid,
 * and every column is focusable so keyboard and touch users get the same tooltip as a mouse.
 */
export function ColumnChart({ items, ariaLabel, formatValue, formatTick = formatValue, height = 220, emptyText = "No data yet." }: ColumnChartProps) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(...items.map((i) => i.value), 0);
  if (items.length === 0 || max === 0) return <p className="py-10 text-center text-sm text-fg-muted">{emptyText}</p>;
  const top = niceCeil(max);
  const ticks = [0, 0.5, 1].map((t) => top * t);
  return (
    <div className="grid grid-cols-[3.25rem_1fr] gap-x-2" style={{ gridTemplateRows: `${height}px auto` }}>
      <div className="relative text-right text-[11px] tabular-nums text-chart-axis" aria-hidden="true">
        {ticks.map((t) => <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(t / top) * 100}%` }}>{t === 0 ? "0" : formatTick(t)}</span>)}
      </div>
      <ul aria-label={ariaLabel} className="relative flex items-end gap-2 border-b border-line-strong sm:gap-4" style={{ height }}>
        {ticks.slice(1).map((t) => <li key={t} aria-hidden="true" className="pointer-events-none absolute inset-x-0 border-t border-chart-grid" style={{ bottom: `${(t / top) * 100}%` }} />)}
        {items.map((c, i) => {
          const shown = active === i;
          return (
            <li key={c.label} className="relative flex h-full min-w-0 flex-1 items-end justify-center">
              <button
                type="button"
                aria-label={`${c.label}: ${formatValue(c.value)}${c.note ? `, ${c.note}` : ""}`}
                onPointerEnter={() => setActive(i)} onPointerLeave={() => setActive(null)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
                className="group relative flex h-full w-full max-w-14 items-end rounded-t-[4px] outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <span className={cn("block w-full rounded-t-[4px] bg-chart-1 transition-[height,opacity] duration-700 ease-premium", active !== null && !shown && "opacity-60")} style={{ height: `${Math.max((c.value / top) * 100, c.value > 0 ? 1.5 : 0)}%` }} />
              </button>
              {shown && (
                <div role="status" className="pointer-events-none absolute bottom-full z-10 mb-2 w-max max-w-[12rem] rounded-control border border-line bg-surface px-3 py-2 text-xs shadow-lift" style={{ left: "50%", transform: `translateX(${i === 0 ? "-20%" : i === items.length - 1 ? "-80%" : "-50%"})` }}>
                  <p className="text-fg-muted">{c.label}</p>
                  <p className="text-sm font-semibold text-fg">{formatValue(c.value)}</p>
                  {c.note && <p className="text-fg-subtle">{c.note}</p>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <span />
      <ul aria-hidden="true" className="mt-2 flex gap-2 text-xs text-chart-axis sm:gap-4">
        {items.map((c) => <li key={c.label} className="min-w-0 flex-1 truncate text-center">{c.label}</li>)}
      </ul>
    </div>
  );
}

/** Round a maximum up to a tidy axis top (1, 2, 2.5, 5 or 10 × a power of ten). */
export function niceCeil(n: number): number {
  const p = 10 ** Math.floor(Math.log10(n));
  const f = n / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}
