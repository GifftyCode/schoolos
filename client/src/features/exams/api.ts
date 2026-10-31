import { api } from "@/api/axios";
import type { ApiResponse } from "@/types/api";

export type AssessmentStatus = "open" | "submitted" | "published";

export interface Sitting {
  _id: string;
  date: string;
  startTime: string;
  endTime: string;
  notes: string;
  assessment: { _id: string; name: string; type: string; maxScore: number; status: AssessmentStatus };
  class: { _id: string; name: string };
  subject: { _id: string; name: string };
  termId: string;
  room: { _id: string; name: string } | null;
  /** Hidden from students and parents. */
  invigilators?: { _id: string; name: string }[];
  invigilating: boolean;
}

export interface SittingInput {
  assessmentId?: string;
  date: string;
  startTime: string;
  endTime: string;
  roomId?: string | null;
  invigilatorIds: string[];
  notes?: string;
}

export interface ModerationItem {
  _id: string;
  name: string;
  type: string;
  status: AssessmentStatus;
  maxScore: number;
  termLabel: string;
  academicYearLabel: string;
  date: string;
  moderationNote?: string;
  class: { _id: string; name: string };
  subject: { _id: string; name: string };
  teacher?: { user?: { firstName: string; lastName: string } };
  resultsEntered: number;
  classSize: number;
}

const unwrap = <T>(p: Promise<{ data: ApiResponse<T> }>) => p.then((r) => r.data.data);

export const examApi = {
  sittings: (params: { termId?: string; classId?: string; from?: string; to?: string } = {}) =>
    unwrap<{ sittings: Sitting[] }>(api.get("/exams/sittings", { params })).then((d) => d.sittings),
  create: (body: SittingInput) => unwrap<{ sitting: Sitting }>(api.post("/exams/sittings", body)),
  update: (id: string, body: Partial<SittingInput>) => unwrap<{ sitting: Sitting }>(api.patch(`/exams/sittings/${id}`, body)),
  remove: (id: string) => api.delete(`/exams/sittings/${id}`),
  free: (params: { date: string; startTime: string; endTime: string; excludeId?: string }) =>
    unwrap<{ rooms: { _id: string; name: string }[]; staff: { _id: string; name: string }[] }>(api.get("/exams/free", { params })),

  // Assessments and the moderation workflow
  assessments: (params: { status?: AssessmentStatus; termId?: string; limit?: number }) =>
    unwrap<{ items: ModerationItem[]; pagination: { total: number } }>(api.get("/assessments", { params: { limit: 100, ...params } })),
  submit: (id: string) => api.post(`/assessments/${id}/submit`),
  returnToTeacher: (id: string, note: string) => api.post(`/assessments/${id}/return`, { note }),
  publish: (id: string, allowMissing = false) => api.post(`/assessments/${id}/publish`, { allowMissing }),
  unpublish: (id: string, note?: string) => api.post(`/assessments/${id}/unpublish`, { note }),
};
