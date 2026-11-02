import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { formatDay } from "@/lib/format";
import type { LeaveRequestItem } from "@/types/leave";

export const STATUS_TONE: Record<string, BadgeTone> = { pending: "warning", approved: "success", rejected: "danger", cancelled: "neutral" };
export const STATUS_LABEL: Record<string, string> = { pending: "Awaiting decision", approved: "Approved", rejected: "Declined", cancelled: "Cancelled" };

export const dateSpan = (r: Pick<LeaveRequestItem, "startDate" | "endDate">) =>
  r.startDate === r.endDate ? formatDay(r.startDate) : `${formatDay(r.startDate)} to ${formatDay(r.endDate)}`;

/** The shared description of one request: kind, dates, days, reason, and how it ended. */
export function RequestSummary({ r, showStaff }: { r: LeaveRequestItem; showStaff?: boolean }) {
  return (
    <div className="min-w-0">
      {showStaff && r.staff && <p className="text-sm font-semibold text-fg">{r.staff.name}{r.staff.jobTitle && <span className="font-normal text-fg-subtle"> · {r.staff.jobTitle}</span>}</p>}
      <p className="text-sm font-medium text-fg">{r.typeLabel}</p>
      <p className="text-sm text-fg-muted">{dateSpan(r)} · {r.workingDays} working day{r.workingDays === 1 ? "" : "s"}</p>
      {r.reason && <p className="mt-1 text-sm text-fg-muted">&ldquo;{r.reason}&rdquo;</p>}
      {r.decisionNote && <p className="mt-1 text-xs text-fg-subtle">{r.decidedBy ? `${r.decidedBy}: ` : ""}{r.decisionNote}</p>}
    </div>
  );
}

export const StatusBadge = ({ status }: { status: string }) => <Badge tone={STATUS_TONE[status] ?? "neutral"} dot>{STATUS_LABEL[status] ?? status}</Badge>;
