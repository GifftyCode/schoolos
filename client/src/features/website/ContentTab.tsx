import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { Textarea } from "@/components/ui/Textarea";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { websiteApi } from "@/api/websiteApi";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { Figure, SiteContent, SiteContentResponse, Titled } from "@/types/website";
import { useSiteContent, useWebsiteMutation } from "./hooks";

/** Editable copy of the site's text. Empty fields fall back to the defaults, which are shown as placeholders. */
type Draft = SiteContent;

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (<Card><CardContent className="space-y-4"><div><h2 className="font-display text-lg font-medium text-fg">{title}</h2>{hint && <p className="text-sm text-fg-muted">{hint}</p>}</div>{children}</CardContent></Card>);
}

function Rows<T extends Record<string, string>>({ label, rows, onChange, fields, max, blank }: { label: string; rows: T[]; onChange: (r: T[]) => void; fields: { key: keyof T & string; label: string; long?: boolean }[]; max: number; blank: T }) {
  const set = (i: number, k: string, v: string) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <div className="space-y-3">
      {rows.map((r, i) => (
        <div key={i} className="grid gap-3 rounded-control border border-line p-3 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
          {fields.map((f) => <TextField key={f.key} label={`${label} ${i + 1}: ${f.label}`} value={r[f.key] ?? ""} onChange={(e) => set(i, f.key, e.target.value)} />)}
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label={`Remove ${label.toLowerCase()} ${i + 1}`}><Trash2 className="h-4 w-4" aria-hidden="true" /></Button>
        </div>
      ))}
      {rows.length < max && <Button type="button" variant="secondary" size="sm" onClick={() => onChange([...rows, { ...blank }])}><Plus className="h-4 w-4" aria-hidden="true" /> Add {label.toLowerCase()}</Button>}
    </div>
  );
}

