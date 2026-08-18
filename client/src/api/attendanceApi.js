import { api } from "./axios";

export const attendanceApi = {
  getSheet: (classId, date) => api.get("/attendance", { params: { classId, date } }).then((r) => r.data),
  mark: (payload) => api.post("/attendance", payload).then((r) => r.data),
  getStudentHistory: (studentId, params) =>
    api.get(`/attendance/student/${studentId}`, { params }).then((r) => r.data),
  getMyHistory: (params) => api.get("/attendance/me", { params }).then((r) => r.data),
  getClassSummary: (classId, params) =>
    api.get(`/attendance/class/${classId}/summary`, { params }).then((r) => r.data),

  // Subject-level attendance — separate from the daily register, marked by
  // each subject's own teacher, used to catch "present at register but
  // skipped a subject" discrepancies.
  getSubjectSheet: (classId, subjectId, date) =>
    api.get("/attendance/subject", { params: { classId, subjectId, date } }).then((r) => r.data),
  markSubject: (payload) => api.post("/attendance/subject", payload).then((r) => r.data),
  getStudentSubjectHistory: (studentId, params) =>
    api.get(`/attendance/subject/student/${studentId}`, { params }).then((r) => r.data),
  getMySubjectHistory: (params) => api.get("/attendance/subject/me", { params }).then((r) => r.data),
};
