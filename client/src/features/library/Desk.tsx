import { useState } from "react";
import { BookCheck, BookUp } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { libraryApi } from "@/api/libraryApi";
import { formatCurrency, formatDay } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { LoanItem, MemberHit } from "@/types/library";
import { useLibraryMutation, useStats } from "./hooks";

const Stat = ({ label, value, warn }: { label: string; value: string | number; warn?: boolean }) => (
  <Card><CardContent className="pt-5"><p className="text-xs font-medium uppercase tracking-wide text-fg-subtle">{label}</p><p className={`mt-1 font-display text-2xl ${warn ? "text-danger" : "text-fg"}`}>{value}</p></CardContent></Card>
);

function Lend() {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<MemberHit[]>([]);
  const [who, setWho] = useState<MemberHit | null>(null);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<{ type: "error" | "success"; text: string }>();
  const lend = useLibraryMutation((v: { code: string; user: string }) => libraryApi.lend(v.code, v.user));

  const search = async (value: string) => {
    setQ(value); setWho(null);
    if (value.trim().length < 2) return setHits([]);
    try { setHits(await libraryApi.members(value.trim())); } catch { setHits([]); }
  };
  const submit = async () => {
    setMsg(undefined);
    if (!who) return setMsg({ type: "error", text: "Choose who is borrowing." });
    if (!code.trim()) return setMsg({ type: "error", text: "Scan or type the book's barcode." });
    try {
      const { loan } = await lend.mutateAsync({ code: code.trim(), user: who.userId });
      setMsg({ type: "success", text: `"${loan.book.title}" lent to ${who.name}, due ${formatDay(loan.dueDate)}.` });
      setCode("");
    } catch (e) { setMsg({ type: "error", text: getErrorMessage(e) }); }
  };

  return (
    <Card><CardContent className="space-y-4 pt-6">
      <h2 className="flex items-center gap-2 font-display text-lg font-medium text-fg"><BookUp className="h-5 w-5" aria-hidden="true" /> Lend a book</h2>
      {msg && <Alert type={msg.type}>{msg.text}</Alert>}
      <TextField label="Who is borrowing?" type="search" value={q} onChange={(e) => search(e.target.value)} placeholder="Name or student / staff ID" />
      {who ? (
        <p className="rounded-control bg-sunken px-3 py-2 text-sm" role="status"><strong>{who.name}</strong> · {who.code}{who.detail ? ` · ${who.detail}` : ""} · {who.loans} book{who.loans === 1 ? "" : "s"} out{who.owes > 0 ? <span className="text-danger"> · owes {formatCurrency(who.owes)}</span> : null}</p>
      ) : hits.length > 0 && (
        <ul className="divide-y divide-line rounded-control border border-line" aria-label="Matching members">
          {hits.map((h) => (
            <li key={h.userId}><button type="button" onClick={() => setWho(h)} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-sunken"><span>{h.name}<span className="ml-2 text-xs text-fg-subtle">{h.code}{h.detail ? ` · ${h.detail}` : ""}</span></span><span className="text-xs text-fg-subtle">{h.kind}</span></button></li>
          ))}
        </ul>
      )}
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="flex items-end gap-3">
        <div className="flex-1"><TextField label="Book barcode" value={code} onChange={(e) => setCode(e.target.value)} placeholder="LIB-000123" autoComplete="off" /></div>
        <Button type="submit" loading={lend.isPending}>Lend</Button>
      </form>
    </CardContent></Card>
  );
}

