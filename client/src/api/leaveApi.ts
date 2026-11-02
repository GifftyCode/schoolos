import { api } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { LeaveBalance, LeaveRequestItem, LeaveStatus, LeaveType } from "@/types/leave";

const unwrap = <T>(p: Promise<{ data: ApiResponse<T> }>) => p.then((r) => r.data.data);
interface Page<T> { items: T[]; total: number; page: number; totalPages?: number }

export const leaveApi = {
  types: () => unwrap<{ types: LeaveType[] }>(api.get("/leave/types")).then((d) => d.types),
  balance: (year?: string) => unwrap<{ year: string; balances: Record<string, LeaveBalance> }>(api.get("/leave/balance", { params: { year } })),
  list: (params: { scope: "mine" | "all"; status?: LeaveStatus; page?: number; limit?: number }) => unwrap<Page<LeaveRequestItem>>(api.get("/leave/requests", { params })),
  request: (body: { type: string; startDate: string; endDate: string; reason?: string }) => unwrap<{ request: LeaveRequestItem }>(api.post("/leave/requests", body)),
  decide: (id: string, body: { decision: "approve" | "reject"; note?: string }) => unwrap<{ request: LeaveRequestItem }>(api.post(`/leave/requests/${id}/decision`, body)),
  cancel: (id: string, note?: string) => unwrap<{ request: LeaveRequestItem }>(api.post(`/leave/requests/${id}/cancel`, { note })),
  away: (date?: string) => unwrap<{ date: string; away: LeaveRequestItem[] }>(api.get("/leave/away", { params: { date } })),
  policy: () => unwrap<{ entitlements: Record<string, number | null> }>(api.get("/leave/policy")).then((d) => d.entitlements),
  savePolicy: (entitlements: Record<string, number | null>) => unwrap<{ entitlements: Record<string, number | null> }>(api.put("/leave/policy", { entitlements })).then((d) => d.entitlements),
};
