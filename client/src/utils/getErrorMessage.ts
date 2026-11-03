import type { ApiErrorBody } from "@/types/api";

interface MaybeAxiosError {
  response?: { data?: Partial<ApiErrorBody> };
  message?: string;
  code?: string;
}

export function getErrorMessage(err: unknown): string {
  const e = err as MaybeAxiosError | null;
  // No answer at all (not even an error page) means the device can't reach the server.
  if (e && !e.response && (e.code === "ERR_NETWORK" || e.message === "Network Error")) {
    return "We can't reach the school's system. Check your internet connection and try again.";
  }
  return (
    e?.response?.data?.message ||
    e?.response?.data?.details?.[0]?.message ||
    e?.message ||
    "Something went wrong. Please try again."
  );
}
