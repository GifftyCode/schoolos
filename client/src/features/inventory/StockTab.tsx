import { useState } from "react";
import { Download, Plus } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { DataTable } from "@/components/ui/DataTable";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { inventoryApi } from "@/api/inventoryApi";
import { downloadFile } from "@/lib/download";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { StockItem } from "@/types/inventory";
import { FormModal, type Field } from "@/components/FormModal";
import { useInventoryMutation, useItem, useItems, useSuppliers } from "./hooks";

const num = (v: string) => (v === "" ? undefined : Number(v));

function ItemForm({ item, onClose }: { item: StockItem | null; onClose: () => void }) {
  const suppliers = useSuppliers();
  const save = useInventoryMutation((b: Record<string, unknown>) => inventoryApi.saveItem(item?.id ?? null, b));
  const fields: Field[] = [
    { name: "name", label: "Name", required: true, placeholder: "Exercise books (80 pages)" },
    { name: "category", label: "Category", placeholder: "Stationery" },
    { name: "unit", label: "Unit", placeholder: "books, boxes, litres" },
    { name: "location", label: "Where it's kept", placeholder: "Main store, shelf B" },
    ...(item ? [] : [{ name: "quantity", label: "Quantity in stock now", type: "number" as const, min: 0 }]),
    { name: "reorderLevel", label: "Tell me when it falls to", type: "number", min: 0 },
    { name: "unitCost", label: "Cost per unit", type: "number", min: 0, step: "0.01" },
    { name: "supplier", label: "Usual supplier", type: "select", options: [{ value: "", label: "None" }, ...(suppliers.data ?? []).filter((s) => s.active).map((s) => ({ value: s.id, label: s.name }))] },
  ];
  return (
    <FormModal title={item ? `Edit ${item.name}` : "Add a stock item"} fields={fields} wide success="Saved" onClose={onClose}
      initial={item ? { name: item.name, category: item.category, unit: item.unit, location: item.location, reorderLevel: String(item.reorderLevel), unitCost: String(item.unitCost || ""), supplier: item.supplier?.id ?? "" } : { unit: "pieces" }}
      onSubmit={(v) => save.mutateAsync({ name: v.name.trim(), category: v.category, unit: v.unit || "pieces", location: v.location, reorderLevel: num(v.reorderLevel) ?? 0, unitCost: num(v.unitCost) ?? 0, supplier: v.supplier || null, ...(item ? {} : { quantity: num(v.quantity) ?? 0 }) })} />
  );
}

function ItemDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, isLoading, isError, error } = useItem(id);
  const suppliers = useSuppliers();
  const [action, setAction] = useState<"receive" | "issue" | "return" | "adjust" | "edit" | null>(null);
  const move = useInventoryMutation((v: { action: "receive" | "issue" | "return" | "adjust"; body: Record<string, unknown> }) => inventoryApi.move(id, v.action, v.body));
  if (isLoading) return <Modal open onClose={onClose} title="Loading…"><Skeleton className="h-40" /></Modal>;
  if (isError || !data) return <Modal open onClose={onClose} title="Item"><Alert type="error">{getErrorMessage(error)}</Alert></Modal>;
  const { item, movements } = data;
  const forms: Record<string, { title: string; fields: Field[]; run: (v: Record<string, string>) => Promise<unknown>; label: string }> = {
    receive: { title: `Receive ${item.name}`, label: "Receive", run: (v) => move.mutateAsync({ action: "receive", body: { quantity: Number(v.quantity), unitCost: num(v.unitCost), supplierId: v.supplier || undefined, reference: v.reference || undefined } }),
      fields: [{ name: "quantity", label: `How many ${item.unit} arrived?`, type: "number", required: true, min: 0, step: "any" }, { name: "unitCost", label: "Cost per unit", type: "number", step: "0.01" }, { name: "supplier", label: "Supplier", type: "select", options: [{ value: "", label: "Not recorded" }, ...(suppliers.data ?? []).map((s) => ({ value: s.id, label: s.name }))] }, { name: "reference", label: "Delivery note or invoice no." }] },
    issue: { title: `Give out ${item.name}`, label: "Give out", run: (v) => move.mutateAsync({ action: "issue", body: { quantity: Number(v.quantity), to: v.to, reason: v.reason || undefined } }),
      fields: [{ name: "quantity", label: `How many ${item.unit}? (${item.quantity} in stock)`, type: "number", required: true, min: 0, step: "any" }, { name: "to", label: "Who or where is it going?", required: true, placeholder: "Year 7 class, Science lab…" }, { name: "reason", label: "Reason (optional)" }] },
    return: { title: `Take back ${item.name}`, label: "Take back", run: (v) => move.mutateAsync({ action: "return", body: { quantity: Number(v.quantity), from: v.from || undefined } }),
      fields: [{ name: "quantity", label: `How many ${item.unit} came back?`, type: "number", required: true, min: 0, step: "any" }, { name: "from", label: "From whom or where" }] },
    adjust: { title: `Correct the count of ${item.name}`, label: "Update count", run: (v) => move.mutateAsync({ action: "adjust", body: { delta: Number(v.delta), reason: v.reason } }),
      fields: [{ name: "delta", label: "Change (+ more, − fewer)", type: "number", required: true, step: "any", hint: `There are ${item.quantity} ${item.unit} on record.` }, { name: "reason", label: "Reason", required: true, placeholder: "Stocktake, damaged, miscount…" }] },
  };
  const f = action && action !== "edit" ? forms[action] : null;
  return (
    <Modal open onClose={onClose} title={item.name} description={`${item.sku}${item.category ? ` · ${item.category}` : ""}${item.location ? ` · ${item.location}` : ""}`} maxWidth="max-w-3xl">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-sunken px-4 py-3">
          <p className="text-sm" role="status"><strong className="font-display text-xl text-fg">{item.quantity}</strong> <span className="text-fg-muted">{item.unit} in stock{item.low && <Badge tone="danger" className="ml-2">Low</Badge>}</span>{item.unitCost > 0 && <span className="ml-3 text-fg-subtle">{formatCurrency(item.value)} at {formatCurrency(item.unitCost)} each</span>}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setAction("receive")}>Receive</Button>
            <Button size="sm" variant="secondary" onClick={() => setAction("issue")}>Give out</Button>
            <Button size="sm" variant="secondary" onClick={() => setAction("return")}>Take back</Button>
            <Button size="sm" variant="ghost" onClick={() => setAction("adjust")}>Correct count</Button>
            <Button size="sm" variant="ghost" onClick={() => setAction("edit")}>Edit</Button>
          </div>
        </div>
        <section aria-labelledby="mv-h" className="space-y-2">
          <h3 id="mv-h" className="font-display text-base font-medium text-fg">Every change</h3>
          <ul className="divide-y divide-line rounded-control border border-line" aria-label="Stock movements">
            {movements.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                <span className="text-fg"><span className={m.delta > 0 ? "font-medium text-success" : "font-medium text-danger"}>{m.delta > 0 ? "+" : ""}{m.delta}</span> <span className="capitalize">{m.type}</span>{m.to && <> to {m.to}</>}{m.reason && <span className="text-fg-muted"> · {m.reason}</span>}{m.reference && <span className="text-fg-muted"> · {m.reference}</span>}<span className="block text-xs text-fg-subtle">{formatDateTime(m.at)} · {m.by}</span></span>
                <span className="text-fg-muted">{m.balanceAfter} left</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      {f && <FormModal key={action} title={f.title} fields={f.fields} submitLabel={f.label} success="Done" onSubmit={f.run} onClose={() => setAction(null)} />}
      {action === "edit" && <ItemForm item={item} onClose={() => setAction(null)} />}
    </Modal>
  );
}

