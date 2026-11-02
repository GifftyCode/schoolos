import { api } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { CrewItem, ExpiringItem, FamilyChild, Overview, RosterItem, RouteItem, StudentHit, Trip, VehicleItem } from "@/types/transport";

const unwrap = <T>(p: Promise<{ data: ApiResponse<T> }>) => p.then((r) => r.data.data);

export const transportApi = {
  overview: () => unwrap<Overview>(api.get("/transport/overview")),
  compliance: () => unwrap<{ items: ExpiringItem[] }>(api.get("/transport/compliance")).then((d) => d.items),

  vehicles: () => unwrap<{ vehicles: VehicleItem[] }>(api.get("/transport/vehicles")).then((d) => d.vehicles),
  saveVehicle: (id: string | null, body: Record<string, unknown>) => unwrap<{ vehicle: VehicleItem }>(id ? api.patch(`/transport/vehicles/${id}`, body) : api.post("/transport/vehicles", body)),
  crew: () => unwrap<{ staff: CrewItem[] }>(api.get("/transport/staff")).then((d) => d.staff),
  saveCrew: (id: string | null, body: Record<string, unknown>) => unwrap<{ person: CrewItem }>(id ? api.patch(`/transport/staff/${id}`, body) : api.post("/transport/staff", body)),

  routes: () => unwrap<{ routes: RouteItem[] }>(api.get("/transport/routes")).then((d) => d.routes),
  route: (id: string) => unwrap<{ route: RouteItem; roster: RosterItem[] }>(api.get(`/transport/routes/${id}`)),
  saveRoute: (id: string | null, body: Record<string, unknown>) => unwrap<{ route: RouteItem }>(id ? api.patch(`/transport/routes/${id}`, body) : api.post("/transport/routes", body)),
  notice: (id: string, message: string) => unwrap<{ notified: number }>(api.post(`/transport/routes/${id}/notice`, { message })),

  findStudents: (q: string) => unwrap<{ students: StudentHit[] }>(api.get("/transport/students", { params: { q } })).then((d) => d.students),
  assign: (body: { studentId: string; routeId: string; stopId: string; direction: string }) => unwrap<{ assignment: { id: string } }>(api.post("/transport/assignments", body)),
  endSeat: (id: string) => api.delete(`/transport/assignments/${id}`),

  startTrip: (routeId: string, direction: string) => unwrap<{ trip: Trip; resumed: boolean }>(api.post(`/transport/routes/${routeId}/trips`, { direction })),
  trip: (id: string) => unwrap<{ trip: Trip }>(api.get(`/transport/trips/${id}`)).then((d) => d.trip),
  mark: (id: string, studentId: string, status: string) => unwrap<{ trip: Trip }>(api.post(`/transport/trips/${id}/mark`, { studentId, status })).then((d) => d.trip),
  complete: (id: string, force?: boolean) => unwrap<{ trip: Trip; stillOnBoard: number }>(api.post(`/transport/trips/${id}/complete`, { force })),

  mine: () => unwrap<{ children: FamilyChild[] }>(api.get("/transport/me")).then((d) => d.children),
};
