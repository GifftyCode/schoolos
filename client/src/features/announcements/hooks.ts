import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { announcementApi } from "@/api/announcementApi";
import type { AnnouncementStatus } from "@/types/announcements";

export const useAnnouncements = (status: AnnouncementStatus | undefined, limit: number) =>
  useQuery({
    queryKey: ["announcements", "list", status ?? "all", limit],
    queryFn: () => announcementApi.list({ status, limit }),
    placeholderData: keepPreviousData,
  });

export const useAudiencePreview = (audienceRoles: string[], classes: string[], enabled: boolean) =>
  useQuery({
    queryKey: ["announcements", "preview", [...audienceRoles].sort(), [...classes].sort()],
    queryFn: () => announcementApi.preview({ audienceRoles, classes }),
    enabled,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });

/** Anything that changes an announcement refreshes the feed, and the bell (publishing notifies people). */
export function useAnnouncementMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["announcements"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}
