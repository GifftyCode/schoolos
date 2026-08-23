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

  uploadDocument: (id, docName, file) => {
    const formData = new FormData();
    formData.append("file", file);
    return api
      .post(`/admissions/${id}/documents/${encodeURIComponent(docName)}/upload`, formData)
      .then((r) => r.data);
  },
  // Staff digitizing a document that arrived some other way (in person,
  // email, scan) — this auto-verifies since staff uploading it directly IS
  // the verification.
  uploadDocumentAsStaff: (id, docName, file) => {
    const formData = new FormData();
    formData.append("file", file);
    return api
      .post(`/admissions/${id}/documents/${encodeURIComponent(docName)}/upload/staff`, formData)
      .then((r) => r.data);
  },
  // Downloads via the authenticated axios instance (so the JWT header is
  // attached) rather than a plain <a href>, since a plain link can't carry
  // an Authorization header and these files aren't served from a public route.
  downloadDocument: async (id, docName, fileName) => {
    const response = await api.get(`/admissions/${id}/documents/${encodeURIComponent(docName)}/download`, {
      responseType: "blob",
    });
    const url = window.URL.createObjectURL(new Blob([response.data]));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName || docName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
  myDocuments: () => api.get("/admissions/my-documents").then((r) => r.data),
};
