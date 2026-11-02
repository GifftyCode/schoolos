import { api } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { Exeat, FamilyChild, House, Overview, Roll, RoomView, StudentRef, Visitor } from "@/types/boarding";

const unwrap = <T>(p: Promise<{ data: ApiResponse<T> }>) => p.then((r) => r.data.data);
type Body = Record<string, unknown>;

export const boardingApi = {
  overview: () => unwrap<Overview>(api.get("/boarding/overview")),
  houses: () => unwrap<{ houses: House[]; manager: boolean }>(api.get("/boarding/houses")),
  house: (id: string) => unwrap<{ house: House; rooms: RoomView[] }>(api.get(`/boarding/houses/${id}`)),
  saveHouse: (id: string | null, body: Body) => unwrap<{ house: House }>(id ? api.patch(`/boarding/houses/${id}`, body) : api.post("/boarding/houses", body)),
  addRooms: (houseId: string, rooms: { name: string; beds: number }[]) => unwrap<{ house: House }>(api.post(`/boarding/houses/${houseId}/rooms`, { rooms })),
  findStudents: (q: string) => unwrap<{ students: (StudentRef & { boardingStatus: string })[] }>(api.get("/boarding/students", { params: { q } })).then((d) => d.students),
  allocate: (body: { studentId: string; roomId: string; bed?: number }) => unwrap<{ allocation: { id: string; bed: number } }>(api.post("/boarding/allocations", body)),
  moveBed: (id: string, body: { roomId: string; bed?: number }) => unwrap<{ allocation: { id: string; bed: number } }>(api.post(`/boarding/allocations/${id}/move`, body)),
  endBed: (id: string) => api.delete(`/boarding/allocations/${id}`, { data: {} }),

  exeats: (params: { status?: string; house?: string }) => unwrap<{ exeats: Exeat[] }>(api.get("/boarding/exeats", { params })).then((d) => d.exeats),
  requestExeat: (body: Body) => unwrap<{ exeat: Exeat }>(api.post("/boarding/exeats", body)),
  decide: (id: string, body: { decision: "approve" | "reject"; note?: string }) => unwrap<{ exeat: Exeat }>(api.post(`/boarding/exeats/${id}/decision`, body)),
  signOut: (id: string, body: { name: string; relationship?: string; phone?: string; confirmUnlisted?: boolean }) => unwrap<{ exeat: Exeat }>(api.post(`/boarding/exeats/${id}/out`, body)),
  signIn: (id: string) => unwrap<{ exeat: Exeat }>(api.post(`/boarding/exeats/${id}/in`)),
  cancelExeat: (id: string) => unwrap<{ exeat: Exeat }>(api.post(`/boarding/exeats/${id}/cancel`)),

  startRoll: (houseId: string, session: string) => unwrap<{ roll: Roll; resumed: boolean }>(api.post(`/boarding/houses/${houseId}/rolls`, { session })),
  roll: (id: string) => unwrap<{ roll: Roll }>(api.get(`/boarding/rolls/${id}`)).then((d) => d.roll),
  markRoll: (id: string, studentId: string, status: string) => unwrap<{ roll: Roll }>(api.post(`/boarding/rolls/${id}/mark`, { studentId, status })).then((d) => d.roll),
  finishRoll: (id: string, force?: boolean) => unwrap<{ roll: Roll; unchecked: number }>(api.post(`/boarding/rolls/${id}/complete`, { force })),

  visitors: (houseId: string) => unwrap<{ visitors: Visitor[] }>(api.get(`/boarding/houses/${houseId}/visitors`)).then((d) => d.visitors),
  addVisitor: (houseId: string, body: Body) => unwrap<{ visitor: Visitor }>(api.post(`/boarding/houses/${houseId}/visitors`, body)),
  visitorLeaves: (id: string) => api.post(`/boarding/visitors/${id}/leave`),

  mine: () => unwrap<{ children: FamilyChild[] }>(api.get("/boarding/me")).then((d) => d.children),
};
