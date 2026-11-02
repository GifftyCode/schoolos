import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { clinicApi } from "@/api/clinicApi";

export const useVisits = (date: string) => useQuery({ queryKey: ["clinic", "visits", date], queryFn: () => clinicApi.visits({ date }), placeholderData: keepPreviousData });
export const useStudentFile = (id: string | null) => useQuery({ queryKey: ["clinic", "student", id], queryFn: () => clinicApi.student(id!), enabled: Boolean(id) });
export const useStock = () => useQuery({ queryKey: ["clinic", "stock"], queryFn: () => clinicApi.stock() });
export const useClinicStats = () => useQuery({ queryKey: ["clinic", "stats"], queryFn: () => clinicApi.stats() });
export const useMyChildrenHealth = () => useQuery({ queryKey: ["clinic", "me"], queryFn: () => clinicApi.mine() });

/** Anything that changes clinic data refreshes every clinic view, and the bell (visits can notify families). */
export function useClinicMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["clinic"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}
