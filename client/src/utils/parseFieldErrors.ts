import type { FieldIssue } from "@/types/api";

// The backend's `validate` middleware sends details as [{ field, message }].
// This turns that into { fieldName: message } so forms can show the error
// right under the specific input, not just a generic banner.
export function parseFieldErrors(err: unknown): Record<string, string> {
  const details = (err as { response?: { data?: { details?: unknown } } })?.response?.data?.details;
  if (!Array.isArray(details)) return {};
  return (details as FieldIssue[]).reduce<Record<string, string>>((acc, d) => {
    acc[d.field] = d.message;
    return acc;
  }, {});
}
