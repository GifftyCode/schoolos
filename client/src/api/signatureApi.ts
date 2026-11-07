import { api } from "./axios";
import type { ApiResponse } from "@/types/api";

const unwrap = <T>(p: Promise<{ data: ApiResponse<T> }>) => p.then((r) => r.data.data);

export const signatureApi = {
  mine: () => unwrap<{ has: boolean; width: number | null; height: number | null; updatedAt: string | null }>(api.get("/signatures/me")),
  /** The saved image as an object URL the page can show. The caller revokes it. */
  image: () => api.get("/signatures/me/image", { responseType: "blob" }).then((r) => URL.createObjectURL(r.data as Blob)),
  save: (image: string) => unwrap<null>(api.put("/signatures/me", { image })),
  remove: () => unwrap<null>(api.delete("/signatures/me")),
  verify: (code: string) => unwrap<VerifyResult>(api.get(`/verify/${encodeURIComponent(code)}`)),
};

export interface VerifyResult {
  school: string; document: string; term: string; year: string; student: string; published: boolean; valid: boolean;
  signatures: { title: string; name: string; at: string; valid: boolean }[];
}
