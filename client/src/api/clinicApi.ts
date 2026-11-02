import { api } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { ClinicStats, HealthChild, StockAlert, StockItem, StudentHit, StudentSummary, Visit, VisitInput } from "@/types/clinic";

const unwrap = <T>(p: Promise<{ data: ApiResponse<T> }>) => p.then((r) => r.data.data);
interface Page<T> { items: T[]; total: number; page: number; totalPages?: number }

export const clinicApi = {
  findStudents: (q: string) => unwrap<{ students: StudentHit[] }>(api.get("/clinic/students", { params: { q } })).then((d) => d.students),
  student: (id: string) => unwrap<StudentSummary>(api.get(`/clinic/students/${id}`)),
  visits: (params: { date?: string; student?: string; outcome?: string; page?: number }) => unwrap<Page<Visit>>(api.get("/clinic/visits", { params })),
  record: (body: VisitInput) => unwrap<{ visit: Visit }>(api.post("/clinic/visits", body)),
  correct: (id: string, body: Partial<Pick<Visit, "assessment" | "treatment" | "symptoms" | "notes" | "outcome">>) => unwrap<{ visit: Visit }>(api.patch(`/clinic/visits/${id}`, body)),
  notifyFamily: (id: string) => unwrap<{ notified: number }>(api.post(`/clinic/visits/${id}/notify`)),
  addVaccine: (studentId: string, body: { vaccine: string; dose?: string; dateGiven: string; batch?: string }) => unwrap<{ id: string }>(api.post(`/clinic/students/${studentId}/immunisations`, body)),
  removeVaccine: (id: string) => api.delete(`/clinic/immunisations/${id}`),
  stock: () => unwrap<{ items: StockItem[]; alerts: StockAlert[] }>(api.get("/clinic/stock")),
  saveStock: (id: string | null, body: Record<string, unknown>) => unwrap<{ item: StockItem }>(id ? api.patch(`/clinic/stock/${id}`, body) : api.post("/clinic/stock", body)),
  adjustStock: (id: string, delta: number, reason: string) => unwrap<{ item: StockItem }>(api.post(`/clinic/stock/${id}/adjust`, { delta, reason })),
  stats: () => unwrap<ClinicStats>(api.get("/clinic/stats")),
  mine: () => unwrap<{ children: HealthChild[] }>(api.get("/clinic/me")).then((d) => d.children),
};
