import { api } from "./axios";

export const authApi = {
  register: (payload) => api.post("/auth/register", payload).then((r) => r.data),
  login: (payload) => api.post("/auth/login", payload).then((r) => r.data),
  refresh: () => api.post("/auth/refresh").then((r) => r.data),
  logout: () => api.post("/auth/logout").then((r) => r.data),
  me: () => api.get("/auth/me").then((r) => r.data),
  changePassword: (payload) =>
    api.post("/auth/change-password", payload).then((r) => r.data),
  forgotPassword: (email) =>
    api.post("/auth/forgot-password", { email }).then((r) => r.data),
  resetPassword: (token, password) =>
    api.post("/auth/reset-password", { token, password }).then((r) => r.data),
  verifyEmail: (token) =>
    api.post("/auth/verify-email", { token }).then((r) => r.data),
  resendVerification: () =>
    api.post("/auth/resend-verification").then((r) => r.data),
};
