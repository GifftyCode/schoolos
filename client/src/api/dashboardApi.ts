import { api } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { DashboardData } from "@/types/dashboard";

export const dashboardApi = {
  get: () => api.get<ApiResponse<DashboardData>>("/dashboard").then((r) => r.data.data),
};
