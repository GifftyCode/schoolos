import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { privacyApi } from "@/api/privacyApi";

export const usePrivacyOptions = () => useQuery({ queryKey: ["privacy", "options"], queryFn: () => privacyApi.options() });
export const useErasureRequests = () => useQuery({ queryKey: ["privacy", "requests"], queryFn: () => privacyApi.requests() });
export const usePeople = (q: string) => useQuery({ queryKey: ["privacy", "people", q], queryFn: () => privacyApi.people(q), enabled: q.trim().length >= 2 });

export function usePrivacyMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["privacy"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}
