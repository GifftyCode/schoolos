import { formatNumber } from "@/lib/format";

interface RankedBarsProps {
  items: { label: string; count: number }[];
  /** Accessible name, e.g. "Students by year group". */
  ariaLabel: string;
  emptyText?: string;
  formatValue?: (n: number) => string;
  /** Label above the bar instead of beside it — for narrow panels. */
  stacked?: boolean;
}

/**
 * Ranked horizontal bars — the right form for comparing parts. One hue,
 * value printed at the bar tip, 4px rounded data end on a square baseline.
 */
export function RankedBars({
  items, ariaLabel, emptyText = "No data yet.", formatValue = formatNumber, stacked = false,
}: RankedBarsProps) {
  const max = Math.max(...items.map((i) => i.count), 0);
  if (items.length === 0 || max === 0) return <p className="py-6 text-center text-sm text-fg-muted">{emptyText}</p>;

  return (
    <ul aria-label={ariaLabel} className={stacked ? "space-y-4" : "space-y-3"}>
      {items.map((item) => {
        const pct = (item.count / max) * 100;
        // The track reserves room on the right so the value at the bar tip never clips.
        const bar = (
          <span className="relative block h-2.5 pr-12">
            <span className="relative block h-full" style={{ width: item.count > 0 ? `max(${pct}%, 4px)` : "0" }}>
              <span className="block h-full rounded-r-[4px] bg-chart-1 transition-[width] duration-700 ease-premium" aria-hidden="true" />
              <span className="absolute left-full top-1/2 -translate-y-1/2 whitespace-nowrap pl-2 text-sm font-medium tabular-nums text-fg">
                {formatValue(item.count)}
              </span>
            </span>
          </span>
        );
        return stacked ? (
          <li key={item.label} className="space-y-1.5 text-sm">
            <span className="block truncate text-fg-muted" title={item.label}>{item.label}</span>
            {bar}
          </li>
        ) : (
          <li key={item.label} className="grid grid-cols-[minmax(0,9rem)_1fr] items-center gap-3 text-sm sm:grid-cols-[minmax(0,11rem)_1fr]">
            <span className="truncate text-fg-muted" title={item.label}>{item.label}</span>
            {bar}
          </li>
        );
      })}
    </ul>
  );
}
