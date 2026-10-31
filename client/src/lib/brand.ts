// Branding is configured per deployment (client .env) so the same build can be
// re-skinned for another school without code changes.
export const brand = {
  name: import.meta.env.VITE_SCHOOL_NAME || "Ivory Hall",
  fullName: import.meta.env.VITE_SCHOOL_FULL_NAME || "Ivory Hall International School",
  tagline: import.meta.env.VITE_SCHOOL_TAGLINE || "Where excellence meets possibility.",
} as const;
