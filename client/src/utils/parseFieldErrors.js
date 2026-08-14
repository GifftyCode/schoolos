// The backend's `validate` middleware sends details as [{ field, message }].
// This turns that into { fieldName: message } so forms can show the error
// right under the specific input, not just a generic banner.
export function parseFieldErrors(err) {
  const details = err?.response?.data?.details;
  if (!Array.isArray(details)) return {};
  return details.reduce((acc, d) => {
    acc[d.field] = d.message;
    return acc;
  }, {});
}
