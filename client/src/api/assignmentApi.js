import { api } from "./axios";

export const assignmentApi = {
  list: (params) => api.get("/assignments", { params }).then((r) => r.data),
  get: (id, params) => api.get(`/assignments/${id}`, { params }).then((r) => r.data),
  create: (payload) => api.post("/assignments", payload).then((r) => r.data),
  update: (id, payload) => api.patch(`/assignments/${id}`, payload).then((r) => r.data),

  submit: (id, payload) => api.post(`/assignments/${id}/submissions`, payload).then((r) => r.data),
  mySubmission: (id) => api.get(`/assignments/${id}/my-submission`).then((r) => r.data),
  listSubmissions: (id) => api.get(`/assignments/${id}/submissions`).then((r) => r.data),
  grade: (id, studentId, payload) =>
    api.patch(`/assignments/${id}/submissions/${studentId}`, payload).then((r) => r.data),
};
