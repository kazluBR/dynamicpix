# ADR-004: Build and packaging

## Status

Accepted (completed in Task 7.1, 2026-12-10)

## Context

The v2.0.0 library must be distributed as ESM + CJS + UMD with type
declarations, built from TypeScript sources in `src/` (see spec § 2.2
and Task 7.1). The Phase 0 tooling decision picks a single bundler
with the smallest configuration that generates all three formats.

## Decision

Use **Vite** in library mode (`vite.config.ts`). `npm run build` runs
`vite build` first (emptying `dist/`), then emits declarations with
`tsc -p tsconfig.build.json`, a build-only config that includes
`src/` alone — the root `tsconfig.json` also covers tests and bench,
whose declarations must not leak into the package.

Vite was chosen over tsup/Rollup because its library mode covers
ESM + CJS + UMD natively, with no extra plugin, and it is also the
development server (`npm run dev`).

Package shape (Task 7.1):

- `dist/dynamicpix.mjs` (ESM), `dist/dynamicpix.cjs` (CJS) and
  `dist/dynamicpix.umd.js` (UMD, `DynamicPix` global for
  `<script>`/CDN use), plus the `.d.ts` tree rooted at
  `dist/index.d.ts`. Extensions are explicit because the package is
  `"type": "module"`: a CommonJS bundle named `.js` would be loaded
  as ESM by Node and fail.
- `package.json` carries `main`, `module`, `types`, `unpkg`/
  `jsdelivr`, an `exports` map (`types`/`import`/`require`, plus
  `./package.json`) and `files: ["dist"]`. There is deliberately no
  `default` export condition: npm normalizes the published
  `package.json`, and a `default` condition sorted before `import`
  would make Node resolve the UMD bundle for ESM consumers, which
  then find no named exports — caught by the package smoke test.
- `dist/` is generated, never versioned. The hand-versioned v1
  files (`dist/nonogram.js`, `dist/editor.js` and the
  `dist/*/1.x.y/*-min.js` minified builds) were removed in Task 7.1;
  v1 remains preserved byte-for-byte in the `v1.2.3` tag (the
  working copy in `src/legacy/` was removed in Task 7.5, after
  verifying the tag against it).
- The public surface is `Nonogram`, `Editor` and the public types
  re-exported by `src/index.ts` — internal helpers (assert
  utilities, renderer/input contracts) are not exported.
- `prepack` runs the build, so `npm pack` and publishing always
  ship fresh artifacts. Nothing is published by Task 7.1 itself.

## Consequences

- `npm run test:package` (`tests/package/verify-package.mjs`) packs
  the library, installs the tarball into a throwaway consumer
  outside the repository, and imports it as ESM, as CJS, as a UMD
  global, and from a strict TypeScript consumer — the packaging
  contract cannot silently regress.
- The `bench` script uses `tsx` (installed as a dev dependency), so
  the benchmark harness can run TypeScript directly from Phase 2 on.
