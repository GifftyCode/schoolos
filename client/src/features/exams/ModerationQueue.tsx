import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, ClipboardList, Undo2, Undo } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { Textarea } from "@/components/ui/Textarea";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { formatDay } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
// Legacy marks-entry dialog (JS); it reads the same status rules as the API.
import { ResultsEntryModal } from "@/components/dashboard/ResultsEntryModal";
import { examApi, type AssessmentStatus, type ModerationItem } from "./api";
import { AssessmentStatusBadge } from "./AssessmentStatusBadge";
import { useExamMutation } from "./hooks";

const FILTERS: { value: AssessmentStatus; label: string }[] = [
  { value: "submitted", label: "Awaiting approval" },
  { value: "open", label: "Marks open" },
  { value: "published", label: "Published" },
];

function ReturnModal({ item, onClose }: { item: ModerationItem | null; onClose: () => void }) {
  const [note, setNote] = useState("");
  const ret = useExamMutation(({ id, note: n }: { id: string; note: string }) => examApi.returnToTeacher(id, n));
  const close = () => { setNote(""); ret.reset(); onClose(); };
  const send = async () => {
    if (!item) return;
    try { await ret.mutateAsync({ id: item._id, note }); toast.success("Returned to the teacher"); close(); } catch { /* inline */ }
  };
  return (
    <Modal open={Boolean(item)} onClose={close} title="Return to the teacher" description={item ? `${item.subject.name} · ${item.class.name} — ${item.name}` : undefined}
      footer={<><Button variant="secondary" onClick={close}>Cancel</Button><Button onClick={send} disabled={note.trim().length < 3} loading={ret.isPending}>Return with note</Button></>}>
      <div className="space-y-3">
        {ret.isError && <Alert type="error">{getErrorMessage(ret.error)}</Alert>}
        <Textarea label="What needs fixing?" required rows={4} maxLength={500} placeholder="e.g. Three scripts are missing. Please re-check Zainab's mark." value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
    </Modal>
  );
}

/** Leadership's approval queue: nothing reaches students or parents until it passes here. */
export function ModerationQueue() {
  const [status, setStatus] = useState<AssessmentStatus>("submitted");
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [returning, setReturning] = useState<ModerationItem | null>(null);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["exams", "moderation", status],
    queryFn: () => examApi.assessments({ status }),
  });
  const publish = useExamMutation(({ id, allowMissing }: { id: string; allowMissing: boolean }) => examApi.publish(id, allowMissing));
  const unpublish = useExamMutation((id: string) => examApi.unpublish(id));

  const approve = async (item: ModerationItem) => {
    try {
      await publish.mutateAsync({ id: item._id, allowMissing: false });
      toast.success(`${item.name} published`);
    } catch (err) {
      const e = err as { response?: { status?: number; data?: { details?: { missing?: number }; message?: string } } };
      if (e.response?.status === 409 && e.response.data?.details?.missing) {
        if (window.confirm(`${e.response.data.message}`)) {
          try { await publish.mutateAsync({ id: item._id, allowMissing: true }); toast.success(`${item.name} published`); }
          catch (err2) { toast.error(getErrorMessage(err2)); }
        }
      } else toast.error(getErrorMessage(err));
    }
  };
  const take = async (item: ModerationItem) => {
    if (!window.confirm(`Unpublish "${item.name}"? Students and parents will stop seeing these results until it is approved again.`)) return;
    try { await unpublish.mutateAsync(item._id); toast.success("Results unpublished"); } catch (err) { toast.error(getErrorMessage(err)); }
  };

  const items = data?.items ?? [];
  return (
    <div className="space-y-5">
      <p className="max-w-2xl text-sm text-fg-muted">
        Marks stay private to staff until you approve them. Review what teachers have submitted, send anything incomplete back, and publish when it's right.
      </p>
      <div className="inline-flex rounded-control border border-line bg-surface p-0.5" role="group" aria-label="Show">
        {FILTERS.map((f) => (
          <button key={f.value} type="button" aria-pressed={status === f.value} onClick={() => setStatus(f.value)}
            className={cn("rounded-[0.5rem] px-3.5 py-1.5 text-sm font-medium transition-colors", status === f.value ? "bg-primary text-primary-fg" : "text-fg-muted hover:text-fg")}>
            {f.label}
          </button>
        ))}
      </div>

      {isError && <Alert type="error">{getErrorMessage(error)}</Alert>}
      {isLoading && <div className="space-y-3">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-28 rounded-card" />)}</div>}
      {!isLoading && items.length === 0 && (
        <div className="rounded-card border border-dashed border-line-strong p-10 text-center">
          <ClipboardList className="mx-auto mb-3 h-6 w-6 text-fg-subtle" aria-hidden="true" />
          <p className="font-medium text-fg">{status === "submitted" ? "Nothing is waiting for approval" : "Nothing here"}</p>
        </div>
      )}

      <ul className="space-y-3">
        {items.map((a) => {
          const complete = a.classSize > 0 && a.resultsEntered >= a.classSize;
          const teacher = a.teacher?.user ? `${a.teacher.user.firstName} ${a.teacher.user.lastName}` : null;
          return (
            <li key={a._id} className="rounded-card border border-line bg-surface p-4 shadow-soft">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-fg">{a.subject.name} · {a.class.name}</p>
                  <p className="text-sm text-fg-muted">
                    {a.name} <span className="capitalize">({a.type})</span> · {a.termLabel} · {formatDay(a.date)}{teacher ? ` · ${teacher}` : ""}
                  </p>
                </div>
                <AssessmentStatusBadge status={a.status} />
              </div>

              <div className="mt-3 flex items-center gap-3 text-sm">
                <div className="h-2 w-40 overflow-hidden rounded-full bg-sunken" role="img" aria-label={`${a.resultsEntered} of ${a.classSize} marks entered`}>
                  <div className={cn("h-full rounded-full", complete ? "bg-success" : "bg-warning")} style={{ width: `${a.classSize ? Math.min(100, (a.resultsEntered / a.classSize) * 100) : 0}%` }} />
                </div>
                <span className={cn("tabular-nums", complete ? "text-fg-muted" : "text-warning")}>
                  {a.resultsEntered} of {a.classSize} marks entered
                </span>
              </div>

              {a.moderationNote && status === "open" && (
                <p className="mt-3 rounded-control bg-warning-soft px-3 py-2 text-sm text-warning">Returned: {a.moderationNote}</p>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => setReviewing(a._id)}>{a.status === "published" ? "View marks" : "Review marks"}</Button>
                {a.status === "submitted" && (
                  <Button size="sm" variant="secondary" onClick={() => setReturning(a)}><Undo2 className="h-4 w-4" aria-hidden="true" /> Return</Button>
                )}
                {a.status !== "published" && (
                  <Button size="sm" onClick={() => approve(a)} loading={publish.isPending && publish.variables?.id === a._id} disabled={a.resultsEntered === 0}>
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> {a.status === "submitted" ? "Approve & publish" : "Publish"}
                  </Button>
                )}
                {a.status === "published" && (
                  <Button size="sm" variant="ghost" onClick={() => take(a)}><Undo className="h-4 w-4" aria-hidden="true" /> Unpublish</Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {reviewing && <ResultsEntryModal assessmentId={reviewing} onClose={() => setReviewing(null)} />}
      <ReturnModal item={returning} onClose={() => setReturning(null)} />
    </div>
  );
}
