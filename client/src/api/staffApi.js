import { api } from "./axios";

export const staffApi = {
  list: (params) => api.get("/staff", { params }).then((r) => r.data),
  get: (id) => api.get(`/staff/${id}`).then((r) => r.data),
  create: (payload) => api.post("/staff", payload).then((r) => r.data),
  update: (id, payload) => api.patch(`/staff/${id}`, payload).then((r) => r.data),
  deactivate: (id) => api.patch(`/staff/${id}/deactivate`).then((r) => r.data),
};
