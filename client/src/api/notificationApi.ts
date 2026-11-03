import { api } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { ChannelPrefs, NotificationList, NotificationPreferences } from "@/types/notifications";

const unwrap = <T>(p: Promise<{ data: ApiResponse<T> }>) => p.then((r) => r.data.data);

export const notificationApi = {
  list: (params: { unread?: boolean; limit?: number; before?: string } = {}) =>
    unwrap<NotificationList>(api.get("/notifications", { params })),
  unreadCount: () => unwrap<{ unread: number }>(api.get("/notifications/unread-count")).then((d) => d.unread),
  markRead: (id: string) => unwrap<{ unread: number }>(api.post(`/notifications/${id}/read`)),
  markAllRead: () => unwrap<{ unread: number }>(api.post("/notifications/read-all")),
  preferences: () => unwrap<NotificationPreferences>(api.get("/notifications/preferences")),
  savePreferences: (body: { preferences?: Record<string, Partial<ChannelPrefs>>; phone?: string; whatsappConsent?: boolean }) =>
    unwrap<NotificationPreferences>(api.patch("/notifications/preferences", body)),
};
