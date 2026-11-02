import { useState } from "react";
import { Download, Plus } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataTable } from "@/components/ui/DataTable";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { inventoryApi } from "@/api/inventoryApi";
import { downloadFile } from "@/lib/download";
import { formatCurrency, formatDateTime, formatDay } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { AssetItem } from "@/types/inventory";
import { FormModal, type Field } from "@/components/FormModal";
import { useAsset, useAssets, useInventoryMutation, useSuppliers } from "./hooks";

const STATUS: Record<string, { label: string; tone: BadgeTone }> = { in_use: { label: "In use", tone: "success" }, in_store: { label: "In store", tone: "neutral" }, under_repair: { label: "Being repaired", tone: "warning" }, lost: { label: "Lost", tone: "danger" }, disposed: { label: "Disposed", tone: "neutral" } };
const CONDITIONS = ["new", "good", "fair", "poor"].map((c) => ({ value: c, label: c[0]!.toUpperCase() + c.slice(1) }));

function AssetForm({ asset, onClose }: { asset: AssetItem | null; onClose: () => void }) {
  const suppliers = useSuppliers();
  const save = useInventoryMutation((b: Record<string, unknown>) => inventoryApi.saveAsset(asset?.id ?? null, b));
  const fields: Field[] = [
    { name: "name", label: "Name", required: true, placeholder: "Dell Latitude laptop" }, { name: "category", label: "Category", placeholder: "IT, Furniture, Lab…" },
    { name: "serialNumber", label: "Serial number" }, { name: "condition", label: "Condition", type: "select", options: CONDITIONS },
    { name: "location", label: "Where it is" }, { name: "purchaseDate", label: "Bought on", type: "date" },
    { name: "purchasePrice", label: "Price paid", type: "number", min: 0, step: "0.01" }, { name: "warrantyExpiry", label: "Warranty ends", type: "date" },
    { name: "supplier", label: "Supplier", type: "select", options: [{ value: "", label: "None" }, ...(suppliers.data ?? []).map((s) => ({ value: s.id, label: s.name }))] },
  ];
  return (
    <FormModal title={asset ? `Edit ${asset.name}` : "Add an asset"} fields={fields} wide success="Saved" onClose={onClose}
      initial={asset ? { name: asset.name, category: asset.category, serialNumber: asset.serialNumber, condition: asset.condition, location: asset.location, purchaseDate: asset.purchaseDate ?? "", purchasePrice: String(asset.purchasePrice || ""), warrantyExpiry: asset.warrantyExpiry ?? "", supplier: asset.supplier?.id ?? "" } : { condition: "new" }}
      onSubmit={(v) => save.mutateAsync({ name: v.name.trim(), category: v.category, serialNumber: v.serialNumber, condition: v.condition, location: v.location, purchaseDate: v.purchaseDate, purchasePrice: v.purchasePrice ? Number(v.purchasePrice) : 0, warrantyExpiry: v.warrantyExpiry, supplier: v.supplier || null })} />
  );
}

