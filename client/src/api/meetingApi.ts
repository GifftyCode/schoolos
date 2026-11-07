import { api } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { ChildSessions, MeetingSession, NewSession } from "@/types/meetings";

const unwrap = <T>(p: Promise<{ data: ApiResponse<T> }>) => p.then((r) => r.data.data);

export const meetingApi = {
  mine: (all = false) => unwrap<{ sessions: MeetingSession[] }>(api.get("/meetings/mine", { params: all ? { scope: "all" } : {} })).then((d) => d.sessions),
  create: (body: NewSession) => unwrap<{ id: string; slots: number }>(api.post("/meetings", body)),
  cancel: (id: string) => unwrap<null>(api.post(`/meetings/${id}/cancel`)),
  available: () => unwrap<{ children: ChildSessions[] }>(api.get("/meetings/available")).then((d) => d.children),
  book: (id: string, body: { studentId: string; start: string; note?: string }) => unwrap<null>(api.post(`/meetings/${id}/book`, body)),
  unbook: (id: string, body: { start: string; reason?: string }) => unwrap<null>(api.post(`/meetings/${id}/unbook`, body)),
};
