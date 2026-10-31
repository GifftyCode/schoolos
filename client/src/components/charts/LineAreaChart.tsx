import { useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Table2, LineChart as LineIcon } from "lucide-react";
import { useMeasure } from "./useMeasure";
import { formatDate } from "@/lib/format";

export interface SeriesPoint {
  /** ISO date (yyyy-mm-dd). */
  x: string;
  y: number;
  /** Extra context shown in the tooltip/table, e.g. "412 students marked". */
  note?: string;
}

interface LineAreaChartProps {
  data: SeriesPoint[];
  /** What is being plotted, e.g. "Attendance rate". Names the chart (no legend for one series). */
  seriesName: string;
  unit?: string;
  height?: number;
  /** Fixed y-domain; defaults to a padded range around the data. */
  domain?: [number, number];
  formatY?: (y: number) => string;
}

const M = { top: 12, right: 20, bottom: 28, left: 44 };

function niceDomain(values: number[]): [number, number] {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = Math.max((hi - lo) * 0.25, 2);
  return [Math.max(0, Math.floor((lo - pad) / 5) * 5), Math.min(100, Math.ceil((hi + pad) / 5) * 5)];
}

/**
 * Single-series line + area. 2px line, ~10% wash, end dot with a surface ring,
 * hairline grid, hover/keyboard crosshair with tooltip, and a table view so the
 * numbers are never trapped in a picture.
 */
