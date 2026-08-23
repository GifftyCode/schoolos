import { api } from "./axios";

export const reportCardApi = {
  get: (studentId, params) => api.get(`/report-cards/${studentId}`, { params }).then((r) => r.data),
  update: (studentId, payload) => api.patch(`/report-cards/${studentId}`, payload).then((r) => r.data),
  publish: (studentId, payload) => api.patch(`/report-cards/${studentId}/publish`, payload).then((r) => r.data),
};
