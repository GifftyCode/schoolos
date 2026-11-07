import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { meetingApi } from "@/api/meetingApi";
import type { NewSession } from "@/types/meetings";

export const useHostSessions = (all: boolean) =>
  useQuery({ queryKey: ["meetings", "mine", all], queryFn: () => meetingApi.mine(all), staleTime: 15_000 });

export const useAvailable = () =>
  useQuery({ queryKey: ["meetings", "available"], queryFn: () => meetingApi.available(), refetchInterval: 30_000, staleTime: 10_000 });

function useRefreshing<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => void qc.invalidateQueries({ queryKey: ["meetings"] }) });
}

export const useCreateSession = () => useRefreshing((body: NewSession) => meetingApi.create(body));
export const useCancelSession = () => useRefreshing((id: string) => meetingApi.cancel(id));
export const useBook = () => useRefreshing(({ id, ...body }: { id: string; studentId: string; start: string; note?: string }) => meetingApi.book(id, body));
export const useUnbook = () => useRefreshing(({ id, ...body }: { id: string; start: string; reason?: string }) => meetingApi.unbook(id, body));
