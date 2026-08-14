import { api } from "./axios";

export const classApi = {
  list: (params) => api.get("/classes", { params }).then((r) => r.data),
  get: (id) => api.get(`/classes/${id}`).then((r) => r.data),
  create: (payload) => api.post("/classes", payload).then((r) => r.data),
  update: (id, payload) => api.patch(`/classes/${id}`, payload).then((r) => r.data),
  setTeacher: (id, staffId) => api.patch(`/classes/${id}/teacher`, { staffId }).then((r) => r.data),
  addSubject: (id, payload) => api.post(`/classes/${id}/subjects`, payload).then((r) => r.data),
  removeSubject: (id, subjectId) =>
    api.delete(`/classes/${id}/subjects/${subjectId}`).then((r) => r.data),
  getStudents: (id) => api.get(`/classes/${id}/students`).then((r) => r.data),
  addStudent: (id, studentId) =>
    api.post(`/classes/${id}/students`, { studentId }).then((r) => r.data),
  removeStudent: (id, studentId) =>
    api.delete(`/classes/${id}/students/${studentId}`).then((r) => r.data),
};
