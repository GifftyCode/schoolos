/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_SCHOOL_NAME?: string;
  readonly VITE_SCHOOL_FULL_NAME?: string;
  readonly VITE_SCHOOL_TAGLINE?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
