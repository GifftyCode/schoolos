import { useState } from "react";
import { FileDown, FileText, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/toast";
import { downloadFile } from "@/lib/download";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { formatSize, type FileMeta } from "./files";

interface FileListProps {
  files: FileMeta[];
  /** API path of a file: called with the file id. */
  pathFor: (fileId: string) => string;
  onRemove?: (file: FileMeta) => void;
  label?: string;
}

/** Files with a download button each (and optional remove). Downloads go through the authenticated API. */
export function FileList({ files, pathFor, onRemove, label = "Attached files" }: FileListProps) {
  const [busy, setBusy] = useState<string | null>(null);
  if (files.length === 0) return null;

  const download = async (f: FileMeta) => {
    setBusy(f._id);
    try { await downloadFile(pathFor(f._id), undefined, f.fileName); }
    catch (err) { toast.error(getErrorMessage(err)); }
    finally { setBusy(null); }
  };

  return (
    <ul aria-label={label} className="divide-y divide-line rounded-control border border-line">
      {files.map((f) => (
        <li key={f._id} className="flex items-center gap-3 px-3 py-2">
          <FileText className="h-4 w-4 shrink-0 text-fg-subtle" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate text-sm text-fg" title={f.fileName}>
            {f.fileName} {f.size ? <span className="text-xs text-fg-subtle">· {formatSize(f.size)}</span> : null}
          </span>
          <Button type="button" size="sm" variant="secondary" onClick={() => download(f)} loading={busy === f._id} aria-label={`Download ${f.fileName}`}>
            <FileDown className="h-4 w-4" aria-hidden="true" />
          </Button>
          {onRemove && (
            <Button type="button" size="icon" variant="ghost" onClick={() => onRemove(f)} aria-label={`Remove ${f.fileName}`}>
              <Trash2 className="h-4 w-4 text-danger" aria-hidden="true" />
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}
