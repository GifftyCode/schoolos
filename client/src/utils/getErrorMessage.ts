import type { ApiErrorBody } from "@/types/api";

interface MaybeAxiosError {
  response?: { data?: Partial<ApiErrorBody> };
  message?: string;
}

export function getErrorMessage(err: unknown): string {
  const e = err as MaybeAxiosError | null;
  return (
    e?.response?.data?.message ||
    e?.response?.data?.details?.[0]?.message ||
    e?.message ||
    "Something went wrong. Please try again."
  );
}
