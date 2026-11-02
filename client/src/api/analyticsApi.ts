import { api } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { Analytics } from "@/types/analytics";

export const analyticsApi = { get: (days: number) => api.get<ApiResponse<Analytics>>("/analytics", { params: { days } }).then((r) => r.data.data) };
