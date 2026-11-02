import { useState } from "react";
import { Plus } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataTable } from "@/components/ui/DataTable";
import { inventoryApi } from "@/api/inventoryApi";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { Supplier } from "@/types/inventory";
import { FormModal } from "@/components/FormModal";
import { useInventoryMutation, useSuppliers } from "./hooks";

export function SuppliersTab() {
  const { data, isLoading, isError, error } = useSuppliers();
  const [editing, setEditing] = useState<Supplier | "new" | null>(null);
  const s = editing === "new" ? null : editing;
  const save = useInventoryMutation((b: Record<string, unknown>) => inventoryApi.saveSupplier(s?.id ?? null, b));
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Button onClick={() => setEditing("new")}><Plus className="h-4 w-4" aria-hidden="true" /> Add a supplier</Button></div>
      {isError ? <Alert type="error">{getErrorMessage(error)}</Alert> : (
        <DataTable<Supplier> loading={isLoading} rows={data ?? []} caption="Suppliers" emptyMessage="No suppliers yet." columns={[
          { key: "n", header: "Supplier", render: (x) => <span>{x.name}{x.contactName && <span className="block text-xs text-fg-subtle">{x.contactName}</span>}</span> },
          { key: "p", header: "Contact", render: (x) => <span>{x.phone && <a href={`tel:${x.phone.replace(/\s+/g, "")}`} className="text-accent-strong hover:underline">{x.phone}</a>}{x.email && <span className="block text-xs text-fg-subtle">{x.email}</span>}</span> },
          { key: "a", header: "", render: (x) => (x.active ? null : <Badge tone="neutral">Not in use</Badge>) },
          { key: "e", header: <span className="sr-only">Actions</span>, align: "right", render: (x) => <Button size="sm" variant="secondary" onClick={() => setEditing(x)} aria-label={`Edit ${x.name}`}>Edit</Button> },
        ]} />
      )}
      {editing && (
        <FormModal title={s ? `Edit ${s.name}` : "Add a supplier"} success="Saved" wide onClose={() => setEditing(null)}
          fields={[{ name: "name", label: "Name", required: true }, { name: "contactName", label: "Contact person" }, { name: "phone", label: "Phone", type: "tel" }, { name: "email", label: "Email", type: "email" }, { name: "address", label: "Address" }, ...(s ? [{ name: "active", label: "In use", type: "select" as const, options: [{ value: "true", label: "Yes" }, { value: "false", label: "No longer used" }] }] : [])]}
          initial={s ? { name: s.name, contactName: s.contactName, phone: s.phone, email: s.email, address: s.address, active: String(s.active) } : {}}
          onSubmit={(v) => save.mutateAsync({ name: v.name.trim(), contactName: v.contactName, phone: v.phone, email: v.email, address: v.address, ...(s ? { active: v.active !== "false" } : {}) })} />
      )}
    </div>
  );
}
