import { api } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { AuditFilters, AuditPage } from "@/types/audit";
import { downloadFile } from "@/lib/download";

const clean = (f: Partial<AuditFilters>) => Object.fromEntries(Object.entries(f).filter(([, v]) => v)) as Record<string, string>;

export const auditApi = {
  list: (f: AuditFilters, page: number) => api.get<ApiResponse<AuditPage>>("/audit", { params: { ...clean(f), page, limit: 30 } }).then((r) => r.data.data),
  exportCsv: (f: AuditFilters) => downloadFile("/audit/export.csv", clean(f), "audit-trail.csv"),
};
