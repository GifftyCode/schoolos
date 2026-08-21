import { api } from "./axios";

export const admissionsApi = {
  list: (params) => api.get("/admissions", { params }).then((r) => r.data),
  summary: () => api.get("/admissions/summary").then((r) => r.data),
  get: (id) => api.get(`/admissions/${id}`).then((r) => r.data),
  create: (payload) => api.post("/admissions", payload).then((r) => r.data),
  update: (id, payload) => api.patch(`/admissions/${id}`, payload).then((r) => r.data),
  submit: (id) => api.patch(`/admissions/${id}/submit`).then((r) => r.data),
  withdraw: (id) => api.patch(`/admissions/${id}/withdraw`).then((r) => r.data),
  respondToOffer: (id, accepted) => api.patch(`/admissions/${id}/offer-response`, { accepted }).then((r) => r.data),

  startReview: (id, note) => api.patch(`/admissions/${id}/review`, { note }).then((r) => r.data),
  updateDocuments: (id, documentsChecklist) =>
    api.patch(`/admissions/${id}/documents`, { documentsChecklist }).then((r) => r.data),
  updateParentDocuments: (id, documentsChecklist) =>
    api.patch(`/admissions/${id}/documents/parent`, { documentsChecklist }).then((r) => r.data),
  updateFee: (id, status) => api.patch(`/admissions/${id}/fee`, { status }).then((r) => r.data),
  scheduleInterview: (id, payload) => api.patch(`/admissions/${id}/interview`, payload).then((r) => r.data),
  scheduleAssessment: (id, payload) => api.patch(`/admissions/${id}/assessment`, payload).then((r) => r.data),
  recordDecision: (id, payload) => api.patch(`/admissions/${id}/decision`, payload).then((r) => r.data),
  getSchedule: (type, upcomingOnly) =>
    api.get("/admissions/schedule", { params: { type, upcomingOnly } }).then((r) => r.data),
};
