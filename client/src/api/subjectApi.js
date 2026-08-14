import { api } from "./axios";

export const subjectApi = {
  list: (params) => api.get("/subjects", { params }).then((r) => r.data),
  create: (payload) => api.post("/subjects", payload).then((r) => r.data),
  update: (id, payload) => api.patch(`/subjects/${id}`, payload).then((r) => r.data),
};
