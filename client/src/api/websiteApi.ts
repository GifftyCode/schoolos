import { api, API_BASE_URL } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { Enquiry, Paged, Post, SiteContent, SiteContentResponse } from "@/types/website";

const unwrap = <T>(p: Promise<{ data: ApiResponse<T> }>) => p.then((r) => r.data.data);

/** The public site is served by the API host unless a separate address is configured. */
export const PUBLIC_SITE_URL = (import.meta.env.VITE_PUBLIC_SITE_URL || API_BASE_URL.replace(/\/api\/?$/, "")).replace(/\/$/, "");

export const websiteApi = {
  content: () => unwrap<SiteContentResponse>(api.get("/site/content")),
  saveContent: (body: Partial<SiteContent>) => unwrap<SiteContentResponse>(api.put("/site/content", body)),
  news: (status: string, page: number) => unwrap<Paged<Post>>(api.get("/site/news", { params: { status: status || undefined, page } })),
  savePost: (id: string | null, body: Record<string, unknown>) => unwrap<{ post: Post }>(id ? api.patch(`/site/news/${id}`, body) : api.post("/site/news", body)),
  deletePost: (id: string) => api.delete(`/site/news/${id}`),
  enquiries: (status: string, page: number) => unwrap<Paged<Enquiry> & { newCount: number }>(api.get("/site/enquiries", { params: { status: status || undefined, page } })),
  updateEnquiry: (id: string, body: { status: string; note?: string }) => unwrap<{ enquiry: Enquiry }>(api.patch(`/site/enquiries/${id}`, body)),
};
