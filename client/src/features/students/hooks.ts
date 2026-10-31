import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { studentProfileApi } from "./api";

export const useProfile = (id: string | undefined, mine: boolean) =>
  useQuery({
    queryKey: ["student", mine ? "me" : id, "profile"],
    queryFn: () => (mine ? studentProfileApi.myProfile() : studentProfileApi.profile(id!)),
    enabled: mine || Boolean(id),
  });

/** Any profile change refreshes every view of that student (and dashboards that summarise them). */
export function useStudentMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["student"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}
