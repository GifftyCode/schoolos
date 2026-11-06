import { api } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { ReportInfo } from "@/types/reports";
import { downloadFile } from "@/lib/download";

export const reportsApi = {
  list: () => api.get<ApiResponse<{ reports: ReportInfo[] }>>("/reports").then((r) => r.data.data.reports),
  download: (id: string, filters: Record<string, string>) => downloadFile(`/reports/${id}.csv`, filters, `${id}.csv`),
};