function Editor({ data }: { data: SiteContentResponse }) {
  // Start from what the site currently shows, so the editor sees real words, not blanks.
  const [d, setD] = useState<Draft>(() => structuredClone(data.effective));
  const save = useWebsiteMutation((body: Partial<SiteContent>) => websiteApi.saveContent(body));
  const patch = <K extends keyof Draft>(k: K, v: Partial<Draft[K]>) => setD((p) => ({ ...p, [k]: { ...(p[k] as object), ...v } }));
  const lines = (v: string) => v.split("\n").map((x) => x.trim()).filter(Boolean);

  const submit = () => {
    const clean = <T extends Titled | Figure>(rows: T[]) => rows.filter((r) => Object.values(r).some((v) => String(v).trim()));
    save.mutate({
      hero: d.hero, stats: clean(d.stats), about: { story: d.about.story, values: clean(d.about.values) }, programmes: clean(d.programmes),
      admissions: { intro: d.admissions.intro, steps: clean(d.admissions.steps), requirements: d.admissions.requirements.filter(Boolean) }, contact: d.contact, social: d.social, seo: d.seo,
    }, { onSuccess: () => toast.success("Website updated. Changes show within a couple of minutes."), onError: (e) => toast.error(getErrorMessage(e)) });
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-5" noValidate>
      <Section title="Front page" hint="The first thing visitors read.">
        <TextField label="Small line above the headline" value={d.hero.eyebrow} onChange={(e) => patch("hero", { eyebrow: e.target.value })} maxLength={80} />
        <TextField label="Headline" value={d.hero.headline} onChange={(e) => patch("hero", { headline: e.target.value })} maxLength={120} />
        <Textarea label="Introduction" rows={3} value={d.hero.subline} onChange={(e) => patch("hero", { subline: e.target.value })} maxLength={300} />
      </Section>
      <Section title="At a glance" hint="Up to four short facts shown under the headline.">
        <Rows label="Fact" rows={d.stats as unknown as Record<string, string>[]} onChange={(r) => setD({ ...d, stats: r as unknown as Figure[] })} fields={[{ key: "value", label: "Big text" }, { key: "label", label: "Caption" }]} max={4} blank={{ value: "", label: "" }} />
      </Section>
      <Section title="Programmes" hint="Up to eight cards on the front page.">
        <Rows label="Programme" rows={d.programmes as unknown as Record<string, string>[]} onChange={(r) => setD({ ...d, programmes: r as unknown as Titled[] })} fields={[{ key: "title", label: "Name" }, { key: "text", label: "Description" }]} max={8} blank={{ title: "", text: "" }} />
      </Section>
      <Section title="About us" hint="Leave a blank line between paragraphs. Use **bold**, *italic* and lines starting with - for lists.">
        <Textarea label="Our story" rows={7} value={d.about.story} onChange={(e) => patch("about", { story: e.target.value })} maxLength={4000} />
        <Rows label="Value" rows={d.about.values as unknown as Record<string, string>[]} onChange={(r) => patch("about", { values: r as unknown as Titled[] })} fields={[{ key: "title", label: "Title" }, { key: "text", label: "Description" }]} max={6} blank={{ title: "", text: "" }} />
      </Section>
      <Section title="Admissions" hint="What families read before they apply.">
        <Textarea label="Introduction" rows={4} value={d.admissions.intro} onChange={(e) => patch("admissions", { intro: e.target.value })} maxLength={3000} />
        <Rows label="Step" rows={d.admissions.steps as unknown as Record<string, string>[]} onChange={(r) => patch("admissions", { steps: r as unknown as Titled[] })} fields={[{ key: "title", label: "Step" }, { key: "text", label: "Description" }]} max={8} blank={{ title: "", text: "" }} />
        <Textarea label="What families need to bring" hint="One item per line." rows={5} value={d.admissions.requirements.join("\n")} onChange={(e) => patch("admissions", { requirements: e.target.value.split("\n") })} onBlur={() => patch("admissions", { requirements: lines(d.admissions.requirements.join("\n")) })} />
      </Section>
      <Section title="Contact details">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Address" value={d.contact.address} onChange={(e) => patch("contact", { address: e.target.value })} />
          <TextField label="Phone" type="tel" value={d.contact.phone} onChange={(e) => patch("contact", { phone: e.target.value })} />
          <TextField label="Email" type="email" value={d.contact.email} onChange={(e) => patch("contact", { email: e.target.value })} />
          <TextField label="Opening hours" value={d.contact.hours} onChange={(e) => patch("contact", { hours: e.target.value })} />
        </div>
      </Section>
      <Section title="Social media" hint="Full links starting with https://. Leave blank to hide.">
        <div className="grid gap-4 sm:grid-cols-2">
          {(["facebook", "instagram", "x", "youtube"] as const).map((k) => <TextField key={k} label={k === "x" ? "X (Twitter)" : k[0]!.toUpperCase() + k.slice(1)} type="url" value={d.social[k]} onChange={(e) => patch("social", { [k]: e.target.value })} placeholder="https://" />)}
        </div>
      </Section>
      <Section title="Search results" hint="What Google shows. Keep the title under 70 characters and the description under 170.">
        <TextField label="Page title" value={d.seo.title} onChange={(e) => patch("seo", { title: e.target.value })} maxLength={70} hint={`${d.seo.title.length}/70`} />
        <Textarea label="Description" rows={3} value={d.seo.description} onChange={(e) => patch("seo", { description: e.target.value })} maxLength={170} hint={`${d.seo.description.length}/170`} />
      </Section>
      <div className="sticky bottom-4 flex justify-end"><Button type="submit" size="lg" loading={save.isPending} className="shadow-lift">Save changes</Button></div>
    </form>
  );
}

export function ContentTab() {
  const q = useSiteContent();
  if (q.isLoading) return <Skeleton className="h-64 w-full" />;
  if (q.isError || !q.data) return <Alert type="error">{getErrorMessage(q.error)}</Alert>;
  return <Editor data={q.data} />;
}
