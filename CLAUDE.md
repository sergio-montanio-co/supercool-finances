# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## AI-Assisted Development Rules

This project is part of a technical assessment.
All interactions with Claude Code must be honestly documented in:

`./docs/home-assesment/ai-sessions.md`

## AI usage rules

- Do not intentionally omit AI interactions from the session log.
- Do not modify or delete previous session log entries.
- Do not fabricate prompts, responses, or file changes.
- When a response causes file changes, the session log must identify the files changed and summarize the intent of those changes rather than copying entire source files into the log.
- The AI session log is part of the assessment and must remain an honest chronological record of AI assistance.
- Do not modify `./docs/home-assesment/ai-sessions.md` as part of normal development work.
- Only the AI session logging mechanism should append session entries.

## Commands

Package manager is **yarn** (`yarn.lock` is committed; there is no `package-lock.json`).

```bash
yarn install
yarn start:dev            # watch mode; serves on process.env.PORT ?? 3000
yarn build                # nest build -> dist/ (deleteOutDir is on)
yarn start:prod           # node dist/main
yarn lint                 # eslint over {src,apps,libs,test}/**/*.ts — note: runs with --fix
yarn format               # prettier --write over src/ and test/
yarn test                 # jest
yarn test:cov
```

Running a single test:

```bash
yarn test src/some.spec.ts       # by path
yarn test -t "test name"         # by test name
```

## Project state

This is a freshly generated NestJS 11 starter. `src/` contains only `main.ts` (bootstrap) and
`app.module.ts` (an empty root module — no controllers or providers yet). There is no domain code,
no database layer, and no `.env` handling. Architecture is still to be established; when adding
features, follow the standard Nest module-per-feature layout and register modules in `AppModule.imports`.

## Conventions and gotchas

- **Jest `rootDir` is `src`** and `testRegex` is `.*\.spec\.ts$` — unit tests live beside the code
  they test (`src/foo/foo.service.spec.ts`), not in a separate `test/` tree.
- **`yarn test:e2e` is currently broken**: it points at `./test/jest-e2e.json`, which does not exist.
  Create `test/` with that Jest config (and `*.e2e-spec.ts` files) before using it.
- **Prettier violations are ESLint errors** (`eslint-plugin-prettier/recommended`), so `yarn lint`
  reformats as part of linting. Prettier config: single quotes, trailing commas everywhere.
- **ESLint uses `recommendedTypeChecked`** with `projectService`, so lint requires the TS project to
  typecheck-resolve; new files must be reachable from `tsconfig.json`.
- **TypeScript is not fully strict**: `strictNullChecks` is on but `noImplicitAny` and
  `strictBindCallApply` are off, and `@typescript-eslint/no-explicit-any` is disabled. Modules are
  `nodenext` with `isolatedModules` and decorator metadata enabled.
- `README.md` is the unmodified NestJS starter README; it documents the framework, not this project.
