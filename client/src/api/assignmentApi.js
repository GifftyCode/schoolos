import { api } from "./axios";

export const assignmentApi = {
  list: (params) => api.get("/assignments", { params }).then((r) => r.data),
  get: (id, params) => api.get(`/assignments/${id}`, { params }).then((r) => r.data),
  create: (payload) => api.post("/assignments", payload).then((r) => r.data),
  update: (id, payload) => api.patch(`/assignments/${id}`, payload).then((r) => r.data),

  // `payload` may be a plain object (text/link) or FormData (with files).
  submit: (id, payload) => api.post(`/assignments/${id}/submissions`, payload).then((r) => r.data),
  addAttachments: (id, files) => {
    const form = new FormData();
    files.forEach((f) => form.append("files", f));
    return api.post(`/assignments/${id}/attachments`, form).then((r) => r.data);
  },
  removeAttachment: (id, fileId) => api.delete(`/assignments/${id}/attachments/${fileId}`).then((r) => r.data),
  mySubmission: (id) => api.get(`/assignments/${id}/my-submission`).then((r) => r.data),
  listSubmissions: (id) => api.get(`/assignments/${id}/submissions`).then((r) => r.data),
  grade: (id, studentId, payload) =>
    api.patch(`/assignments/${id}/submissions/${studentId}`, payload).then((r) => r.data),
};
