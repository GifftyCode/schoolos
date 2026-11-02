import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { leaveApi } from "@/api/leaveApi";
import type { LeaveStatus } from "@/types/leave";

export const useLeaveTypes = () => useQuery({ queryKey: ["leave", "types"], queryFn: () => leaveApi.types(), staleTime: 5 * 60_000 });
export const useBalance = () => useQuery({ queryKey: ["leave", "balance"], queryFn: () => leaveApi.balance() });
export const useRequests = (scope: "mine" | "all", status?: LeaveStatus) =>
  useQuery({ queryKey: ["leave", "requests", scope, status ?? "any"], queryFn: () => leaveApi.list({ scope, status, limit: 50 }), placeholderData: keepPreviousData });
export const useAway = (date: string, enabled: boolean) => useQuery({ queryKey: ["leave", "away", date], queryFn: () => leaveApi.away(date), enabled });
export const usePolicy = (enabled: boolean) => useQuery({ queryKey: ["leave", "policy"], queryFn: () => leaveApi.policy(), enabled });

/** Any change to leave refreshes balances and lists, and the bell (decisions notify people). */
export function useLeaveMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["leave"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}