export function LineAreaChart({
  data,
  seriesName,
  unit = "%",
  height = 240,
  domain,
  formatY = (y) => `${y}${unit}`,
}: LineAreaChartProps) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const titleId = useId();

  const geometry = useMemo(() => {
    const [d0, d1] = domain ?? niceDomain(data.map((d) => d.y));
    const innerW = Math.max(width - M.left - M.right, 10);
    const innerH = height - M.top - M.bottom;
    const x = (i: number) => M.left + (data.length === 1 ? innerW / 2 : (i / (data.length - 1)) * innerW);
    const y = (v: number) => M.top + innerH - ((v - d0) / (d1 - d0 || 1)) * innerH;
    const ticks = Array.from({ length: 4 }, (_, i) => d0 + ((d1 - d0) / 3) * i).map((t) => Math.round(t * 10) / 10);
    const pts = data.map((d, i) => [x(i), y(d.y)] as const);
    const line = pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join("");
    const baseY = M.top + innerH;
    const area = pts.length > 1 ? `${line}L${pts[pts.length - 1]![0].toFixed(1)},${baseY}L${pts[0]![0].toFixed(1)},${baseY}Z` : "";
    return { pts, line, area, ticks, y, baseY, innerW };
  }, [data, domain, width, height]);

  if (data.length === 0) {
    return <p className="py-12 text-center text-sm text-fg-muted">No records yet for this period.</p>;
  }

  const last = data[data.length - 1]!;
  const ys = data.map((d) => d.y);
  const summary = `${seriesName}, ${data.length} ${data.length === 1 ? "day" : "days"}. Latest ${formatY(last.y)} on ${formatDate(last.x)}. Range ${formatY(Math.min(...ys))} to ${formatY(Math.max(...ys))}.`;

  const nearest = (clientX: number, el: SVGSVGElement) => {
    const rect = el.getBoundingClientRect();
    const px = clientX - rect.left;
    let best = 0;
    let bestD = Infinity;
    geometry.pts.forEach(([x], i) => {
      const d = Math.abs(x - px);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") setActive((a) => Math.min((a ?? -1) + 1, data.length - 1));
    else if (e.key === "ArrowLeft") setActive((a) => Math.max((a ?? data.length) - 1, 0));
    else if (e.key === "Escape") setActive(null);
    else return;
    e.preventDefault();
  };

  const labelIdx = data.length <= 2 ? data.map((_, i) => i) : [0, Math.floor((data.length - 1) / 2), data.length - 1];
  const act = active !== null ? data[active] : null;
  const actPt = active !== null ? geometry.pts[active] : null;

  return (
    <div>
      <div className="mb-2 flex justify-end">
        <button
          type="button"
          onClick={() => setAsTable((t) => !t)}
          aria-pressed={asTable}
          className="inline-flex items-center gap-1.5 rounded-control px-2 py-1 text-xs font-medium text-fg-muted transition-colors hover:bg-sunken hover:text-fg"
        >
          {asTable ? <LineIcon className="h-3.5 w-3.5" aria-hidden="true" /> : <Table2 className="h-3.5 w-3.5" aria-hidden="true" />}
          {asTable ? "View as chart" : "View as table"}
        </button>
      </div>

      {asTable ? (
        <div className="max-h-60 overflow-y-auto rounded-control border border-line" tabIndex={0} role="region" aria-label={`${seriesName} data table`}>
          <table className="w-full text-sm">
            <caption className="sr-only">{seriesName}</caption>
            <thead className="bg-sunken/70 text-left text-xs uppercase tracking-wider text-fg-subtle">
              <tr><th scope="col" className="px-3 py-2">Date</th><th scope="col" className="px-3 py-2 text-right">{seriesName}</th><th scope="col" className="px-3 py-2">Note</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.map((d) => (
                <tr key={d.x}>
                  <td className="px-3 py-2">{formatDate(d.x, { weekday: "short", day: "numeric", month: "short" })}</td>
                  <td className="px-3 py-2 text-right font-medium">{formatY(d.y)}</td>
                  <td className="px-3 py-2 text-fg-muted">{d.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={ref} className="relative">
          <svg
            width={width}
            height={height}
            role="img"
            aria-labelledby={titleId}
            tabIndex={0}
            onKeyDown={onKey}
            onBlur={() => setActive(null)}
            onPointerMove={(e: PointerEvent<SVGSVGElement>) => setActive(nearest(e.clientX, e.currentTarget))}
            onPointerLeave={() => setActive(null)}
            className="block touch-pan-y overflow-visible rounded-control"
          >
            <title id={titleId}>{summary}</title>
            {geometry.ticks.map((t) => (
              <g key={t}>
                <line x1={M.left} x2={width - M.right} y1={geometry.y(t)} y2={geometry.y(t)} stroke="var(--chart-grid)" strokeWidth={1} />
                <text x={M.left - 8} y={geometry.y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--chart-axis)">{formatY(t)}</text>
              </g>
            ))}
            {labelIdx.map((i) => (
              <text key={i} x={geometry.pts[i]![0]} y={height - 8} textAnchor={i === 0 && data.length > 1 ? "start" : i === data.length - 1 && data.length > 1 ? "end" : "middle"} fontSize={11} fill="var(--chart-axis)">
                {formatDate(data[i]!.x)}
              </text>
            ))}
            {geometry.area && <path d={geometry.area} fill="var(--chart-1)" opacity={0.1} />}
            {data.length > 1 && <path d={geometry.line} fill="none" stroke="var(--chart-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
            {actPt && <line x1={actPt[0]} x2={actPt[0]} y1={M.top} y2={geometry.baseY} stroke="var(--chart-axis)" strokeWidth={1} opacity={0.6} />}
            {/* End dot (latest value), 8px with a 2px surface ring */}
            <circle cx={geometry.pts[data.length - 1]![0]} cy={geometry.pts[data.length - 1]![1]} r={4} fill="var(--chart-1)" stroke="var(--surface)" strokeWidth={2} />
            {actPt && <circle cx={actPt[0]} cy={actPt[1]} r={5} fill="var(--chart-1)" stroke="var(--surface)" strokeWidth={2} />}
          </svg>

          {act && actPt && (
            <div
              role="status"
              className="pointer-events-none absolute z-10 w-max max-w-[14rem] -translate-x-1/2 rounded-control border border-line bg-surface px-3 py-2 text-xs shadow-lift"
              style={{ left: Math.min(Math.max(actPt[0], 70), width - 70), top: Math.max(actPt[1] - 64, 0) }}
            >
              <p className="text-fg-muted">{formatDate(act.x, { weekday: "short", day: "numeric", month: "short" })}</p>
              <p className="text-sm font-semibold text-fg">{formatY(act.y)}</p>
              {act.note && <p className="text-fg-subtle">{act.note}</p>}
            </div>
          )}
        </div>
      )}
      <p className="sr-only">Use the left and right arrow keys on the chart to step through values.</p>
    </div>
  );
}
