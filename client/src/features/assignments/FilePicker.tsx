import { useId, useRef, useState } from "react";
import { Paperclip, X } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { ACCEPT, MAX_FILES, formatSize, validateFiles } from "./files";

interface FilePickerProps {
  files: File[];
  onChange: (files: File[]) => void;
  /** Files already attached elsewhere that count toward the limit. */
  alreadyAttached?: number;
  label?: string;
  hint?: string;
}

/** Choose files to upload. Checks type, size and count immediately and lists what will be sent. */
export function FilePicker({ files, onChange, alreadyAttached = 0, label = "Attach files", hint }: FilePickerProps) {
  const inputId = useId();
  const ref = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState("");

  const onPick = (picked: FileList | null) => {
    if (!picked) return;
    const next = [...files, ...Array.from(picked)];
    const issue = validateFiles(next, alreadyAttached);
    if (issue) setProblem(issue);
    else { setProblem(""); onChange(next); }
    if (ref.current) ref.current.value = ""; // allow picking the same file again
  };
  const remaining = MAX_FILES - alreadyAttached - files.length;

  return (
    <div>
      <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-fg">{label}</label>
      <input id={inputId} ref={ref} type="file" multiple accept={ACCEPT} className="sr-only" onChange={(e) => onPick(e.target.files)} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="secondary" size="sm" disabled={remaining <= 0} onClick={() => ref.current?.click()}>
          <Paperclip className="h-4 w-4" aria-hidden="true" /> Choose files
        </Button>
        <span className="text-xs text-fg-subtle">{hint ?? `Up to ${MAX_FILES} files, 10 MB each. PDF, photos, Word, Excel, PowerPoint.`}</span>
      </div>
      {problem && <div className="mt-2"><Alert type="error">{problem}</Alert></div>}
      {files.length > 0 && (
        <ul aria-label="Files to upload" className="mt-3 divide-y divide-line rounded-control border border-line">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate text-fg">{f.name} <span className="text-xs text-fg-subtle">· {formatSize(f.size)}</span></span>
              <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${f.name}`} onClick={() => onChange(files.filter((_, j) => j !== i))}>
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
