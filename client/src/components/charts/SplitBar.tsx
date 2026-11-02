import { cn } from "@/lib/cn";

interface Segment { label: string; value: number; tone: "primary" | "muted" }
interface SplitBarProps { segments: Segment[]; ariaLabel: string; format: (n: number) => string }

/** One bar split into parts of a whole, with a legend that carries the numbers (colour is never the only cue). */
export function SplitBar({ segments, ariaLabel, format }: SplitBarProps) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  if (total <= 0) return <p className="py-4 text-sm text-fg-muted">Nothing billed yet.</p>;
  return (
    <div>
      <div role="img" aria-label={`${ariaLabel}: ${segments.map((s) => `${s.label} ${format(s.value)}`).join(", ")}`} className="flex h-3 gap-0.5 overflow-hidden rounded-full">
        {segments.filter((s) => s.value > 0).map((s) => <span key={s.label} className={cn("block h-full", s.tone === "primary" ? "bg-chart-1" : "bg-chart-grid")} style={{ width: `${(s.value / total) * 100}%` }} />)}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center gap-2">
            <span aria-hidden="true" className={cn("h-2.5 w-2.5 rounded-sm", s.tone === "primary" ? "bg-chart-1" : "bg-chart-grid ring-1 ring-line-strong")} />
            <span className="text-fg-muted">{s.label}</span><span className="font-medium tabular-nums text-fg">{format(s.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
