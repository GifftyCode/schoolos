import { api } from "./axios";

export const settingsApi = {
  get: () => api.get("/settings").then((r) => r.data),
  update: (payload) => api.patch("/settings", payload).then((r) => r.data),
  updateGradingBands: (gradingBands) =>
    api.patch("/settings/grading-bands", { gradingBands }).then((r) => r.data),
  createAcademicYear: (payload) =>
    api.post("/settings/academic-years", payload).then((r) => r.data),
  activateAcademicYear: (yearId) =>
    api.patch(`/settings/academic-years/${yearId}/activate`).then((r) => r.data),
  addTerm: (yearId, payload) =>
    api.post(`/settings/academic-years/${yearId}/terms`, payload).then((r) => r.data),
};
