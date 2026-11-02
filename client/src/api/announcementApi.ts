import { api } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { Announcement, AnnouncementInput, AnnouncementStatus, AudiencePreview } from "@/types/announcements";

const unwrap = <T>(p: Promise<{ data: ApiResponse<T> }>) => p.then((r) => r.data.data);

export const announcementApi = {
  list: (params: { status?: AnnouncementStatus; limit?: number; before?: string } = {}) =>
    unwrap<{ items: Announcement[]; hasMore: boolean }>(api.get("/announcements", { params })),
  create: (body: AnnouncementInput & { publish?: boolean }) => unwrap<{ announcement: Announcement }>(api.post("/announcements", body)),
  update: (id: string, body: Partial<AnnouncementInput>) => unwrap<{ announcement: Announcement }>(api.patch(`/announcements/${id}`, body)),
  publish: (id: string) => unwrap<{ announcement: Announcement }>(api.post(`/announcements/${id}/publish`)),
  archive: (id: string) => unwrap<{ announcement: Announcement }>(api.post(`/announcements/${id}/archive`)),
  remove: (id: string) => api.delete(`/announcements/${id}`),
  preview: (body: { audienceRoles: string[]; classes: string[] }) =>
    unwrap<AudiencePreview>(api.post("/announcements/audience-preview", body)),
};
