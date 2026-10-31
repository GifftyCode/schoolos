import { api } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { Clash, CoverItem, Lesson, PersonRef, Room, Slot, Week, WeekScope } from "@/types/timetable";

const unwrap = <T>(p: Promise<{ data: ApiResponse<T> }>) => p.then((r) => r.data.data);

export interface SlotInput { name: string; kind: Slot["kind"]; startTime: string; endTime: string }
export interface RoomInput { name: string; type: Room["type"]; capacity?: number | null }
export interface LessonInput {
  classId: string; termId: string; subjectId: string; slotId: string; dayOfWeek: number; roomId?: string | null;
}

export const timetableApi = {
  slots: () => unwrap<{ slots: Slot[] }>(api.get("/timetable/slots")).then((d) => d.slots),
  createSlot: (body: SlotInput) => unwrap<{ slot: Slot }>(api.post("/timetable/slots", body)),
  updateSlot: (id: string, body: Partial<SlotInput>) => unwrap<{ slot: Slot }>(api.patch(`/timetable/slots/${id}`, body)),
  deleteSlot: (id: string) => api.delete(`/timetable/slots/${id}`),

  rooms: (includeArchived = false) =>
    unwrap<{ rooms: Room[] }>(api.get("/timetable/rooms", { params: { includeArchived } })).then((d) => d.rooms),
  createRoom: (body: RoomInput) => unwrap<{ room: Room }>(api.post("/timetable/rooms", body)),
  updateRoom: (id: string, body: Partial<RoomInput> & { status?: Room["status"] }) =>
    unwrap<{ room: Room }>(api.patch(`/timetable/rooms/${id}`, body)),

  entries: (params: { termId: string; classId?: string }) =>
    unwrap<{ lessons: Lesson[] }>(api.get("/timetable/entries", { params })).then((d) => d.lessons),
  createEntry: (body: LessonInput) => unwrap<{ lesson: Lesson }>(api.post("/timetable/entries", body)),
  updateEntry: (id: string, body: { slotId?: string; dayOfWeek?: number; roomId?: string | null }) =>
    unwrap<{ lesson: Lesson }>(api.patch(`/timetable/entries/${id}`, body)),
  deleteEntry: (id: string) => api.delete(`/timetable/entries/${id}`),
  copyTerm: (body: { fromTermId: string; toTermId: string; classId?: string }) =>
    unwrap<{ copied: number; skipped: { class: string; subject?: string; reason: string }[] }>(
      api.post("/timetable/entries/copy", body)
    ),
  clashes: (termId: string) => unwrap<{ clashes: Clash[] }>(api.get("/timetable/clashes", { params: { termId } })).then((d) => d.clashes),

  week: (scope: WeekScope, weekOf?: string) =>
    unwrap<Week>(api.get("/timetable/week", { params: { ...scope, weekOf } })),

  free: (params: { termId: string; dayOfWeek: number; slotId: string; date?: string }) =>
    unwrap<{ teachers: PersonRef[]; rooms: Room[] }>(api.get("/timetable/free", { params })),

  substitutions: (from: string, to: string) =>
    unwrap<{ substitutions: CoverItem[] }>(api.get("/timetable/substitutions", { params: { from, to } })).then((d) => d.substitutions),
  createSubstitution: (body: { entryId: string; date: string; substituteId: string; reason?: string }) =>
    api.post("/timetable/substitutions", body),
  deleteSubstitution: (id: string) => api.delete(`/timetable/substitutions/${id}`),
};