export function StockTab() {
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [low, setLow] = useState(false);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const { data, isLoading, isError, error } = useItems({ q, category, low, page });
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[14rem] flex-1"><TextField label="Search the stores" type="search" value={q} onChange={(e) => reset(setQ)(e.target.value)} placeholder="Name, SKU, category or place" /></div>
        <div className="w-44"><SelectField label="Category" value={category} onChange={(e) => reset(setCategory)(e.target.value)}><option value="">All</option>{data?.categories.map((c) => <option key={c} value={c}>{c}</option>)}</SelectField></div>
        <div className="pb-3"><Checkbox label="Running low" checked={low} onCheckedChange={(c) => reset(setLow)(c === true)} /></div>
        <Button variant="secondary" onClick={() => downloadFile("/inventory/items.csv", undefined, "Stock-list.csv").catch((e) => toast.error(getErrorMessage(e)))}><Download className="h-4 w-4" aria-hidden="true" /> Export</Button>
        <Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" aria-hidden="true" /> Add an item</Button>
      </div>
      {isError ? <Alert type="error">{getErrorMessage(error)}</Alert> : (
        <DataTable<StockItem> loading={isLoading} rows={data?.items ?? []} caption="Stock" emptyMessage={q || category || low ? "Nothing matches." : "No items yet. Add what the school keeps in its stores."} columns={[
          { key: "n", header: "Item", render: (i) => <button type="button" onClick={() => setOpen(i.id)} className="text-left font-medium text-fg hover:underline" aria-label={`Open ${i.name}`}>{i.name}<span className="block text-xs font-normal text-fg-subtle">{i.sku}{i.category ? ` · ${i.category}` : ""}</span></button> },
          { key: "q", header: "In stock", align: "right", render: (i) => <span className={i.low ? "font-medium text-danger" : ""}>{i.quantity} {i.unit}{i.low && <Badge tone="danger" className="ml-2">Low</Badge>}</span> },
          { key: "l", header: "Kept at", render: (i) => i.location || "—" },
          { key: "v", header: "Value", align: "right", render: (i) => (i.value ? formatCurrency(i.value) : "—") },
        ]} />
      )}
      {data && (data.totalPages ?? 1) > 1 && <div className="flex items-center justify-center gap-3"><Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button><span className="text-sm text-fg-muted">Page {page} of {data.totalPages}</span><Button variant="secondary" size="sm" disabled={page >= (data.totalPages ?? 1)} onClick={() => setPage(page + 1)}>Next</Button></div>}
      {open && <ItemDetail id={open} onClose={() => setOpen(null)} />}
      {adding && <ItemForm item={null} onClose={() => setAdding(false)} />}
    </div>
  );
}
