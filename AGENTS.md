# AGENTS.md — DynamicPix

> Guide for agents (and humans) working in this repository.
> Read this file before starting any task. If a rule here
> conflicts with the v2.0.0 spec (`spec-v2-dynamicpix.md`), the spec
> wins and the divergence must be recorded here and in CHANGELOG.md.
>
> Language: everything in this repository is in English — code
> comments, documentation, error messages and commits. Portuguese
> applies only to Archy's planning documents (plan and spec),
> which live outside the repository and are never committed.

## Project vision

DynamicPix is a JavaScript/TypeScript library for creating and playing
nonograms, embeddable in other projects and for the community.

- **Nonogram:** a grid with numeric clues; the player paints cells
  to reveal the picture.
- **Editor:** an empty grid where the author draws the puzzle and generates the JSON.
- **Puzzle JSON format:** `{colors, settings, points,
horizontalNumbers, verticalNumbers}`. Never change this format
  without a decision recorded in an ADR and in the migration guide.
- **Current version in development:** 2.0.0. v1 was pure ES6,
  with no build, no tests and no npm, rendered in SVG.
  v2 is TypeScript, with an in-memory model, Canvas 2D rendering,
  tests, build, CI and npm publishing.

## How to run, test and build

Development requires Node.js 24 (see `.nvmrc`; `devEngines` in
`package.json` enforces it for contributors). Run `nvm use` (or
your version manager's equivalent) before installing.

```bash
npm ci                # installs the exact dependencies from the lockfile
npm run dev           # development server
npm run build         # Vite library mode + declarations; ESM + CJS + UMD + .d.ts in dist/
npm run test:package  # packs and imports the tarball as ESM/CJS/UMD/TS consumer
npm test              # Vitest (unit tests)
npm run test:watch    # Vitest in watch mode
npm run test:e2e      # Playwright (browser tests)
npm run bench         # benchmark harness (bench/)
npm run lint          # ESLint in src, tests, bench, examples
npm run format        # Prettier (write)
```

Complete validation after each task:

```bash
npm ci && npm run lint && npm test && npm run build
```

If any command fails, the task is not done. Never move forward
with a failing test. Never commit with a failing test.

## Git workflow (Gitflow)

- **Branches:** `master` is production (only released code).
  `development` is integration (where v2.0.0 work accumulates).
  Work happens on `feature/<task-id>-<short-topic>` branches
  created from `development` (e.g. `feature/1.4-model`).
  `release/<version>` branches stabilize a release when needed.
  `hotfix/<topic>` branches are created from `master` and merged
  back to `master` **and** to `development`.
- **Per-task flow:** from up-to-date `development`, create the
  feature branch, commit there (one commit per task, message in
  English: `v2: phase <n> task <x.y> - <short objective>`), push
  the branch and open a **PR to `development`**. Merge only with
  green CI. Delete the feature branch after the merge.
- **Never commit directly to `development` or `master`.**
  Never open a PR to `master` — except the release PR
  `development` → `master`, the only PR whose base is `master`.
- **Pre-releases:** tags `v2.0.0-alpha.0`, `v2.0.0-beta.1`,
  `v2.0.0-rc.1` are created on `development` commits and published
  by `prerelease.yml` with npm dist-tag `next`
  (`npm install dynamicpix@next`) and a GitHub pre-release.
- **Official release:** only via the merged PR `development` →
  `master`, then tag `vX.Y.Z` on `master`. `release.yml` publishes
  with dist-tag `latest` and creates a stable GitHub Release.
  Never publish an official release from `development`,
  from a `feature/*` branch, or from a direct push.
- **Publishing guards (Task 7.3):** both publishing workflows
  refuse to run when the tag does not match the `package.json`
  version or when the tagged commit is not on the expected branch
  (`development` for pre-releases, `master` for releases), and
  they publish only after install, lint, unit tests and build
  pass in the same run. The npm token comes from the `NPM_TOKEN`
  GitHub secret — never commit a token or credential, and never
  run `npm publish` by hand. The unscoped npm name `dynamicpix`
  was verified as available on 2026-12-10.
- **One commit per task:** fold fixes made while working on a task
  into the task's commit before the first push whenever possible,
  instead of stacking small fix commits. Do not use
  `git commit --amend`: this clone has no push credential, so it
  cannot `git push --force-with-lease`, and the GitHub connector
  stacks commits instead of rewriting history. After the push,
  small fixes go in as additional commits on the task's
  `feature/*` branch.
- **Branch protection:** `development` and `master` require a pull
  request, green CI status checks, and up-to-date branches before
  merging. If you cannot configure this in GitHub, record in
  `CHANGELOG.md` that manual branch-protection setup is pending
  and follow the flow by discipline until the author configures it.

## Structure

```
src/
  index.ts                 # single barrel: Nonogram, Editor, v1 state pair, toCellIndex, public types
  nonogram.ts              # Nonogram facade (game)
  editor.ts                # Editor facade (creation)
  facade-session.ts        # internal shared facade wiring (model + history + renderer stub)
  core/                    # pure domain — NEVER imports DOM, Canvas, render, input or a11y
    types.ts               # all domain types
    model.ts               # in-memory state (Uint8Array)
    clues.ts               # horizontal/verticalNumbers computation
    validate.ts            # incremental validation per row/column
    history.ts             # undo/redo by snapshot, with a limit (default 100)
    parse.ts               # input validation (parsePuzzle)
    state.ts               # PuzzleState construction (single site, Task 3.5 gate)
  render/                  # Canvas 2D — 1 canvas per instance
    renderer.ts            # Renderer interface
    canvas-renderer.ts     # base: DPR, dirty-region, resize
    nonogram-renderer.ts   # nonogram drawing
    color-palette.ts       # HTML color palette buttons (multi-color)
    zoom-controls.ts       # HTML zoom buttons (canvas scale)
    pencil-cursor.ts       # v1 pencil cursor filled with the selected color
    editor-renderer.ts     # editor drawing
    editor-controls.ts     # HTML editor size arrows (no clear button; Editor.clear() is host-wired)
    contrast.ts            # WCAG contrast math for clue/calculated text
  input/                   # input — translates events into domain commands
    pointer.ts             # InputHandler contract + pure pointer translation (no listeners)
    pointer-handler.ts     # Pointer Events (mouse, touch, pen)
    local-gesture.ts       # one local drag as a preview transaction (commit on release)
    keyboard.ts            # keyboard (arrows, Space/Enter, X, Ctrl+Z)
  a11y/                    # accessibility — ARIA layer + text fallback (not in 2.0.0; future undecided, ADR-001 revision)
  compat/                  # no legacy shim adopted (Task 7.2 decision; see migration guide)
  legacy/                  # intact copy of v1, reference only — outside compilation
tests/
  core/*.test.ts           # unit tests for the model (Vitest)
  nonogram.test.ts         # Nonogram facade delegation tests
  editor.test.ts           # Editor facade delegation tests
  render/*.test.ts         # renderer tests
  input/*.test.ts          # pure input translation tests
  e2e/*.spec.ts            # Playwright: play, edit, a11y, responsive, multi-instance
  package/                 # npm pack smoke test (ESM/CJS/UMD/TS consumer)
  fixtures/*.json          # mario.json, pikachu.json, state-v1.json
bench/                     # benchmark harness (not production code)
examples/                  # simple, responsive pages (not a full app)
docs/
  adr/                     # architecture decisions (001-canvas-2d, 002-typescript, ...)
  migration-v1-to-v2.md    # migration guide
dist/                      # GENERATED by the build — never commit its contents
```

## TypeScript code conventions

- **Strict TypeScript:** `strict: true`, `noUncheckedIndexedAccess: true`,
  `exactOptionalPropertyTypes: true`, `isolatedDeclarations: true`,
  `isolatedModules: true`, `verbatimModuleSyntax: true`,
  `strictFunctionTypes: true`, `skipLibCheck: true`.
  No `any` (explicit or implicit) in new code.
  External input is `unknown` + narrowing, never `any`.
  No `enum`, `const enum`, `namespace` or parameter properties.
  Types only via `import type`; `switch` over a union ends with
  `assertNever`; `CellIndex` is branded.
- **Explicit return types** on every exported function.
- **Interfaces, not intersections:** object types and public contracts
  are `interface`. `type X = A & B & C` to model objects is forbidden.
- **Small unions:** at most 5 members. Use a discriminated union
  with `kind` when more cases are needed.
- **No deeply nested generics:** maximum depth 2.
  Extract named aliases.
- **Conditional types:** never inline in a public signature. Extract
  to a named alias in `src/core/types.ts`.
- **Formatting:** Prettier — 2-space tab, no semicolons,
  single quotes. Do not change without an ADR.
- **Names:** classes `PascalCase` (`Nonogram`, `Editor`,
  `CanvasRenderer`); functions and variables `camelCase`; files
  `kebab-case.ts`; tests `*.test.ts`; E2E `*.spec.ts`.
- **Modules:** one module = one responsibility. A file with more
  than ~300 lines must be justified or split. Single barrel:
  only `src/index.ts` re-exports (for external consumers).
  Internal code imports directly from the source file, never from the barrel.
  No `export *` outside it. No circular imports.
- **Comments:** comment the _why_, not the _what_. Every `// TODO`
  needs an issue or a task in the spec; a `TODO` without a reference is
  forbidden on merge.
- **Language of code and documentation:** everything in this
  repository is in English — identifiers, code comments, error
  messages, README, CHANGELOG, migration guide, docs, ADRs and
  commits. No Portuguese goes into the repository.

## Architecture patterns

- **Model before rendering.** State lives in memory
  (`Uint8Array`, 1 byte per cell). The renderer only draws
  the model. `src/core/` never imports DOM or Canvas.
- **Shared core.** Editor and nonogram share the same
  core in `src/core/`. Do not duplicate domain logic. Fix
  in one place only.
- **Canvas 2D, 1 element per instance.** Dirty-region redraw.
  Hit-test by math, O(1). Batching with
  `requestAnimationFrame` (at most 1 redraw per frame).
  Unified Pointer Events. `ResizeObserver` + DPR.
- **Isolation per instance.** The constructor receives the `container`.
  No global IDs, no `document.body.on*`, no
  `getElementsByTagName`. `destroy()` removes listeners, disconnects
  the `ResizeObserver`, cancels the frame and releases references.
- **Bounded memory.** Undo history with a configurable limit
  (default 100), by `Uint8Array` snapshot. Never serialize
  DOM/SVG for undo. Never keep an unbounded array. Listeners
  via one `AbortController` per instance; timers (e.g. long-press)
  with a stored ID and cleaned up in `destroy()`; per-object metadata
  in `WeakMap`, never in `Map`. No spread in hot loops;
  repeated lookups with `Set`/`Map`.
- **Accessibility.** Keyboard play/editing, visible cell focus and
  WCAG contrast for board text ship in 2.0.0 (Tasks 6.2/6.3). The
  full ARIA layer + textual clue fallback was implemented (PR #72),
  tested with VoiceOver by Lucas on 2026-12-10, found functional
  but too verbose without a large polishing effort, and removed
  from the 2.0.0 scope with its future undecided — no planned
  release and no commitment it will ship; see the ADR-001
  revision. Do not reintroduce
  live regions or clue fallback in 2.0.0 work; the closed PR's
  branch (`feature/6.3-aria-layer`) is the reference.
- **Keyboard (Task 6.2).** Arrow keys move the cell focus,
  holding `Space`/`Enter` paints and holding `X` marks (game
  only) — preview while held, arrows extend the segment, release
  commits, exactly like holding the mouse button; the first key
  pressed owns the gesture and losing focus mid-hold cancels it.
  `C`/`Shift+C` cycles the paint color, `Ctrl+Z` undoes,
  `Ctrl+Shift+Z` / `Ctrl+Y` redoes. Handlers attach to the
  instance container and only act when the event target is the
  container or its canvas; no global shortcuts. Keyboard
  paint/mark goes through the same `LocalGesture` preview/commit
  path as the pointer — never a second implementation.
- **Preserved contract.** JSON format, `getState`/`loadState` and
  `receiveMove` (`{action, color, squares: [{i, j, previousColor}]}`)
  do not change. Allowed breaking changes are in the spec (§ 1.7) and only with
  a migration guide.

## Do and don't

**Do:**

- Follow the spec task by task, in order, one at a time.
- Run the complete validation at the end of each task.
- Write the test before or together with the implementation (the test
  is part of the task, not optional).
- Update `CHANGELOG.md` (section `Unreleased`) at the end of
  each phase.
- Update this `AGENTS.md` in the same commit when a new, durable
  convention emerges.
- Check the repository before deciding when a spec datum diverges from reality. Do not invent data.

**Don't:**

- Do not implement anything outside a spec task.
- Do not break the preserved contract without a checkpoint and a migration
  guide.
- Do not use `any`, `alert`, `document.body.on*`, global IDs,
  `getElementById` per cell, `XMLSerializer`/`DOMParser`
  for undo, or one listener per cell.
- Do not commit `node_modules/`, generated `dist/`, or any token
  or credential.
- Do not commit directly to `development` or `master`, and do not
  open a PR to `master` except the release PR `development` →
  `master`.
- Do not publish to npm from a branch push. Publishing happens only
  via `prerelease.yml` (pre-release, dist-tag `next`) and
  `release.yml` (official release, dist-tag `latest`), triggered by tags.
- Do not leave a failing test, lint or build for "later".
- Do not add a new feature in v2.0.0. A new feature goes to
  v2.1+ as an issue.
- Do not use WebGL, OffscreenCanvas + Worker, or exotic optimization
  before measuring (see spec, § 1.4).

## How to validate each change

1. Run `npm ci && npm run lint && npm test && npm run build`.
2. Run the task-specific tests (unit and, when present,
   Playwright E2E).
3. Check the task's acceptance criteria in the spec, item by item.
4. Verify that `src/core/` does not import DOM/Canvas:
   search for `document`, `window`, `HTMLCanvasElement` and
   `HTMLElement` in `src/core/` — it must return zero matches.
5. Verify there is no duplicated domain logic between
   `Nonogram` and `Editor` (duplicate-snippet search).
6. Make one commit per task on a `feature/<task-id>-<topic>`
   branch created from `development`, message in English:
   `v2: phase <n> task <x.y> - <short objective>`.
   Ex.: `v2: phase 1 task 1.4 - implement in-memory model`.
   Open a PR to `development` and merge only with green CI.
   Fold fixes into the task's commit before the first push
   whenever possible, instead of stacking small fix commits.
   Do not use `git commit --amend`: this clone has no push
   credential, so it cannot `git push --force-with-lease`, and
   the GitHub connector stacks commits instead of rewriting
   history. After the push, small fixes go in as additional
   commits on the task's `feature/*` branch. Never rewrite
   commits already merged into `development` or `master`, and
   never use a fix commit to add new scope or another task.
   Re-run the full validation after any fix.
   Never commit directly to `development` or `master`.
7. Update `CHANGELOG.md` at the end of each phase.

## Recorded decisions

- Canvas 2D as the v2.0.0 renderer (ADR-001) — final
  decision only after the Phase 2 benchmark.
- Strict TypeScript + `isolatedDeclarations` + `isolatedModules`
  (ADR-002). `erasableSyntaxOnly` off and no project
  references — decisions justified in ADR-002.
- Shared core for editor × nonogram (ADR-003).
- Lightweight build (Vite or tsup/Rollup) generating ESM + CJS + UMD
  (ADR-004).
- Accessibility: keyboard, visible focus and contrast in v2.0.0;
  full ARIA layer + textual fallback removed from the 2.0.0 scope
  after real VoiceOver testing on 2026-12-10, with no committed
  future version (ADR-001 revision).
- Gitflow: PRs to `development`, never direct commits to
  `development`/`master`, pre-releases from `development`
  (dist-tag `next`), official release only via `development` →
  `master` (dist-tag `latest`) (ADR-007).
- No WebGL, no backend, no new features in v2.0.0
  (ADR-006).
