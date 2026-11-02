import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataTable } from "@/components/ui/DataTable";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { transportApi } from "@/api/transportApi";
import { formatDay } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { CrewItem, VehicleItem } from "@/types/transport";
import { useCompliance, useCrew, useTransportMutation, useVehicles } from "./hooks";

const STATUS_TONE: Record<string, BadgeTone> = { active: "success", maintenance: "warning", retired: "neutral", inactive: "neutral" };
const when = (d: string | null) => (d ? formatDay(d) : "—");

function VehicleModal({ vehicle, onClose }: { vehicle: VehicleItem | "new"; onClose: () => void }) {
  const v = vehicle === "new" ? null : vehicle;
  const [f, setF] = useState({ registration: "", name: "", type: "bus", make: "", capacity: "", status: "active", insuranceExpiry: "", roadworthinessExpiry: "", lastServiceDate: "", nextServiceDue: "", notes: "" });
  const [err, setErr] = useState<string>();
  const save = useTransportMutation((b: Record<string, unknown>) => transportApi.saveVehicle(v?.id ?? null, b));
  useEffect(() => { if (v) setF({ registration: v.registration, name: v.name, type: v.type, make: v.make, capacity: String(v.capacity), status: v.status, insuranceExpiry: v.insuranceExpiry ?? "", roadworthinessExpiry: v.roadworthinessExpiry ?? "", lastServiceDate: v.lastServiceDate ?? "", nextServiceDue: v.nextServiceDue ?? "", notes: v.notes }); }, [v]);
  const t = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value }) });
  const submit = async () => {
    setErr(undefined);
    try { await save.mutateAsync({ ...f, capacity: Number(f.capacity) }); toast.success("Saved"); onClose(); } catch (e) { setErr(getErrorMessage(e)); }
  };
  return (
    <Modal open onClose={onClose} title={v ? `Edit ${v.registration}` : "Add a vehicle"} maxWidth="max-w-2xl" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={save.isPending}>Save</Button></>}>
      <div className="space-y-4">
        {err && <Alert type="error">{err}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Plate number" required {...t("registration")} />
          <TextField label="Name" placeholder="Bus 1" {...t("name")} />
          <SelectField label="Type" {...t("type")}>{["bus", "minibus", "van", "car"].map((x) => <option key={x} value={x}>{x[0]!.toUpperCase() + x.slice(1)}</option>)}</SelectField>
          <TextField label="Make and model" {...t("make")} />
          <TextField label="Seats for children" type="number" min="1" required {...t("capacity")} />
          <SelectField label="Status" {...t("status")}><option value="active">In service</option><option value="maintenance">In maintenance</option><option value="retired">Retired</option></SelectField>
          <TextField label="Insurance expires" type="date" {...t("insuranceExpiry")} />
          <TextField label="Roadworthiness expires" type="date" {...t("roadworthinessExpiry")} />
          <TextField label="Last serviced" type="date" {...t("lastServiceDate")} />
          <TextField label="Next service due" type="date" {...t("nextServiceDue")} />
        </div>
      </div>
    </Modal>
  );
}

