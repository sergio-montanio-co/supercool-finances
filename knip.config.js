/** @type {import('knip').KnipConfig} */
module.exports = {
  // Two projects in one repo: the service and the demo frontend. Each has its
  // own package.json and its own tooling, so each is analysed on its own terms.
  workspaces: {
    '.': {
      // `main.ts` pulls in `app.module.ts` through a dynamic import, which knip
      // follows. Specs live both beside their code and under `src/test/`.
      entry: ['src/main.ts', 'src/**/*.spec.ts', 'src/**/*.e2e-spec.ts'],
      project: ['src/**/*.ts'],
    },
    web: {
      entry: ['src/styles/index.css', 'src/**/*.test.{ts,tsx}'],
      // The stylesheet is listed so `@import 'tailwindcss'` is followed;
      // without it Tailwind reads as an unused dependency.
      project: ['src/**/*.{ts,tsx,css}'],
    },
  },

  // Exports tagged `@public` are a deliberate part of a module's contract —
  // domain errors callers are meant to catch — even with no consumer yet.
  tags: ['-@public'],

  rules: {
    files: 'error',
    exports: 'error',
    types: 'error',
    dependencies: 'error',
    devDependencies: 'error',
  },
};
