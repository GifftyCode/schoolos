import { useState } from "react";
import { Mail, Phone } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Pagination } from "@/components/ui/Pagination";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { toast } from "@/components/ui/toast";
import { websiteApi } from "@/api/websiteApi";
import { formatDateTime } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { Enquiry } from "@/types/website";
import { useEnquiries, useWebsiteMutation } from "./hooks";

const TONE: Record<string, BadgeTone> = { new: "warning", replied: "success", closed: "neutral" };
const LABEL: Record<string, string> = { new: "New", replied: "Replied", closed: "Closed" };
const INTEREST: Record<string, string> = { admissions: "Admissions", visit: "Wants to visit", general: "General" };

function Row({ e }: { e: Enquiry }) {
  const update = useWebsiteMutation((status: string) => websiteApi.updateEnquiry(e.id, { status }));
  const set = (s: string, msg: string) => update.mutate(s, { onSuccess: () => toast.success(msg), onError: (err) => toast.error(getErrorMessage(err)) });
  return (
    <li className="space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-fg">{e.name}</span><Badge tone={TONE[e.status]!}>{LABEL[e.status]}</Badge>
        <span className="text-sm text-fg-subtle">{INTEREST[e.interest]}{e.yearGroup ? ` · ${e.yearGroup}` : ""} · {formatDateTime(e.createdAt)}</span>
      </div>
      <p className="whitespace-pre-line text-sm text-fg-muted">{e.message}</p>
      <div className="flex flex-wrap items-center gap-2">
        <a href={`mailto:${e.email}?subject=${encodeURIComponent("Your enquiry")}`} className="inline-flex items-center gap-1.5 rounded-control border border-line px-3 py-1.5 text-sm hover:bg-sunken"><Mail className="h-4 w-4" aria-hidden="true" /> {e.email}</a>
        {e.phone && <a href={`tel:${e.phone.replace(/\s+/g, "")}`} className="inline-flex items-center gap-1.5 rounded-control border border-line px-3 py-1.5 text-sm hover:bg-sunken"><Phone className="h-4 w-4" aria-hidden="true" /> {e.phone}</a>}
        {e.status !== "replied" && <Button size="sm" variant="secondary" onClick={() => set("replied", "Marked as replied")} aria-label={`Mark ${e.name}'s enquiry as replied`}>Mark replied</Button>}
        {e.status !== "closed" && <Button size="sm" variant="ghost" onClick={() => set("closed", "Closed")} aria-label={`Close ${e.name}'s enquiry`}>Close</Button>}
        {e.status !== "new" && <Button size="sm" variant="ghost" onClick={() => set("new", "Reopened")} aria-label={`Reopen ${e.name}'s enquiry`}>Reopen</Button>}
      </div>
    </li>
  );
}

export function EnquiriesTab() {
  const [status, setStatus] = useState("new");
  const [page, setPage] = useState(1);
  const q = useEnquiries(status, page);
  return (
    <div className="space-y-5">
      <SelectField label="Show" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="w-52"><option value="new">New</option><option value="replied">Replied</option><option value="closed">Closed</option><option value="">Everything</option></SelectField>
      {q.isLoading ? <Skeleton className="h-40 w-full" /> : q.isError ? <Alert type="error">{getErrorMessage(q.error)}</Alert> : (q.data?.items.length ?? 0) === 0 ? (
        <EmptyState title={status === "new" ? "You're all caught up" : "Nothing here"} description="Messages from the website's contact form appear here." />
      ) : <ul aria-label="Enquiries" className="divide-y divide-line rounded-card border border-line bg-surface shadow-soft">{q.data!.items.map((e) => <Row key={e.id} e={e} />)}</ul>}
      {q.data && <Pagination page={q.data.pagination.page} totalPages={q.data.pagination.totalPages} total={q.data.pagination.total} onPageChange={setPage} />}
    </div>
  );
}
