import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { scholarshipApi } from "@/api/scholarshipApi";
import type { ScholarshipStatus } from "@/types/scholarships";

export const useScholarships = (status: ScholarshipStatus | "", search: string, reviewDue: boolean) =>
  useQuery({ queryKey: ["scholarships", "list", status, search, reviewDue], queryFn: () => scholarshipApi.list({ status: status || undefined, search: search || undefined, reviewDue }), staleTime: 15_000 });
export const useScholarshipSummary = () => useQuery({ queryKey: ["scholarships", "summary"], queryFn: () => scholarshipApi.summary(), staleTime: 15_000 });
export const useStudentScholarships = (studentId: string) => useQuery({ queryKey: ["scholarships", "student", studentId], queryFn: () => scholarshipApi.forStudent(studentId), enabled: Boolean(studentId), staleTime: 30_000 });

/** A mutation that refreshes scholarship lists and the fee screens afterwards. */
export function useScholarshipAction<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => { void qc.invalidateQueries({ queryKey: ["scholarships"] }); void qc.invalidateQueries({ queryKey: ["dashboard"] }); } });
}