export function VehiclesTab() {
  const { data, isLoading, isError, error } = useVehicles();
  const [editing, setEditing] = useState<VehicleItem | "new" | null>(null);
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Button onClick={() => setEditing("new")}><Plus className="h-4 w-4" aria-hidden="true" /> Add a vehicle</Button></div>
      {isError ? <Alert type="error">{getErrorMessage(error)}</Alert> : (
        <DataTable<VehicleItem> loading={isLoading} rows={data ?? []} caption="Vehicles" emptyMessage="No vehicles yet." columns={[
          { key: "v", header: "Vehicle", render: (v) => <span><span className="font-mono">{v.registration}</span>{v.name && <span className="block text-xs text-fg-subtle">{v.name}</span>}</span> },
          { key: "cap", header: "Seats", align: "right", render: (v) => v.capacity },
          { key: "st", header: "Status", render: (v) => <Badge tone={STATUS_TONE[v.status]} dot>{{ active: "In service", maintenance: "Maintenance", retired: "Retired" }[v.status]}</Badge> },
          { key: "ins", header: "Insurance", render: (v) => when(v.insuranceExpiry) },
          { key: "rw", header: "Roadworthy", render: (v) => when(v.roadworthinessExpiry) },
          { key: "act", header: <span className="sr-only">Actions</span>, align: "right", render: (v) => <Button size="sm" variant="secondary" onClick={() => setEditing(v)} aria-label={`Edit ${v.registration}`}>Edit</Button> },
        ]} />
      )}
      {editing && <VehicleModal vehicle={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function CrewModal({ person, onClose }: { person: CrewItem | "new"; onClose: () => void }) {
  const p = person === "new" ? null : person;
  const [f, setF] = useState({ name: "", kind: "driver", phone: "", licenceNumber: "", licenceExpiry: "", status: "active" });
  const [err, setErr] = useState<string>();
  const save = useTransportMutation((b: Record<string, unknown>) => transportApi.saveCrew(p?.id ?? null, b));
  useEffect(() => { if (p) setF({ name: p.name, kind: p.kind, phone: p.phone, licenceNumber: p.licenceNumber, licenceExpiry: p.licenceExpiry ?? "", status: p.status }); }, [p]);
  const t = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value }) });
  const submit = async () => { setErr(undefined); try { await save.mutateAsync(f); toast.success("Saved"); onClose(); } catch (e) { setErr(getErrorMessage(e)); } };
  return (
    <Modal open onClose={onClose} title={p ? `Edit ${p.name}` : "Add a driver or minder"} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={save.isPending}>Save</Button></>}>
      <div className="space-y-4">
        {err && <Alert type="error">{err}</Alert>}
        <TextField label="Name" required {...t("name")} />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Role" {...t("kind")}><option value="driver">Driver</option><option value="minder">Minder (looks after the children)</option></SelectField>
          <TextField label="Phone" type="tel" required {...t("phone")} />
          {f.kind === "driver" && <><TextField label="Licence number" {...t("licenceNumber")} /><TextField label="Licence expires" type="date" {...t("licenceExpiry")} /></>}
          <SelectField label="Status" {...t("status")}><option value="active">Working</option><option value="inactive">No longer working</option></SelectField>
        </div>
      </div>
    </Modal>
  );
}

export function PeopleTab() {
  const { data, isLoading, isError, error } = useCrew();
  const [editing, setEditing] = useState<CrewItem | "new" | null>(null);
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Button onClick={() => setEditing("new")}><Plus className="h-4 w-4" aria-hidden="true" /> Add a driver or minder</Button></div>
      {isError ? <Alert type="error">{getErrorMessage(error)}</Alert> : (
        <DataTable<CrewItem> loading={isLoading} rows={data ?? []} caption="Drivers and minders" emptyMessage="No drivers or minders yet." columns={[
          { key: "n", header: "Name", render: (p) => <span>{p.name}<span className="block text-xs capitalize text-fg-subtle">{p.kind}</span></span> },
          { key: "ph", header: "Phone", render: (p) => <a className="text-accent-strong hover:underline" href={`tel:${p.phone.replace(/\s+/g, "")}`}>{p.phone}</a> },
          { key: "lic", header: "Licence expires", render: (p) => (p.kind === "driver" ? when(p.licenceExpiry) : "—") },
          { key: "st", header: "Status", render: (p) => <Badge tone={STATUS_TONE[p.status]} dot>{p.status === "active" ? "Working" : "Left"}</Badge> },
          { key: "act", header: <span className="sr-only">Actions</span>, align: "right", render: (p) => <Button size="sm" variant="secondary" onClick={() => setEditing(p)} aria-label={`Edit ${p.name}`}>Edit</Button> },
        ]} />
      )}
      {editing && <CrewModal person={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

export function ComplianceTab() {
  const { data, isLoading, isError, error } = useCompliance();
  if (isError) return <Alert type="error">{getErrorMessage(error)}</Alert>;
  return (
    <DataTable<NonNullable<typeof data>[number]> loading={isLoading} rows={data ?? []} caption="Documents expiring soon" emptyMessage="Nothing expires in the next 60 days." columns={[
      { key: "w", header: "What", render: (i) => <span>{i.what}<span className="block text-xs text-fg-subtle">{i.label}</span></span> },
      { key: "d", header: "Date", render: (i) => formatDay(i.date) },
      { key: "l", header: "", render: (i) => <Badge tone={i.daysLeft < 0 ? "danger" : i.daysLeft <= 7 ? "warning" : "neutral"} dot>{i.daysLeft < 0 ? `Expired ${-i.daysLeft} days ago` : i.daysLeft === 0 ? "Expires today" : `In ${i.daysLeft} days`}</Badge> },
    ]} />
  );
}
