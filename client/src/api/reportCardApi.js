import { api } from "./axios";

export const reportCardApi = {
  get: (studentId, params) => api.get(`/report-cards/${studentId}`, { params }).then((r) => r.data),
  update: (studentId, payload) => api.patch(`/report-cards/${studentId}`, payload).then((r) => r.data),
  sign: (studentId, payload) => api.post(`/report-cards/${studentId}/sign`, payload).then((r) => r.data),
  unsign: (studentId, payload) => api.delete(`/report-cards/${studentId}/sign`, { data: payload }).then((r) => r.data),
  signClass: (payload) => api.post("/report-cards/sign-class", payload).then((r) => r.data),
  publish: (studentId, payload) => api.patch(`/report-cards/${studentId}/publish`, payload).then((r) => r.data),
};
