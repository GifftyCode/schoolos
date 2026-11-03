/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  /** Where the public website lives, if not on the API's own address. */
  readonly VITE_PUBLIC_SITE_URL?: string;
  readonly VITE_SCHOOL_NAME?: string;
  readonly VITE_SCHOOL_FULL_NAME?: string;
  readonly VITE_SCHOOL_TAGLINE?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
