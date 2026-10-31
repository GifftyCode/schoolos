import { api } from "./axios";

export const assessmentApi = {
  list: (params) => api.get("/assessments", { params }).then((r) => r.data),
  get: (id, params) => api.get(`/assessments/${id}`, { params }).then((r) => r.data),
  create: (payload) => api.post("/assessments", payload).then((r) => r.data),
  update: (id, payload) => api.patch(`/assessments/${id}`, payload).then((r) => r.data),

  submit: (id) => api.post(`/assessments/${id}/submit`).then((r) => r.data),

  getResultsSheet: (id) => api.get(`/assessments/${id}/results`).then((r) => r.data),
  enterResults: (id, entries) => api.post(`/assessments/${id}/results`, { entries }).then((r) => r.data),

  myResults: (params) => api.get("/assessments/results/me", { params }).then((r) => r.data),
  studentResults: (studentId, params) =>
    api.get(`/assessments/results/student/${studentId}`, { params }).then((r) => r.data),
};
