/** @type {import('knip').KnipConfig} */
module.exports = {
  // What the codebase is reachable *from*. Anything under `project` that no
  // entry point can reach (directly or transitively) is an unused file.
  entry: [
    // The running application. `main.ts` pulls in `app.module.ts` through a
    // dynamic `await import()`, which knip follows.
    'src/main.ts',
    // Jest runs with `rootDir: src` and `testRegex: .*\.spec\.ts$`, so specs
    // live both beside the code they test and under `src/test/`. Both layouts
    // are covered by this one pattern.
    'src/**/*.spec.ts',
  ],

  // Only application code is analysed. Repo tooling (`scripts/`, config files)
  // is still read by knip's plugins to resolve dependencies, but its files are
  // not themselves subject to the unused-file check.
  project: ['src/**/*.ts'],

  ignoreDependencies: [
    // Express ships no types of its own and `@nestjs/platform-express`'s .d.ts
    // files import from 'express', so this is required to typecheck even though
    // nothing in `src/` imports it directly.
    '@types/express',
    // Reserved for the e2e suite the `test:e2e` script already points at. That
    // suite (`test/jest-e2e.json` + `*.e2e-spec.ts`) has not been written yet;
    // drop these two entries if the e2e layer is abandoned instead.
    'supertest',
    '@types/supertest',
  ],

  // Exports tagged `@public` are a deliberate part of a module's contract (for
  // example domain errors that callers are meant to catch) and are exempt from
  // the unused-export check even while no consumer exists yet.
  tags: ['-@public'],

  // The three checks this gate exists for. Knip's remaining rules keep their
  // defaults, which are also errors.
  rules: {
    files: 'error',
    exports: 'error',
    types: 'error',
    dependencies: 'error',
    devDependencies: 'error',
  },
};
