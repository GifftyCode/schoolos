import { api } from "./axios";

export const studentApi = {
  list: (params) => api.get("/students", { params }).then((r) => r.data),
  get: (id) => api.get(`/students/${id}`).then((r) => r.data),
  myChildren: () => api.get("/students/me/children").then((r) => r.data),
  create: (payload) => api.post("/students", payload).then((r) => r.data),
  update: (id, payload) => api.patch(`/students/${id}`, payload).then((r) => r.data),
  withdraw: (id) => api.patch(`/students/${id}/withdraw`).then((r) => r.data),
};
