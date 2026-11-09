import { api } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { CheckInInput, Collector, Desk, ExpectInput, Visit, VisitStatus } from "@/types/visitors";

const unwrap = <T>(p: Promise<{ data: ApiResponse<T> }>) => p.then((r) => r.data.data);
interface Page<T> { items: T[]; total: number; page: number }

export const visitorApi = {
  desk: () => unwrap<Desk>(api.get("/visitors/desk")),
  log: (params: { status?: VisitStatus; search?: string; from?: string; to?: string; page?: number }) => unwrap<Page<Visit>>(api.get("/visitors", { params: { ...params, limit: 30 } })),
  mine: () => unwrap<{ items: Visit[] }>(api.get("/visitors/mine")).then((d) => d.items),
  hosts: (search: string) => unwrap<{ hosts: { id: string; name: string; role: string }[] }>(api.get("/visitors/hosts", { params: { search } })).then((d) => d.hosts),
  students: (search: string) => unwrap<{ students: { id: string; name: string; studentId: string; className: string }[] }>(api.get("/visitors/students", { params: { search } })).then((d) => d.students),
  collectors: (studentId: string) => unwrap<{ student: { id: string; name: string; className: string }; people: Collector[] }>(api.get(`/visitors/collectors/${studentId}`)),
  expect: (body: ExpectInput) => unwrap<{ id: string }>(api.post("/visitors/expect", body)),
  checkIn: (body: CheckInInput) => unwrap<{ visitor: Visit }>(api.post("/visitors/check-in", body)),
  checkOut: (id: string) => unwrap<{ visitor: Visit }>(api.post(`/visitors/${id}/check-out`)),
  deny: (id: string, reason: string) => unwrap<null>(api.post(`/visitors/${id}/deny`, { reason })),
  cancel: (id: string) => unwrap<null>(api.post(`/visitors/${id}/cancel`)),
  purge: (months: number) => unwrap<{ anonymised: number }>(api.post("/visitors/purge", { months })),
};
