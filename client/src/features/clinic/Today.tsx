import { useState } from "react";
import { HeartPulse, Plus, Search } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { clinicApi } from "@/api/clinicApi";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { OUTCOME_LABEL, type StudentHit } from "@/types/clinic";
import { StudentFile } from "./StudentFile";
import { useVisits } from "./hooks";
import { VisitModal } from "./VisitModal";

const TONE: Record<string, BadgeTone> = { returned_to_class: "neutral", rested: "info", sent_home: "warning", referred: "warning", emergency: "danger" };
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export function Today() {
  const [date, setDate] = useState(() => new Date().toLocaleDateString("en-CA"));
  const { data, isLoading, isError, error } = useVisits(date);
  const [recording, setRecording] = useState<{ start: StudentHit | null } | null>(null);
  const [file, setFile] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<StudentHit[]>([]);
  const search = async (v: string) => { setQ(v); setHits(v.trim().length >= 2 ? await clinicApi.findStudents(v.trim()).catch(() => []) : []); };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-44"><TextField label="Day" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="min-w-[14rem] flex-1">
          <TextField label="Look up a child" type="search" value={q} onChange={(e) => search(e.target.value)} placeholder="Name or student ID" />
        </div>
        <Button onClick={() => setRecording({ start: null })}><Plus className="h-4 w-4" aria-hidden="true" /> Record a visit</Button>
      </div>
      {hits.length > 0 && <Card className="p-0"><ul className="divide-y divide-line" aria-label="Matching children">{hits.map((h) => (
        <li key={h.id}><button type="button" onClick={() => { setFile(h.id); setHits([]); setQ(""); }} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-sunken"><span>{h.name} <span className="text-xs text-fg-subtle">{h.studentId}{h.className ? ` · ${h.className}` : ""}</span></span>{h.allergies && <Badge tone="danger">Allergies</Badge>}</button></li>
      ))}</ul></Card>}

      {isLoading ? <Skeleton className="h-40" /> : isError ? <Alert type="error">{getErrorMessage(error)}</Alert> : data && data.items.length > 0 ? (
        <Card className="p-0"><ul className="divide-y divide-line" aria-label="Visits">{data.items.map((v) => (
          <li key={v._id}><button type="button" onClick={() => v.student && setFile(v.student.id)} className="flex w-full flex-wrap items-start justify-between gap-3 p-4 text-left hover:bg-sunken" aria-label={`${v.student?.name}, ${v.complaint}`}>
            <span><span className="block font-medium text-fg">{v.student?.name} <span className="text-xs font-normal text-fg-subtle">{v.student?.className}</span></span><span className="block text-sm text-fg-muted">{v.complaint}{v.temperature ? ` · ${v.temperature}°C` : ""}{v.medications.length ? ` · ${v.medications.map((m) => m.name).join(", ")}` : ""}</span></span>
            <span className="flex items-center gap-3 text-sm"><span className="text-fg-subtle">{clock(v.visitedAt)}</span><Badge tone={TONE[v.outcome]} dot>{OUTCOME_LABEL[v.outcome]}</Badge></span>
          </button></li>
        ))}</ul></Card>
      ) : <EmptyState icon={HeartPulse} headingLevel={2} title="No visits on this day" description="When a child comes to the sick bay, record it here." />}
      {data && data.items.length > 0 && <p className="text-xs text-fg-subtle" role="status"><Search className="mr-1 inline h-3 w-3" aria-hidden="true" />{data.total} visit{data.total === 1 ? "" : "s"}</p>}

      {recording && <VisitModal start={recording.start} onClose={() => setRecording(null)} />}
      {file && <StudentFile id={file} onClose={() => setFile(null)} onVisit={(who) => { setFile(null); setRecording({ start: who }); }} />}
    </div>
  );
}
