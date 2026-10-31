import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { examApi } from "./api";

export const useSittings = (params: { termId?: string; classId?: string } = {}) =>
  useQuery({ queryKey: ["exams", "sittings", params], queryFn: () => examApi.sittings(params) });

/** Exam changes also move calendar entries, dashboards and report cards. */
export function useExamMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      for (const key of ["exams", "calendar", "dashboard", "assessments"]) void qc.invalidateQueries({ queryKey: [key] });
    },
  });
}
