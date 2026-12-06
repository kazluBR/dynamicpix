# ADR-004: Build and packaging

## Status

Proposed

## Context

The v2.0.0 library must be distributed as ESM + CJS + UMD with type
declarations, built from TypeScript sources in `src/` (see spec § 2.2
and Task 7.1). The Phase 0 tooling decision picks a single bundler
with the smallest configuration that generates all three formats.

## Decision

Use **Vite** in library mode (`vite.config.ts`), with `tsc` emitting
declarations first (`npm run build` runs `tsc` and then `vite build`).

Vite was chosen over tsup/Rollup because its library mode covers
ESM + CJS + UMD natively, with no extra plugin, and it is also the
development server (`npm run dev`).

## Consequences

- `vite build` runs with `emptyOutDir: false` so it does not wipe the
  `.d.ts` files emitted by `tsc` into `dist/`.
- The `bench` script uses `tsx` (installed as a dev dependency), so
  the benchmark harness can run TypeScript directly from Phase 2 on.
- This ADR is completed in Phase 7 (Task 7.1), when the packaging
  fields (`exports`, `main`, `module`, `types`, `files`) are finalized.