function AssignModal({ asset, onClose }: { asset: AssetItem; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<{ id: string; name: string; role: string }[]>([]);
  const [who, setWho] = useState<{ id: string; name: string } | null>(null);
  const [location, setLocation] = useState(asset.location);
  const [err, setErr] = useState<string>();
  const assign = useInventoryMutation((b: Record<string, unknown>) => inventoryApi.assignAsset(asset.id, b));
  const search = async (v: string) => { setQ(v); setWho(null); setHits(v.trim().length >= 2 ? await inventoryApi.people(v.trim()).catch(() => []) : []); };
  const run = async (body: Record<string, unknown>, ok: string) => { setErr(undefined); try { await assign.mutateAsync(body); toast.success(ok); onClose(); } catch (e) { setErr(getErrorMessage(e)); } };
  return (
    <Modal open onClose={onClose} title={`Give ${asset.name} to someone`} description={asset.assignedTo ? `Currently with ${asset.assignedTo.name}.` : undefined}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button>{asset.assignedTo && <Button variant="secondary" onClick={() => run({ userId: null, location }, "Returned to the store")} loading={assign.isPending}>Return to store</Button>}<Button onClick={() => (who ? run({ userId: who.id, location }, `Given to ${who.name}`) : setErr("Choose who it's going to."))} loading={assign.isPending}>Give</Button></>}>
      <div className="space-y-4">
        {err && <Alert type="error">{err}</Alert>}
        <TextField label="Find a staff member" type="search" value={q} onChange={(e) => search(e.target.value)} placeholder="Name" />
        {who ? <p className="rounded-control bg-sunken px-3 py-2 text-sm" role="status"><strong>{who.name}</strong></p> : hits.length > 0 && <ul className="divide-y divide-line rounded-control border border-line" aria-label="Matching staff">{hits.map((h) => <li key={h.id}><button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-sunken" onClick={() => setWho(h)}>{h.name} <span className="text-xs capitalize text-fg-subtle">{h.role.replace("_", " ")}</span></button></li>)}</ul>}
        <TextField label="Where it will be" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Room 7" />
      </div>
    </Modal>
  );
}

function AssetDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, isLoading, isError, error } = useAsset(id);
  const [action, setAction] = useState<"assign" | "status" | "maintenance" | "edit" | null>(null);
  const status = useInventoryMutation((b: Record<string, unknown>) => inventoryApi.assetStatus(id, b));
  const maint = useInventoryMutation((b: Record<string, unknown>) => inventoryApi.maintenance(id, b));
  if (isLoading) return <Modal open onClose={onClose} title="Loading…"><Skeleton className="h-40" /></Modal>;
  if (isError || !data) return <Modal open onClose={onClose} title="Asset"><Alert type="error">{getErrorMessage(error)}</Alert></Modal>;
  const a = data.asset;
  const done = a.status === "disposed" || a.status === "lost";
  return (
    <Modal open onClose={onClose} title={a.name} description={`${a.tag}${a.serialNumber ? ` · serial ${a.serialNumber}` : ""}`} maxWidth="max-w-3xl">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-sunken px-4 py-3">
          <p className="text-sm" role="status"><Badge tone={STATUS[a.status]!.tone} dot>{STATUS[a.status]!.label}</Badge>{a.assignedTo && <span className="ml-2 text-fg">with <strong>{a.assignedTo.name}</strong></span>}{a.location && <span className="ml-2 text-fg-muted">· {a.location}</span>}</p>
          <div className="flex flex-wrap gap-2">
            {!done && <Button size="sm" onClick={() => setAction("assign")}>Give / return</Button>}
            <Button size="sm" variant="secondary" onClick={() => setAction("maintenance")}>Log maintenance</Button>
            {a.status !== "disposed" && <Button size="sm" variant="secondary" onClick={() => setAction("status")}>Change status</Button>}
            <Button size="sm" variant="ghost" onClick={() => setAction("edit")}>Edit</Button>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
          {[["Condition", a.condition], ["Category", a.category], ["Bought", a.purchaseDate ? formatDay(a.purchaseDate) : ""], ["Price", a.purchasePrice ? formatCurrency(a.purchasePrice) : ""], ["Warranty ends", a.warrantyExpiry ? formatDay(a.warrantyExpiry) : ""], ["Supplier", a.supplier?.name ?? ""]].filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-xs text-fg-subtle">{k}</dt><dd className="font-medium capitalize text-fg">{v}</dd></div>)}
        </dl>
        <section aria-labelledby="hist-h" className="space-y-2">
          <h3 id="hist-h" className="font-display text-base font-medium text-fg">History</h3>
          <ul className="divide-y divide-line rounded-control border border-line" aria-label="Asset history">{a.history?.map((h, i) => <li key={i} className="px-3 py-2 text-sm"><span className="text-fg">{h.note}{h.cost ? ` (${formatCurrency(h.cost)})` : ""}</span><span className="block text-xs text-fg-subtle">{formatDateTime(h.at)}</span></li>)}</ul>
        </section>
      </div>
      {action === "assign" && <AssignModal asset={a} onClose={() => setAction(null)} />}
      {action === "edit" && <AssetForm asset={a} onClose={() => setAction(null)} />}
      {action === "maintenance" && <FormModal title={`Log maintenance for ${a.name}`} submitLabel="Record" success="Recorded" onClose={() => setAction(null)}
        fields={[{ name: "note", label: "What was done?", required: true }, { name: "cost", label: "Cost", type: "number", min: 0, step: "0.01" }]} onSubmit={(v) => maint.mutateAsync({ note: v.note, cost: v.cost ? Number(v.cost) : undefined })} />}
      {action === "status" && <FormModal title={`Change status of ${a.name}`} submitLabel="Update" success="Updated" onClose={() => setAction(null)}
        fields={[{ name: "status", label: "New status", type: "select", required: true, options: [{ value: "", label: "Choose…" }, ...["in_store", "in_use", "under_repair", "lost", "disposed"].filter((s) => s !== a.status).map((s) => ({ value: s, label: STATUS[s]!.label }))] }, { name: "note", label: "Why?", required: true, placeholder: "Cracked screen, beyond repair…" }]}
        onSubmit={(v) => status.mutateAsync({ status: v.status, note: v.note })} />}
    </Modal>
  );
}

export function AssetsTab() {
  const [q, setQ] = useState("");
  const [statusF, setStatusF] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const { data, isLoading, isError, error } = useAssets({ q, status: statusF, page });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[14rem] flex-1"><TextField label="Search assets" type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Name, tag, serial number or place" /></div>
        <div className="w-44"><SelectField label="Status" value={statusF} onChange={(e) => { setStatusF(e.target.value); setPage(1); }}><option value="">All</option>{Object.entries(STATUS).map(([v, s]) => <option key={v} value={v}>{s.label}</option>)}</SelectField></div>
        <Button variant="secondary" onClick={() => downloadFile("/inventory/assets.csv", undefined, "Asset-register.csv").catch((e) => toast.error(getErrorMessage(e)))}><Download className="h-4 w-4" aria-hidden="true" /> Export</Button>
        <Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" aria-hidden="true" /> Add an asset</Button>
      </div>
      {isError ? <Alert type="error">{getErrorMessage(error)}</Alert> : (
        <DataTable<AssetItem> loading={isLoading} rows={data?.items ?? []} caption="Assets" emptyMessage={q || statusF ? "Nothing matches." : "No assets yet. Add the things the school owns that are worth tracking."} columns={[
          { key: "n", header: "Asset", render: (a) => <button type="button" onClick={() => setOpen(a.id)} className="text-left font-medium text-fg hover:underline" aria-label={`Open ${a.name}`}>{a.name}<span className="block font-mono text-xs font-normal text-fg-subtle">{a.tag}</span></button> },
          { key: "s", header: "Status", render: (a) => <Badge tone={STATUS[a.status]!.tone} dot>{STATUS[a.status]!.label}</Badge> },
          { key: "w", header: "With / where", render: (a) => a.assignedTo?.name ?? (a.location || "—") },
          { key: "p", header: "Price", align: "right", render: (a) => (a.purchasePrice ? formatCurrency(a.purchasePrice) : "—") },
        ]} />
      )}
      {data && (data.totalPages ?? 1) > 1 && <div className="flex items-center justify-center gap-3"><Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button><span className="text-sm text-fg-muted">Page {page} of {data.totalPages}</span><Button variant="secondary" size="sm" disabled={page >= (data.totalPages ?? 1)} onClick={() => setPage(page + 1)}>Next</Button></div>}
      {open && <AssetDetail id={open} onClose={() => setOpen(null)} />}
      {adding && <AssetForm asset={null} onClose={() => setAdding(false)} />}
    </div>
  );
}