function Return() {
  const [code, setCode] = useState("");
  const [loan, setLoan] = useState<LoanItem | null>(null);
  const [outcome, setOutcome] = useState("returned");
  const [damageFine, setDamageFine] = useState("");
  const [cost, setCost] = useState("");
  const [msg, setMsg] = useState<{ type: "error" | "success" | "info"; text: string }>();
  const back = useLibraryMutation((body: { outcome: string; damageFine?: number; replacementCost?: number }) => libraryApi.giveBack(loan!._id, body));

  const find = async () => {
    setMsg(undefined); setLoan(null);
    try {
      const res = await libraryApi.lookup(code.trim());
      if (!res.loan) return setMsg({ type: "info", text: `"${res.book.title}" isn't out on loan (it's ${res.status.replace("_", " ")}).` });
      setLoan(res.loan); setOutcome("returned"); setDamageFine(""); setCost("");
    } catch (e) { setMsg({ type: "error", text: getErrorMessage(e) }); }
  };
  const confirm = async () => {
    try {
      const res = await back.mutateAsync({ outcome, damageFine: damageFine ? Number(damageFine) : undefined, replacementCost: cost ? Number(cost) : undefined });
      const fined = res.fines.reduce((s, f) => s + f.amount, 0);
      toast.success(fined > 0 ? `Returned, with ${formatCurrency(fined)} in fines` : "Returned");
      setLoan(null); setCode(""); setMsg(fined > 0 ? { type: "info", text: `Fines added: ${res.fines.map((f) => `${f.reason} ${formatCurrency(f.amount, f.currency)}`).join(", ")}.` } : { type: "success", text: "Returned and back on the shelf." });
    } catch (e) { setMsg({ type: "error", text: getErrorMessage(e) }); }
  };

  return (
    <Card><CardContent className="space-y-4 pt-6">
      <h2 className="flex items-center gap-2 font-display text-lg font-medium text-fg"><BookCheck className="h-5 w-5" aria-hidden="true" /> Take a book back</h2>
      {msg && <Alert type={msg.type}>{msg.text}</Alert>}
      <form onSubmit={(e) => { e.preventDefault(); void find(); }} className="flex items-end gap-3">
        <div className="flex-1"><TextField label="Book barcode to return" value={code} onChange={(e) => setCode(e.target.value)} placeholder="LIB-000123" autoComplete="off" /></div>
        <Button type="submit" variant="secondary">Find</Button>
      </form>
      {loan && (
        <div className="space-y-3 rounded-control border border-line p-4">
          <p className="text-sm"><strong className="text-fg">{loan.book.title}</strong><span className="block text-fg-muted">Borrowed by {loan.borrower?.name}, due {formatDay(loan.dueDate)}{loan.overdueDays > 0 && <span className="text-danger"> · {loan.overdueDays} day{loan.overdueDays === 1 ? "" : "s"} late (a fine will be added)</span>}</span></p>
          <SelectField label="Condition" value={outcome} onChange={(e) => setOutcome(e.target.value)}><option value="returned">Fine, back on the shelf</option><option value="damaged">Damaged</option><option value="lost">Lost</option></SelectField>
          {outcome === "damaged" && <TextField label="Damage fine (optional)" type="number" min="0" step="0.01" value={damageFine} onChange={(e) => setDamageFine(e.target.value)} />}
          {outcome === "lost" && <TextField label="Replacement cost" type="number" min="0" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} hint="Leave blank to use the price recorded for the book." />}
          <Button onClick={confirm} loading={back.isPending}>Confirm return</Button>
        </div>
      )}
    </CardContent></Card>
  );
}

export function Desk() {
  const { data: s } = useStats();
  return (
    <div className="space-y-6">
      {s ? (
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Titles" value={s.titles} /><Stat label="Copies" value={s.copies} /><Stat label="On loan" value={s.onLoan} />
          <Stat label="Overdue" value={s.overdue} warn={s.overdue > 0} /><Stat label="Reserved" value={s.reservations} /><Stat label="Fines owed" value={formatCurrency(s.unpaidFines)} warn={s.unpaidFines > 0} />
        </div>
      ) : <Skeleton className="h-20" />}
      <div className="grid gap-6 lg:grid-cols-2"><Lend /><Return /></div>
    </div>
  );
}
