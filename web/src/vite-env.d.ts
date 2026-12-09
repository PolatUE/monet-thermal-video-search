/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "mock" selects the mock data layer; otherwise the real API. */
  readonly VITE_DATA?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
