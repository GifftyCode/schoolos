import { api } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { AwardInput, Scholarship, ScholarshipStatus, ScholarshipSummary } from "@/types/scholarships";

const unwrap = <T>(p: Promise<{ data: ApiResponse<T> }>) => p.then((r) => r.data.data);

export const scholarshipApi = {
  list: (params: { status?: ScholarshipStatus; search?: string; reviewDue?: boolean; academicYearId?: string } = {}) =>
    unwrap<{ items: Scholarship[] }>(api.get("/scholarships", { params: { ...params, reviewDue: params.reviewDue ? "1" : undefined } })).then((d) => d.items),
  summary: (academicYearId?: string) => unwrap<ScholarshipSummary>(api.get("/scholarships/summary", { params: { academicYearId } })),
  award: (body: AwardInput) => unwrap<{ id: string; applied: { invoice: string; amount: number }[] }>(api.post("/scholarships", body)),
  update: (id: string, body: Partial<Omit<AwardInput, "studentId" | "academicYearId" | "applyNow">>) => unwrap<null>(api.patch(`/scholarships/${id}`, body)),
  apply: (id: string) => unwrap<{ applied: { invoice: string; amount: number }[] }>(api.post(`/scholarships/${id}/apply`)),
  suspend: (id: string, reason?: string) => unwrap<null>(api.post(`/scholarships/${id}/suspend`, { reason })),
  reinstate: (id: string) => unwrap<null>(api.post(`/scholarships/${id}/reinstate`, {})),
  end: (id: string, reason?: string) => unwrap<null>(api.post(`/scholarships/${id}/end`, { reason })),
  forStudent: (studentId: string) => unwrap<{ items: Scholarship[] }>(api.get(`/scholarships/student/${studentId}`)).then((d) => d.items),
};
