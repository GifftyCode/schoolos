export type ImportKind = "students" | "staff";
export interface ImportRow { line: number; name: string; status: "ok" | "warning" | "error"; errors: string[]; warnings: string[] }
export interface ImportPreview { rows: ImportRow[]; total: number; ready: number; withWarnings: number; withErrors: number; maxRows: number; columnsFound: number }
export interface ImportCredential { role: string; email: string; tempPassword?: string; invited?: boolean; forName: string; forId: string }
export interface ImportResult {
  created: { line: number; name: string; id: string }[];
  skipped: { line: number; name: string; reasons: string[] }[];
  failed: { line: number; name: string; reason: string }[];
  credentials: ImportCredential[];
}
/** One batch of a bigger import: carry on from `nextOffset` until it is null. */
export interface ImportBatch extends ImportResult { total: number; nextOffset: number | null }
