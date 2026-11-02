import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { Textarea } from "@/components/ui/Textarea";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { getErrorMessage } from "@/utils/getErrorMessage";

export interface Field {
  name: string;
  label: string;
  type?: "text" | "number" | "date" | "email" | "tel" | "select" | "textarea";
  required?: boolean;
  hint?: string;
  placeholder?: string;
  options?: { value: string; label: string }[];
  min?: number;
  step?: string;
}

interface Props {
  title: string;
  description?: string;
  fields: Field[];
  initial?: Record<string, string>;
  submitLabel?: string;
  success?: string;
  /** Receives the raw string values. Throw (or reject) to show an error and keep the form open. */
  onSubmit: (values: Record<string, string>) => Promise<unknown>;
  onClose: () => void;
  wide?: boolean;
}

/** A small, accessible form in a dialog, used for the many one-step actions in the stores. */
export function FormModal({ title, description, fields, initial = {}, submitLabel = "Save", success, onSubmit, onClose, wide }: Props) {
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((f) => [f.name, initial[f.name] ?? ""])));
  const [error, setError] = useState<string>();
  const [missing, setMissing] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(undefined);
    const gaps = new Set(fields.filter((f) => f.required && !values[f.name]?.trim()).map((f) => f.name));
    setMissing(gaps);
    if (gaps.size) return;
    setBusy(true);
    try { await onSubmit(values); if (success) toast.success(success); onClose(); } catch (e) { setError(getErrorMessage(e)); setBusy(false); }
  };
  const set = (name: string) => ({ value: values[name] ?? "", onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setValues({ ...values, [name]: e.target.value }) });

  return (
    <Modal open onClose={onClose} title={title} description={description} maxWidth={wide ? "max-w-2xl" : "max-w-lg"} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={busy}>{submitLabel}</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className={wide ? "grid gap-4 sm:grid-cols-2" : "space-y-4"} noValidate>
        {error && <div className="sm:col-span-2"><Alert type="error">{error}</Alert></div>}
        {fields.map((f) => {
          const err = missing.has(f.name) ? `${f.label} is required` : undefined;
          if (f.type === "select") return <SelectField key={f.name} label={f.label} required={f.required} error={err} hint={f.hint} {...set(f.name)}>{f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</SelectField>;
          if (f.type === "textarea") return <div key={f.name} className="sm:col-span-2"><Textarea label={f.label} rows={3} required={f.required} error={err} hint={f.hint} {...(set(f.name) as object)} /></div>;
          return <TextField key={f.name} label={f.label} type={f.type ?? "text"} required={f.required} error={err} hint={f.hint} placeholder={f.placeholder} min={f.min} step={f.step} {...set(f.name)} />;
        })}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}
