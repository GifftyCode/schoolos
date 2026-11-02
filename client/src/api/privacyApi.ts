import { api } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { ErasureRequest, Person, PrivacyOptions } from "@/types/privacy";
import { downloadFile } from "@/lib/download";

const unwrap = <T>(p: Promise<{ data: ApiResponse<T> }>) => p.then((r) => r.data.data);

export const privacyApi = {
  options: () => unwrap<PrivacyOptions>(api.get("/privacy/options")),
  download: (userId: string) => downloadFile(`/privacy/export/${userId}`, undefined, "my-data.json"),
  requests: () => unwrap<{ requests: ErasureRequest[]; admin: boolean }>(api.get("/privacy/requests")),
  ask: (subjectId: string, reason?: string) => unwrap<{ request: ErasureRequest }>(api.post("/privacy/requests", { subjectId, reason: reason || undefined })),
  cancel: (id: string) => unwrap<{ request: ErasureRequest }>(api.post(`/privacy/requests/${id}/cancel`)),
  decide: (id: string, body: { decision: "approve" | "decline"; note?: string }) => unwrap<{ request: ErasureRequest }>(api.post(`/privacy/requests/${id}/decision`, body)),
  people: (q: string) => unwrap<{ people: Person[] }>(api.get("/privacy/people", { params: { q } })).then((d) => d.people),
};
