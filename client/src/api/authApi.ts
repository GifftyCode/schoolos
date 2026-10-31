import { api } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { Session } from "@/types/auth";

export interface RegisterPayload {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  phone?: string;
}

export const authApi = {
  register: (payload: RegisterPayload) =>
    api.post<ApiResponse<Session>>("/auth/register", payload).then((r) => r.data),
  login: (payload: { email: string; password: string }) =>
    api.post<ApiResponse<Session>>("/auth/login", payload).then((r) => r.data),
  refresh: () => api.post<ApiResponse<Session>>("/auth/refresh").then((r) => r.data),
  logout: () => api.post<ApiResponse<null>>("/auth/logout").then((r) => r.data),
  me: () => api.get<ApiResponse<{ user: Session["user"] }>>("/auth/me").then((r) => r.data),
  changePassword: (payload: { currentPassword: string; newPassword: string }) =>
    api.post<ApiResponse<null>>("/auth/change-password", payload).then((r) => r.data),
  forgotPassword: (email: string) =>
    api.post<ApiResponse<null>>("/auth/forgot-password", { email }).then((r) => r.data),
  resetPassword: (token: string, password: string) =>
    api.post<ApiResponse<null>>("/auth/reset-password", { token, password }).then((r) => r.data),
  verifyEmail: (token: string) =>
    api.post<ApiResponse<null>>("/auth/verify-email", { token }).then((r) => r.data),
  resendVerification: () =>
    api.post<ApiResponse<null>>("/auth/resend-verification").then((r) => r.data),
};
