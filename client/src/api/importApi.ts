import { api } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { ImportBatch, ImportKind, ImportPreview } from "@/types/import";
import { downloadFile } from "@/lib/download";

const form = (file: File, offset?: number) => { const f = new FormData(); if (offset !== undefined) f.append("offset", String(offset)); f.append("file", file); return f; };

export const importApi = {
  template: (kind: ImportKind) => downloadFile(`/import/${kind}/template.csv`, undefined, `${kind}-import-template.csv`),
  preview: (kind: ImportKind, file: File) => api.post<ApiResponse<ImportPreview>>(`/import/${kind}/preview`, form(file)).then((r) => r.data.data),
  /** Saves one batch, starting at row `offset`. */
  commit: (kind: ImportKind, file: File, offset = 0) => api.post<ApiResponse<ImportBatch>>(`/import/${kind}/commit`, form(file, offset)).then((r) => r.data.data),
};
