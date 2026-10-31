import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notificationApi } from "@/api/notificationApi";

/** The bell polls gently, and only while the tab is visible (react-query pauses hidden tabs by default). */
export const useUnreadCount = (enabled = true) =>
  useQuery({
    queryKey: ["notifications", "unread"],
    queryFn: () => notificationApi.unreadCount(),
    enabled,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    staleTime: 30_000,
  });

export const useNotifications = (opts: { unread?: boolean; limit?: number; enabled?: boolean } = {}) =>
  useQuery({
    queryKey: ["notifications", "list", opts.unread ?? false, opts.limit ?? 20],
    queryFn: () => notificationApi.list({ unread: opts.unread, limit: opts.limit }),
    enabled: opts.enabled ?? true,
    placeholderData: keepPreviousData,
  });

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => notificationApi.markRead(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
}

export function useMarkAllRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => notificationApi.markAllRead(),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
}

export const usePreferences = () => useQuery({ queryKey: ["notifications", "preferences"], queryFn: () => notificationApi.preferences() });

export function useSavePreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Parameters<typeof notificationApi.savePreferences>[0]) => notificationApi.savePreferences(body),
    onSuccess: (data) => qc.setQueryData(["notifications", "preferences"], data),
  });
}
