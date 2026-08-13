export function getErrorMessage(err) {
  return (
    err?.response?.data?.message ||
    (err?.response?.data?.details?.[0]?.message) ||
    err?.message ||
    "Something went wrong. Please try again."
  );
}
