import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { payrollApi } from "@/api/payrollApi";

export const useRuns = () => useQuery({ queryKey: ["payroll", "runs"], queryFn: () => payrollApi.runs() });
export const useRun = (id: string | null) => useQuery({ queryKey: ["payroll", "run", id], queryFn: () => payrollApi.run(id!), enabled: Boolean(id) });
export const useStaffPay = (enabled: boolean) => useQuery({ queryKey: ["payroll", "staff"], queryFn: () => payrollApi.staff(), enabled });
export const useStaffDetail = (id: string | null) => useQuery({ queryKey: ["payroll", "staff", id], queryFn: () => payrollApi.staffDetail(id!), enabled: Boolean(id) });
export const useSettings = () => useQuery({ queryKey: ["payroll", "settings"], queryFn: () => payrollApi.settings() });
export const usePayslips = () => useQuery({ queryKey: ["payroll", "payslips"], queryFn: () => payrollApi.myPayslips() });

/** Anything that changes payroll refreshes every payroll view and the bell (approval notifies staff). */
export function usePayrollMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["payroll"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}
