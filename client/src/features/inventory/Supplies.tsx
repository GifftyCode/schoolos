import { useState } from "react";
import { Minus, Plus, Search } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { inventoryApi } from "@/api/inventoryApi";
import { formatDateTime } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { CatalogueItem } from "@/types/inventory";
import { useCatalogue, useInventoryMutation, useRequisitions } from "./hooks";
import { REQ_LABEL, REQ_TONE } from "./RequestsTab";

const AVAIL: Record<string, { label: string; tone: BadgeTone }> = { in_stock: { label: "In stock", tone: "success" }, low: { label: "Running low", tone: "warning" }, out: { label: "Out of stock", tone: "danger" } };

/** For any member of staff: ask the stores for what you need, and see how your requests are getting on. */
export function Supplies() {
  const [q, setQ] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [purpose, setPurpose] = useState("");
  const [err, setErr] = useState<string>();
  const catalogue = useCatalogue(q);
  const mine = useRequisitions("mine");
  const send = useInventoryMutation((b: Parameters<typeof inventoryApi.request>[0]) => inventoryApi.request(b));
  const cancel = useInventoryMutation((id: string) => inventoryApi.cancelRequest(id));
  const names = new Map((catalogue.data ?? []).map((i) => [i.id, i]));
  const lines = Object.entries(cart).filter(([, n]) => n > 0);
  const bump = (i: CatalogueItem, d: number) => setCart({ ...cart, [i.id]: Math.max(0, (cart[i.id] ?? 0) + d) });

  const submit = async () => {
    setErr(undefined);
    try { await send.mutateAsync({ items: lines.map(([itemId, quantity]) => ({ itemId, quantity })), purpose: purpose.trim() || undefined }); toast.success("Request sent to the stores"); setCart({}); setPurpose(""); } catch (e) { setErr(getErrorMessage(e)); }
  };

  return (
    <div className="space-y-10">
      <section aria-labelledby="ask-h" className="space-y-4">
        <h2 id="ask-h" className="font-display text-lg font-medium text-fg">Ask for supplies</h2>
        <TextField label="Search what the stores keep" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chalk, markers, exercise books…" />
        {catalogue.isLoading ? <Skeleton className="h-32" /> : catalogue.isError ? <Alert type="error">{getErrorMessage(catalogue.error)}</Alert> : catalogue.data && catalogue.data.length > 0 ? (
          <Card className="p-0"><ul className="divide-y divide-line" aria-label="Available supplies">{catalogue.data.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <span><span className="block font-medium text-fg">{i.name}</span><span className="block text-xs text-fg-subtle">{i.category}{i.category ? " · " : ""}{i.unit}</span></span>
              <span className="flex items-center gap-3">
                <Badge tone={AVAIL[i.availability]!.tone} dot>{AVAIL[i.availability]!.label}</Badge>
                <span className="flex items-center gap-1.5">
                  <Button size="icon" variant="secondary" disabled={!(cart[i.id] > 0)} onClick={() => bump(i, -1)} aria-label={`Fewer ${i.name}`}><Minus className="h-3.5 w-3.5" aria-hidden="true" /></Button>
                  <span className="w-8 text-center text-sm font-medium text-fg" aria-label={`${cart[i.id] ?? 0} ${i.name} requested`}>{cart[i.id] ?? 0}</span>
                  <Button size="icon" variant="secondary" onClick={() => bump(i, 1)} aria-label={`More ${i.name}`}><Plus className="h-3.5 w-3.5" aria-hidden="true" /></Button>
                </span>
              </span>
            </li>
          ))}</ul></Card>
        ) : <EmptyState icon={Search} headingLevel={2} title="Nothing matches" description="Try another word, or ask the storekeeper." />}
        {lines.length > 0 && (
          <Card><div className="space-y-3 p-5">
            <h3 className="font-display text-base font-medium text-fg">Your request</h3>
            <ul className="text-sm text-fg-muted" aria-label="Items you're asking for">{lines.map(([id, n]) => <li key={id}>{n} {names.get(id)?.unit} {names.get(id)?.name}</li>)}</ul>
            {err && <Alert type="error">{err}</Alert>}
            <TextField label="What's it for? (optional)" value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="Year 7 term start" />
            <Button onClick={submit} loading={send.isPending}>Send request</Button>
          </div></Card>
        )}
      </section>

      <section aria-labelledby="mine-h" className="space-y-3">
        <h2 id="mine-h" className="font-display text-lg font-medium text-fg">Your requests</h2>
        {mine.isLoading ? <Skeleton className="h-24" /> : mine.data && mine.data.items.length > 0 ? (
          <Card className="p-0"><ul className="divide-y divide-line" aria-label="Your requests">{mine.data.items.map((r) => (
            <li key={r.id} className="space-y-1 p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-fg-subtle">{formatDateTime(r.createdAt)}{r.purpose ? ` · ${r.purpose}` : ""}</span><Badge tone={REQ_TONE[r.status]} dot>{REQ_LABEL[r.status]}</Badge></div>
              <ul className="text-fg">{r.items.map((l) => <li key={l.itemId}>{l.quantity} {l.unit} {l.name}{r.status === "issued" && l.issued < l.quantity ? ` (got ${l.issued})` : ""}</li>)}</ul>
              {r.note && <p className="text-xs text-fg-muted">{r.note}</p>}
              {r.status === "pending" && <Button size="sm" variant="ghost" onClick={() => { if (window.confirm("Cancel this request?")) void cancel.mutateAsync(r.id).then(() => toast.success("Cancelled")).catch((e) => toast.error(getErrorMessage(e))); }}>Cancel request</Button>}
            </li>
          ))}</ul></Card>
        ) : <p className="text-sm text-fg-muted">You haven&apos;t asked for anything yet.</p>}
      </section>
    </div>
  );
}
