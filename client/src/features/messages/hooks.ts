import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { messageApi } from "@/api/messageApi";

// Polling, not websockets: simple to host anywhere, and react-query pauses it in hidden tabs.
export const useConversations = () =>
  useQuery({ queryKey: ["messages", "list"], queryFn: () => messageApi.conversations(), refetchInterval: 30_000, staleTime: 15_000 });

export const useThread = (id: string | null) =>
  useQuery({
    queryKey: ["messages", "thread", id],
    queryFn: () => messageApi.thread(id!),
    enabled: Boolean(id),
    refetchInterval: 10_000,
    placeholderData: keepPreviousData,
    // Don't show another thread's messages while a different one loads.
    select: (d) => d,
  });

export const useContacts = (enabled: boolean) =>
  useQuery({ queryKey: ["messages", "contacts"], queryFn: () => messageApi.contacts(), enabled, staleTime: 5 * 60_000 });

function useRefreshing<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["messages"] }),
  });
}

export const useSend = () => useRefreshing(({ id, body }: { id: string; body: string }) => messageApi.send(id, body));
export const useStart = () => useRefreshing((v: { studentId: string; recipientId: string; body: string }) => messageApi.start(v));

export function useMarkThreadRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => messageApi.markRead(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["messages", "list"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}
