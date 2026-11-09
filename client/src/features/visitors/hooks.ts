import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { visitorApi } from "@/api/visitorApi";
import type { VisitStatus } from "@/types/visitors";

// The gate wants a live picture: poll, and let react-query pause it when the tab is hidden.
export const useDesk = () => useQuery({ queryKey: ["visitors", "desk"], queryFn: visitorApi.desk, refetchInterval: 15_000, staleTime: 5_000 });
export const useVisitLog = (status: VisitStatus | "", search: string, from: string, to: string, page: number) =>
  useQuery({ queryKey: ["visitors", "log", status, search, from, to, page], queryFn: () => visitorApi.log({ status: status || undefined, search: search || undefined, from: from || undefined, to: to || undefined, page }), staleTime: 10_000 });
export const useMyVisitors = () => useQuery({ queryKey: ["visitors", "mine"], queryFn: visitorApi.mine, refetchInterval: 30_000, staleTime: 10_000 });

export function useVisitAction<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => void qc.invalidateQueries({ queryKey: ["visitors"] }) });
}
