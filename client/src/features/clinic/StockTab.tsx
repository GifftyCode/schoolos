import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataTable } from "@/components/ui/DataTable";
import { Modal } from "@/components/ui/Modal";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { clinicApi } from "@/api/clinicApi";
import { formatDay } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { StockItem } from "@/types/clinic";
import { useClinicMutation, useStock } from "./hooks";

function StockModal({ item, onClose }: { item: StockItem | "new"; onClose: () => void }) {
  const it = item === "new" ? null : item;
  const [f, setF] = useState({ name: "", unit: "tablets", quantity: "", reorderLevel: "", expiryDate: "", batch: "" });
  const [err, setErr] = useState<string>();
  const save = useClinicMutation((b: Record<string, unknown>) => clinicApi.saveStock(it?.id ?? null, b));
  useEffect(() => { if (it) setF({ name: it.name, unit: it.unit, quantity: String(it.quantity), reorderLevel: String(it.reorderLevel), expiryDate: it.expiryDate ?? "", batch: it.batch }); }, [it]);
  const t = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }) });
  const submit = async () => {
    setErr(undefined);
    try { await save.mutateAsync({ name: f.name, unit: f.unit, reorderLevel: Number(f.reorderLevel || 0), expiryDate: f.expiryDate, batch: f.batch, ...(it ? {} : { quantity: Number(f.quantity || 0) }) }); toast.success("Saved"); onClose(); } catch (e) { setErr(getErrorMessage(e)); }
  };
  return (
    <Modal open onClose={onClose} title={it ? `Edit ${it.name}` : "Add a medicine or supply"} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={save.isPending}>Save</Button></>}>
      <div className="space-y-4">
        {err && <Alert type="error">{err}</Alert>}
        <TextField label="Name" required {...t("name")} placeholder="Paracetamol 500mg" />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Unit" {...t("unit")} placeholder="tablets, ml, plasters" />
          {!it && <TextField label="Quantity in stock" type="number" min="0" {...t("quantity")} />}
          <TextField label="Tell me when it falls to" type="number" min="0" {...t("reorderLevel")} />
          <TextField label="Expires" type="date" {...t("expiryDate")} />
          <TextField label="Batch" {...t("batch")} />
        </div>
      </div>
    </Modal>
  );
}

function AdjustModal({ item, onClose }: { item: StockItem; onClose: () => void }) {
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string>();
  const adjust = useClinicMutation((v: { d: number; r: string }) => clinicApi.adjustStock(item.id, v.d, v.r));
  const submit = async () => {
    setErr(undefined);
    const d = Number(delta);
    if (!d) return setErr("Enter how many were added (+) or taken out (−).");
    if (reason.trim().length < 3) return setErr("Say why, so the count can be explained.");
    try { await adjust.mutateAsync({ d, r: reason.trim() }); toast.success("Stock updated"); onClose(); } catch (e) { setErr(getErrorMessage(e)); }
  };
  return (
    <Modal open onClose={onClose} title={`Adjust ${item.name}`} description={`${item.quantity} ${item.unit} in stock now.`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={adjust.isPending}>Update stock</Button></>}>
      <div className="space-y-4">
        {err && <Alert type="error">{err}</Alert>}
        <TextField label="Change" type="number" step="any" value={delta} onChange={(e) => setDelta(e.target.value)} hint="Positive for a delivery, negative for losses or disposal." />
        <TextField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Delivery from pharmacy" />
      </div>
    </Modal>
  );
}

export function StockTab() {
  const { data, isLoading, isError, error } = useStock();
  const [editing, setEditing] = useState<StockItem | "new" | null>(null);
  const [adjusting, setAdjusting] = useState<StockItem | null>(null);
  return (
    <div className="space-y-4">
      {data && data.alerts.length > 0 && <Alert type="warning" title="Needs attention">{data.alerts.map((a) => (a.kind === "low" ? `${a.name} is low (${a.quantity} ${a.unit})` : `${a.name} ${a.daysLeft! < 0 ? "has expired" : `expires in ${a.daysLeft} days`}`)).join("; ")}</Alert>}
      <div className="flex justify-end"><Button onClick={() => setEditing("new")}><Plus className="h-4 w-4" aria-hidden="true" /> Add a medicine</Button></div>
      {isError ? <Alert type="error">{getErrorMessage(error)}</Alert> : (
        <DataTable<StockItem> loading={isLoading} rows={data?.items ?? []} caption="Clinic stock" emptyMessage="No medicines yet." columns={[
          { key: "n", header: "Medicine", render: (i) => <span>{i.name}{i.batch && <span className="block text-xs text-fg-subtle">Batch {i.batch}</span>}</span> },
          { key: "q", header: "In stock", align: "right", render: (i) => <span className={i.low ? "font-medium text-danger" : ""}>{i.quantity} {i.unit}{i.low && <Badge tone="danger" className="ml-2">Low</Badge>}</span> },
          { key: "e", header: "Expires", render: (i) => (i.expiryDate ? <span className={i.expired ? "text-danger" : ""}>{formatDay(i.expiryDate)}{i.expired && <Badge tone="danger" className="ml-2">Expired</Badge>}</span> : "—") },
          { key: "a", header: <span className="sr-only">Actions</span>, align: "right", render: (i) => <span className="flex justify-end gap-2"><Button size="sm" variant="secondary" onClick={() => setAdjusting(i)} aria-label={`Adjust stock of ${i.name}`}>Adjust</Button><Button size="sm" variant="ghost" onClick={() => setEditing(i)} aria-label={`Edit ${i.name}`}>Edit</Button></span> },
        ]} />
      )}
      {editing && <StockModal item={editing} onClose={() => setEditing(null)} />}
      {adjusting && <AdjustModal item={adjusting} onClose={() => setAdjusting(null)} />}
    </div>
  );
}
