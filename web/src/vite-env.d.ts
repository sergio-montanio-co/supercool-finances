/// <reference types="vite/client" />

interface ImportMetaEnv {
  // Whether the API this build talks to runs with DEMO_MODE on. Only the
  // demo-only controls read it; see src/lib/demo-mode.ts.
  readonly VITE_DEMO_MODE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
