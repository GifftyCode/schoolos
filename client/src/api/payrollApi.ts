import { api } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { Compensation, PayrollProfile, PayrollRun, PayrollSettings, Payslip, StaffPayRow } from "@/types/payroll";

const unwrap = <T>(p: Promise<{ data: ApiResponse<T> }>) => p.then((r) => r.data.data);

export const payrollApi = {
  settings: () => unwrap<{ settings: PayrollSettings; confirmed: boolean }>(api.get("/payroll/settings")),
  saveSettings: (body: PayrollSettings) => unwrap<{ settings: PayrollSettings; confirmed: boolean }>(api.put("/payroll/settings", body)),

  staff: () => unwrap<{ items: StaffPayRow[] }>(api.get("/payroll/staff")).then((d) => d.items),
  staffDetail: (id: string) => unwrap<{ name: string; staffId: string; profile: PayrollProfile; history: Compensation[] }>(api.get(`/payroll/staff/${id}`)),
  setCompensation: (id: string, body: Record<string, unknown>) => unwrap<{ compensation: Compensation }>(api.post(`/payroll/staff/${id}/compensation`, body)),
  setProfile: (id: string, body: PayrollProfile) => unwrap<{ profile: PayrollProfile }>(api.put(`/payroll/staff/${id}/profile`, body)),

  runs: () => unwrap<{ runs: PayrollRun[] }>(api.get("/payroll/runs")).then((d) => d.runs),
  run: (id: string) => unwrap<{ run: PayrollRun }>(api.get(`/payroll/runs/${id}`)).then((d) => d.run),
  create: (period: string) => unwrap<{ run: PayrollRun }>(api.post("/payroll/runs", { period })).then((d) => d.run),
  recalculate: (id: string) => unwrap<{ run: PayrollRun }>(api.post(`/payroll/runs/${id}/recalculate`)).then((d) => d.run),
  adjust: (id: string, staffId: string, adjustments: { label: string; amount: number }[]) =>
    unwrap<{ run: PayrollRun }>(api.put(`/payroll/runs/${id}/lines/${staffId}/adjustments`, { adjustments })).then((d) => d.run),
  approve: (id: string) => unwrap<{ run: PayrollRun }>(api.post(`/payroll/runs/${id}/approve`)).then((d) => d.run),
  markPaid: (id: string, body: { reference?: string; paidAt?: string }) => unwrap<{ run: PayrollRun }>(api.post(`/payroll/runs/${id}/paid`, body)).then((d) => d.run),
  remove: (id: string) => api.delete(`/payroll/runs/${id}`),

  myPayslips: () => unwrap<{ payslips: Payslip[] }>(api.get("/payroll/me/payslips")).then((d) => d.payslips),
};
