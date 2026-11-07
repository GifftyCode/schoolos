import { api, refreshAccess } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { LoginResult, Session } from "@/types/auth";

export interface RegisterPayload {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  phone?: string;
  language?: string;
}

export const authApi = {
  register: (payload: RegisterPayload) =>
    api.post<ApiResponse<Session>>("/auth/register", payload).then((r) => r.data),
  login: (payload: { email: string; password: string }) =>
    api.post<ApiResponse<LoginResult>>("/auth/login", payload).then((r) => r.data),
  verifyTwoFactor: (payload: { challengeToken: string; code: string }) =>
    api.post<ApiResponse<Session & { backupCodesLeft: number }>>("/auth/2fa/verify", payload).then((r) => r.data),
  refresh: () => refreshAccess<ApiResponse<Session>>().then((r) => r.data),
  logout: () => api.post<ApiResponse<null>>("/auth/logout").then((r) => r.data),
  me: () => api.get<ApiResponse<{ user: Session["user"] }>>("/auth/me").then((r) => r.data),
  setLanguage: (language: string) =>
    api.put<ApiResponse<{ user: Session["user"] }>>("/auth/language", { language }).then((r) => r.data),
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

export interface TwoFactorStatus { enabled: boolean; required: boolean; enabledAt: string | null; backupCodesLeft: number }
export const twoFactorApi = {
  status: () => api.get<ApiResponse<TwoFactorStatus>>("/auth/2fa/status").then((r) => r.data.data),
  setup: () => api.post<ApiResponse<{ secret: string; uri: string; qr: string }>>("/auth/2fa/setup").then((r) => r.data.data),
  enable: (code: string) => api.post<ApiResponse<{ backupCodes: string[] }>>("/auth/2fa/enable", { code }).then((r) => r.data.data),
  disable: (password: string, code: string) => api.post<ApiResponse<null>>("/auth/2fa/disable", { password, code }).then((r) => r.data),
  renewBackupCodes: (code: string) => api.post<ApiResponse<{ backupCodes: string[] }>>("/auth/2fa/backup-codes", { code }).then((r) => r.data.data),
  reset: (userId: string) => api.post<ApiResponse<null>>(`/auth/2fa/reset/${userId}`).then((r) => r.data),
};
