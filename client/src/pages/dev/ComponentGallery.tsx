import { useState } from "react";
import { Moon, Sun, Plus, Trash2, MoreHorizontal, Users, Search } from "lucide-react";
import {
  Alert, Avatar, Badge, Button, Card, CardContent, CardDescription, CardHeader,
  Checkbox, DataTable, Drawer, DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, EmptyState, Modal, Pagination,
  SelectField, Skeleton, StatusBadge, Switch, Tabs, TextField, Textarea, Tooltip, toast,
} from "@/components/ui";
import { useTheme } from "@/theme/useTheme";

const STATUSES = ["active", "present", "late", "absent", "under_review", "interview_scheduled", "enrolled", "overdue", "paid", "draft"];

const rows = [
  { _id: "1", name: "Adaeze Okafor", cls: "Year 9 Gold", status: "active", fee: "₦ 450,000" },
  { _id: "2", name: "Tunde Bakare", cls: "Year 7 Blue", status: "late", fee: "₦ 380,000" },
  { _id: "3", name: "Zainab Musa", cls: "Year 11 Red", status: "overdue", fee: "₦ 520,000" },
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="font-display text-xl text-fg">{title}</h2>
      {children}
    </section>
  );
}

/** Dev-only visual reference at /design — review every component in both themes. */
export default function ComponentGallery() {
  const { theme, toggle } = useTheme();
  const [modal, setModal] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [tab, setTab] = useState("one");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  return (
    <div className="mx-auto max-w-5xl space-y-12 px-4 py-10 sm:px-6">
      <a href="#main" className="skip-link">Skip to content</a>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-accent-strong">Design system</p>
          <h1 className="font-display text-3xl text-fg">Component gallery</h1>
        </div>
        <Button variant="secondary" onClick={toggle}>
          {theme === "dark" ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
          {theme === "dark" ? "Light mode" : "Dark mode"}
        </Button>
      </header>

      <main id="main" className="space-y-12">
        <Section title="Buttons">
          <div className="flex flex-wrap items-center gap-3">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="accent">Accent</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger"><Trash2 className="h-4 w-4" aria-hidden="true" /> Delete</Button>
            <Button variant="link">Link</Button>
            <Button size="sm">Small</Button>
            <Button size="lg">Large</Button>
            <Button size="icon" variant="secondary" aria-label="Add"><Plus className="h-4 w-4" aria-hidden="true" /></Button>
            <Button loading={loading} onClick={() => { setLoading(true); setTimeout(() => setLoading(false), 1500); }}>
              Save changes
            </Button>
            <Button disabled>Disabled</Button>
          </div>
        </Section>

        <Section title="Form controls">
          <Card>
            <CardContent className="grid gap-5 sm:grid-cols-2">
              <TextField label="Full name" placeholder="Adaeze Okafor" required hint="As it appears on the birth certificate." />
              <TextField label="Email" type="email" defaultValue="not-an-email" error="Enter a valid email address" />
              <SelectField label="Year group" defaultValue="">
                <option value="" disabled>Select…</option>
                <option>Year 7</option><option>Year 8</option><option>Year 9</option>
              </SelectField>
              <TextField label="Disabled" disabled defaultValue="Read only" />
              <Textarea label="Notes" className="sm:col-span-2" placeholder="Anything the school should know…" />
              <Checkbox label="Boarding student" description="Includes hostel and meals." />
              <Switch label="Email notifications" description="Absence and fee reminders." defaultChecked />
            </CardContent>
          </Card>
        </Section>

        <Section title="Feedback">
          <div className="grid gap-3">
            <Alert type="success">Payment recorded. Receipt RCT-0042 generated.</Alert>
            <Alert type="info" title="Term dates">Term 2 begins on 12 January.</Alert>
            <Alert type="warning">3 invoices are due this week.</Alert>
            <Alert type="error">Could not save. Check your connection and try again.</Alert>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => toast.success("Attendance saved")}>Success toast</Button>
            <Button variant="secondary" onClick={() => toast.error("Something went wrong")}>Error toast</Button>
          </div>
        </Section>

        <Section title="Badges & avatars">
          <div className="flex flex-wrap gap-2">{STATUSES.map((s) => <StatusBadge key={s} status={s} />)}</div>
          <div className="flex items-center gap-3">
            <Avatar name="Adaeze Okafor" size="sm" /><Avatar name="Tunde Bakare" /><Avatar name="Zainab Musa" size="lg" />
            <Badge tone="accent">Prefect</Badge><Badge tone="info" dot>New</Badge>
          </div>
        </Section>

        <Section title="Tabs, cards & table">
          <Tabs active={tab} onChange={setTab} tabs={[{ value: "one", label: "Overview" }, { value: "two", label: "Invoices" }, { value: "three", label: "History" }]} />
          <div className="grid gap-4 sm:grid-cols-3">
            {[["Students", "1,284"], ["Attendance today", "96.4%"], ["Outstanding fees", "₦ 18.2M"]].map(([k, v]) => (
              <Card key={k}><CardHeader><CardDescription>{k}</CardDescription></CardHeader><CardContent className="pt-2"><p className="font-display text-3xl tabular-nums text-fg">{v}</p></CardContent></Card>
            ))}
          </div>
          <DataTable
            caption="Students"
            rows={rows}
            columns={[
              { key: "name", header: "Student", render: (r) => <span className="flex items-center gap-3"><Avatar name={r.name} size="sm" />{r.name}</span> },
              { key: "cls", header: "Class" },
              { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status} /> },
              { key: "fee", header: "Fees", align: "right" },
              { key: "actions", header: <span className="sr-only">Actions</span>, align: "right", render: () => (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" aria-label="Row actions"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                  <DropdownMenuContent><DropdownMenuLabel>Actions</DropdownMenuLabel><DropdownMenuItem>View profile</DropdownMenuItem><DropdownMenuItem>Record payment</DropdownMenuItem><DropdownMenuSeparator /><DropdownMenuItem destructive>Withdraw</DropdownMenuItem></DropdownMenuContent>
                </DropdownMenu>
              ) },
            ]}
          />
          <Pagination page={page} totalPages={5} total={48} onPageChange={setPage} />
          <DataTable caption="Loading example" rows={[]} columns={[{ key: "a", header: "Loading" }, { key: "b", header: "State" }]} loading />
          <Card><EmptyState icon={Users} title="No students yet" description="Enrol your first student to see them here." action={<Button><Plus className="h-4 w-4" aria-hidden="true" /> Enrol student</Button>} /></Card>
        </Section>

        <Section title="Overlays & loading">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={() => setModal(true)}>Open modal</Button>
            <Button variant="secondary" onClick={() => setDrawer(true)}>Open drawer</Button>
            <Tooltip content="Search the directory"><Button size="icon" variant="ghost" aria-label="Search"><Search className="h-4 w-4" /></Button></Tooltip>
          </div>
          <div className="space-y-2"><Skeleton className="h-5 w-1/3" /><Skeleton className="h-4 w-2/3" /><Skeleton className="h-4 w-1/2" /></div>
        </Section>
      </main>

      <Modal open={modal} onClose={() => setModal(false)} title="Record payment" description="Enter the amount received."
        footer={<><Button variant="secondary" onClick={() => setModal(false)}>Cancel</Button><Button onClick={() => { setModal(false); toast.success("Payment recorded"); }}>Save payment</Button></>}>
        <div className="space-y-4"><TextField label="Amount (₦)" inputMode="decimal" /><SelectField label="Method"><option>Bank transfer</option><option>Cash</option></SelectField></div>
      </Modal>
      <Drawer open={drawer} onClose={() => setDrawer(false)} title="Filters" description="Narrow the list.">
        <div className="space-y-4"><SelectField label="Class"><option>All</option></SelectField><Checkbox label="Boarders only" /></div>
      </Drawer>
    </div>
  );
}
