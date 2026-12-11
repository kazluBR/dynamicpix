# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

In v1, the nonogram and the editor were versioned separately: the
nonogram is at 1.2.3 and the editor is at 1.0.0. The repository tag
`v1.2.3` is a snapshot of the whole repository at that HEAD, containing
both files together (nonogram 1.2.3 + editor 1.0.0); it does not mean
the editor is at 1.2.3.

## [Unreleased]

## [2.0.0] - 2026-12-10

### Added

- TypeScript tooling and build (Task 0.2, PR #33): `package.json`
  (`dynamicpix` 2.0.0-alpha.0), `tsconfig.json` with the strict values
  from the spec, Vite in library mode (ESM + CJS + UMD), Vitest,
  `vitest.config.ts` with `passWithNoTests`, placeholder `src/index.ts`
  entry point, `.gitignore`, and the ADR-004 skeleton.
- ESLint and Prettier (Task 0.3, PR #34): `.eslintrc.cjs` with the
  spec rules and `.prettierrc` (2 spaces, no semicolons, single quotes).
- CI workflow `.github/workflows/ci.yml` (Task 0.4): GitHub Actions
  runs `npm ci && npm run lint && npm test && npm run build` on
  `pull_request` to `development` and `master` and on `push` to
  `feature/*`, `release/*` and `hotfix/*`, with Node 20.
- Changelog and ADR skeletons (Task 0.6): this file and
  `docs/adr/001-canvas-2d.md`, `docs/adr/002-typescript.md`,
  `docs/adr/007-gitflow.md`.
- v1 code preserved as a working copy (Task 0.5): `dist/nonogram.js`
  and `dist/editor.js` copied byte-for-byte to `src/legacy/`, plus
  the empty target structure in `src/`, `tests/` and `bench/`.
- Agent guide (Task 0.7, PR #38): `AGENTS.md` at the repository
  root, in English, with the complete content from spec section 6
  (vision, how to run/test/build, Gitflow, structure, TypeScript
  conventions, architecture patterns, do and do-not, validation,
  recorded decisions).
- In-memory domain model (Phase 1, Tasks 1.1-1.7, PRs #41-#47):
  `src/core/types.ts` and `src/core/assert.ts` (Task 1.1, PR #41)
  with all section 2.4 domain types (`PuzzleJson`, `ClueSet`,
  `PuzzleState`, `PuzzleModel`, `Move`, branded `CellIndex`) and
  `assertNever`/`assertDefined`; `src/core/parse.ts` (Task 1.2,
  PR #42) with `parsePuzzle`, `isPuzzleJson`, `assertPuzzleJson`
  and `toCellIndex`, and typed `PuzzleParseError` codes
  (`INVALID_COLORS`, `INVALID_SETTINGS`, `INVALID_POINTS`,
  `DIMENSION_MISMATCH`); `src/core/clues.ts` (Task 1.3, PR #43)
  with pure `computeClues` reproducing the v1 clue semantics
  exactly; `src/core/model.ts` (Task 1.4, PR #44) with
  `PuzzleModel` and `createModel`, grid in `Uint8Array` indexed
  `j * width + i`, marks as an independent second `Uint8Array`,
  `paint`/`mark`/`unmark` returning `Move` and exact
  `toState`/`loadState` round-trip; `src/core/validate.ts`
  (Task 1.5, PR #45) with pure `validateCell` (O(row + column))
  and `validateAll`, and line states `valid`/`invalid`/
  `incomplete`; `src/core/history.ts` (Task 1.6, PR #46) with
  `History` (`push`/`undo`/`redo`/`clear`, configurable
  `maxHistory`, default 100) by defensive-copy snapshots;
  `tests/fixtures/` (Task 1.7, PR #47) with `mario.json` and
  `pikachu.json` as byte-for-byte copies of the v1 examples,
  `state-v1.json` generated in the v1 `getState` format, and the
  model integration tests in `tests/core/fixtures.test.ts`.
- 118 domain tests in `tests/core/` (2 + 26 + 14 + 24 + 25 + 12
  - 15 across Tasks 1.1-1.7), all passing.
- Reproducible benchmark harness and Phase 2 measurements
  (Tasks 2.1-2.3, PRs #49-#51): `bench/bench.ts` with a
  `BenchmarkDriver` interface and a model driver (Phase 1 core,
  0 DOM nodes), `bench/puzzles.ts` with a deterministic puzzle
  generator (seeded mulberry32, no `Math.random()`), fixed
  scenarios 20x20, 30x30, 50x50 and editor-max (125x50) and
  fixed metrics (mount, move, drag, resize, DOM nodes, undo
  memory), readable and JSON output (`npm run bench`); a browser
  runner `bench/browser-bench.ts` (`npm run bench:v1`) measuring
  the v1 legacy in real Chrome (Playwright/Chrome for Testing)
  with the same scenarios and metric definitions, results in
  `bench/results/v1-baseline.json` and the v1 vs. Canvas table in
  `docs/adr/001-canvas-2d.md`; a disposable Canvas prototype
  `bench/canvas-prototype.ts` (grid + paint + dirty-region redraw
  only, never imported by `src/`), measured with
  `npm run bench:canvas`, results in
  `bench/results/canvas-prototype.json`.
- 28 benchmark tests in `tests/bench/` (8 harness smoke tests,
  13 v1-baseline tests, 7 canvas-prototype tests); 146 tests
  passing in total.
- Shared core consolidation (Task 3.1): every domain function that
  existed in the v1 nonogram and/or editor now lives exactly once
  in `src/core/`, on the Phase 1 model, each with an English origin
  comment naming the legacy source. New `src/core/events.ts` with
  `applyMove` / `revertMove` — the domain half of v1
  `makeMove` / `undoMove`, preserving the exact `receiveMove`
  payload shape `{action, color, squares: [{i, j, previousColor}]}`;
  the DOM `CustomEvent` dispatch and the `onMove` callback belong
  to the facade (Task 3.4), since the core never imports the DOM.
  `PuzzleModel` gained `freeze` / `unfreeze` / `isFrozen`,
  `setColors` (palette replacement) and `solve`, plus the
  standalone `toPuzzleJson(model, gridLength)` — the editor's
  `generateJson`, rebuilding the color list from the cells in
  scan order and recomputing clues. `src/core/parse.ts` gained
  `serializeState` / `parseState`, the exact v1 `getState` /
  `loadState` saved-state string pair, moved out of the test
  helpers where they previously lived; malformed state strings
  throw the new typed code `INVALID_STATE`. The public barrel
  `src/index.ts` is unchanged: the public API (`Nonogram`,
  `Editor`) lands with the facades in Task 3.4.
- 23 new core tests (6 events, 12 model, 5 parse; the fixtures
  suite now exercises the core serialization instead of local
  helpers); 169 tests passing in total.
- Renderer contract (Task 3.2): `src/render/renderer.ts` with the
  `Renderer` and `DirtyRegion` interfaces from spec section 2.4 and
  the per-method contract documented in English — `draw(null)`
  redraws everything, `draw(dirty)` redraws only that cell region,
  `hitTest` returns `null` outside the grid, and `destroy()`
  releases every resource the renderer owns. `DirtyRegion`
  coordinates are in cells, not pixels, matching the Phase 4
  dirty-region rule. No Canvas implementation yet (Phase 4), and no
  file in `src/core/` imports `src/render/`: the dependency stays
  one-way, with renderers importing core types and the facades
  (Task 3.4) wiring a concrete renderer to the shared core.
- 3 renderer contract tests in `tests/render/renderer.test.ts`
  (a mock implementing `Renderer` accepted through the contract,
  hit-test positions consumed by the core model with `null` outside
  the grid, and an incomplete renderer rejected at compile time);
  172 tests passing in total.
- Pointer input contract and pure translation (Task 3.3):
  `src/input/pointer.ts` with the `InputCommand` /
  `InputCommandKind` types from spec section 2.4, the `InputHandler`
  attach/detach contract, and `translatePointerInput`, a pure
  function from a DOM-free pointer snapshot (coordinates, button,
  buttons bitmask, modifiers, pointer type, phase) plus explicit
  context (grid geometry, selected color, dragging and long-press
  state) to an `InputCommand` or `null`. Primary button paints,
  secondary button and touch long-press mark, pen eraser unmarks,
  Ctrl/Meta + primary marks, an active drag reports `drag` cells,
  and points outside the grid (including clue areas) return `null`.
  No listeners yet: the concrete Pointer Events handler, with
  pointer capture and long-press timing, arrives in Phase 4
  (`src/input/pointer-handler.ts`). Naming divergence from spec
  section 2.4, recorded: section 2.4 calls the attach/detach
  contract `PointerHandler` in `pointer-handler.ts`, while Task 3.3
  asks for interface plus pure translation in `pointer.ts`; the
  contract is named `InputHandler` here, keeping `PointerHandler`
  free for the concrete Phase 4 listener class. `AGENTS.md`
  structure updated with `src/input/pointer.ts` and
  `tests/input/*.test.ts`.
- 13 pointer translation tests in `tests/input/pointer.test.ts`
  (mouse, touch and pen painting/marking/unmarking, drag, outside
  the grid, gesture ends, invalid geometry, command-to-move-action
  mapping, and the `InputHandler` contract);
  185 tests passing in total.
- Thin facades (Task 3.4): `src/nonogram.ts` (`Nonogram`) and
  `src/editor.ts` (`Editor`) with the public API from spec
  section 2.4, delegating everything to the shared core through
  the new internal `src/facade-session.ts` — the composed model +
  history, palette selection state, zoom, the recording renderer
  stub (real Canvas renderers arrive in Phases 4-5) and the
  init / undo / redo / `getState` / `loadState` / `destroy`
  plumbing exist exactly once instead of duplicated per facade.
  The game validates against the solution (`check` / `solve`),
  relays moves (`makeMove` / `undoMove`, never re-emitted, as in
  v1) and reports locally originated moves via `onMove` plus the
  preserved `receiveMove` CustomEvent; `onFinish` replaces the v1
  `alert` and fires once per transition into the solved state.
  The editor loads `points` as the drawing, resizes the square
  grid preserving the overlap (`setGridLength`), replaces the
  palette by index (`setPalette`) and generates the v1 puzzle JSON
  (`generateJson`, reproducing the Mario fixture exactly);
  `onChange` fires with the generated JSON after every change.
  `src/index.ts` now exports `Nonogram`, `Editor`, their options
  and the public types. Decisions and divergences are recorded
  under Notes (Task 3.4).
- 18 facade delegation tests in `tests/nonogram.test.ts` and
  `tests/editor.test.ts` (init through the core, move relaying and
  history, `receiveMove` emission contract, `onFinish`
  transitions, `generateJson` v1 format, resize, palette,
  `onChange`, lifecycle errors); 203 tests passing in total.
- Phase 3 duplication gate (Task 3.5): the whole `src/` surface
  except `src/legacy/` (`nonogram.ts`, `editor.ts`,
  `facade-session.ts`, `core/`, `render/`, `input/`) was scanned
  for duplicated code — normalized duplicate-block search
  (blocks of 4+ code lines across different files), identical-line
  search, definition-name search — plus a manual review of the
  functions extracted in Task 3.1 and of both facades. One real
  duplication was found and fixed in this task: the `PuzzleState`
  object literal was assembled independently in five places
  (model `toState`, history defensive copy, saved-state parser,
  facade session points-as-state, editor resize). Construction
  now lives once in the new `src/core/state.ts`
  (`createPuzzleState`, empty marks and zero history by default)
  and every site goes through it. After the fix the block scan
  finds a single remaining cross-file block: the `getState` /
  `loadState` one-line delegations in the two facades — public
  API surface delegating to the shared session, not duplicated
  domain logic. No domain function exists in two places; the
  facades hold only what is specific to each product. The full
  verification record is under Notes (Phase 3 gate).
- 3 state construction tests in `tests/core/state.test.ts`
  (empty-marks/zero-history defaults, explicit marks and history,
  arrays stored without copying); 206 tests passing in total.
- Node 24 tooling migration (Task 3.6): development and CI move
  from Node 20 (end-of-life since 2026-04-30) to Node 24
  (Maintenance LTS, supported until 2028-04-30). `.nvmrc` pins
  `24` as the single source of truth and `devEngines.runtime` in
  `package.json` requires Node `^24.0.0` with `onFail: "error"`
  for contributors; no `engines` field is added, so consumers of
  the browser library are unaffected. This closes the pending
  decision recorded under Notes (Task 0.4): the CI warning that
  Node.js 20 is deprecated on the runners and the workflow kept
  Node 20 "until a decision to upgrade is recorded" — this is
  that decision. The workflow side (`actions/checkout@v7` and
  `actions/setup-node@v7`, both on the Node 24 action runtime,
  plus `node-version-file: .nvmrc` in `.github/workflows/ci.yml`)
  is committed by the maintainer on this branch, since the GitHub
  App has no Workflows permission. No dependency was upgraded
  in this task and `package-lock.json` is unchanged; toolchain
  modernization (ESLint, Vite, Vitest) is a separate task, now
  on Node 24. Validation on this branch: clean install on
  Node v24.22.1 with npm 10.9.4, `npm ci` without
  `EBADENGINE`, `npx tsc --noEmit`, lint (0 errors), 206 tests
  in 16 files, build and the `bench` / `bench:canvas` smoke
  tests all green. Phase 3 is complete; Phase 4 (Canvas
  nonogram renderer) is next.
- Shared Canvas 2D renderer base (Task 4.1): new abstract
  `CanvasRenderer` in `src/render/canvas-renderer.ts` implementing
  the `Renderer` contract from Task 3.2 — one canvas per instance,
  backing store scaled by device pixel ratio with the context
  transformed so painting code works in CSS pixels, dirty-region
  redraw that converts cell coordinates to pixels once and never
  paints outside the region, `resize()` recomputing the cell size
  (including an optional clue offset) with exactly one redraw,
  O(1) `hitTest`, `ResizeObserver` wiring when a container is
  given, and an idempotent `destroy()` that disconnects the
  observer and removes the canvas. Cell appearance is left to
  subclasses through the `paintCell` hook (nonogram in Task 4.2,
  editor in Phase 5); the base holds no game logic. A `getState()`
  geometry snapshot and an opt-in debug coordinate overlay are the
  hooks prepared for Phase 6 accessibility. Hot path follows
  runtime-7.1/7.2: no object spread in the draw loop, geometry
  cached in locals, one preallocated full-board region reused.
  Decisions: the class is abstract with a `paintCell` hook instead
  of receiving a paint callback, so subclasses keep their state
  typed; the canvas can be injected through options, which is the
  seam the Node unit tests use with a fake recording context (no
  DOM test environment added). Tests in
  `tests/render/canvas-renderer.test.ts` cover resize at DPR 1
  and 2, dirty-region painting counted by spy, `hitTest` at edges,
  outside the grid and in the clue area, and idempotent
  `destroy()`.
- Canvas nonogram renderer (Task 4.2): new `NonogramRenderer` in
  `src/render/nonogram-renderer.ts` on the Task 4.1 base — clue
  numbers on run-colored squares (clue index 0 nearest the grid,
  the load-bearing reverse order), grid lines thicker every
  `gridLength` cells, painted cells inset by 5% as in v1, gray
  bullet marks, validated lines fading their clue squares and
  bolding the numbers in the run color, magenta row/column rule
  lines under the pointer (hover only; painting input is
  Task 4.3), and immediate error crosses behind the new
  `showLiveErrors` facade option (v1 `showErrorsImmediately`,
  renamed in the Task 7.2 review; see below). The `Nonogram` facade attaches the renderer on `init`
  (fit to the container width when the host page gives one,
  otherwise the natural 20px v1 cell size scaled by zoom) and
  redraws only the row/column bands a `makeMove`/`undoMove`
  touches, clue lines included; the base class now lets dirty
  regions reach into the clue area and a full redraw paints it.
  Decisions: `PuzzleModel.isMarked` added as a minimal accessor
  (mirroring `getSolutionCell`) so the renderer can draw the mark
  layer without exposing the marks grid; in DOM-free environments
  the facade keeps the recording stub, so it stays usable and
  testable without a browser; the editor keeps the stub until
  Phase 5. E2E infrastructure created in this task:
  `playwright.config.ts` (Vite dev server + Chrome for Testing
  resolution mirroring the benchmark, `DYNAMICPIX_CHROME_PATH`
  override), `tests/e2e/harness.html`/`harness.ts` exposing the
  facade to Playwright, and `tests/e2e/nonogram.spec.ts` (7 tests:
  20x20 and 30x30 rendering, painting by coordinates with
  `getState`/`loadState`/undo/redo/`check`, `makeMove` relay
  without `receiveMove` echo, hover highlight, immediate errors,
  Mario fixture, DPR backing store). Visual regression captures
  screenshots as report attachments and asserts exact canvas
  pixels at known coordinates instead of committed PNG snapshots,
  which are platform-specific binaries this repository's UTF-8
  snapshot push path cannot carry. Unit tests in
  `tests/render/nonogram-renderer.test.ts` cover clue layout
  order, run colors, grid line widths, cell inset, marks, error
  crosses, validated-line fade, highlight and destroy.
- Pointer Events input (Task 4.3): new `src/input/pointer-handler.ts`
  with unified mouse/touch/pen handling on one canvas per instance —
  pointer capture, drag painting with path interpolation (a fast drag
  cannot skip cells), secondary-button and touch long-press marking
  (500ms, timer canceled on up/cancel/leave/detach, mem-6.4),
  listeners under one `AbortController` per attach (mem-6.3), and
  commands batched per `requestAnimationFrame` so a drag redraws at
  most once per frame. It reuses the pure `translatePointerInput`
  from Task 3.3; hover reporting moved here from the renderer, which
  no longer owns pointer listeners. The `Nonogram` facade attaches
  the handler on `init` and detaches it on `destroy`; a local drag is
  one transaction (`src/input/local-gesture.ts`) with the v1 toggle
  semantics (painting the selected color erases, marking a marked
  cell unmarks, marking paint clears it, painting a mark removes
  it), one history entry per drag, dirty row/column band redraws,
  `onMove`/`receiveMove` emission and `onFinish` at gesture end.
  Frozen or already-solved boards ignore painting input, as in v1.
  Color-switching decision: the middle button is not used; multi-
  color puzzles get an HTML palette of real buttons
  (`src/render/color-palette.ts`, the v1 palette as buttons) and the
  `C` / `Shift+C` keys cycle the selected color while the canvas is
  focused. Divergence recorded: a gesture that changes both layers
  (painting over marks, marking over paint) emits one move per layer
  (`PAINT` plus `MARK`/`UNMARK`, same preserved payload shape) so a
  host relaying every move reproduces the exact board, which v1's
  single combined move could not represent. Tests: 17 new unit tests
  (handler lifecycle/batching/long-press cancellation, local gesture
  toggles and move building); 248 unit tests passing in total. E2E
  grows from 7 to 14 tests in real Chrome (mouse click/drag/right-
  click, palette + `C` key, freeze, solve + `onFinish`, destroy
  detach, touch tap/drag, long-press mark drag).
- Zoom as canvas scale (Task 4.4): `Nonogram.setZoom(factor)`
  scales the single canvas and redraws exactly once — never the
  v1 `maximize`/`minimize` O(grid) attribute rewrite. Factor
  semantics: 1 is the base size (the container fit width when the
  host page gives one, else the natural v1 20px cell); zooming in
  grows the canvas past the container instead of being absorbed
  by the fit, and composes with DPR, hit-testing and pointer
  painting, which all derive from the renderer cell size. The
  factor is clamped to [0.05, 8] (the minimum keeps the v1 1px
  cell floor at natural size); non-positive or non-finite factors
  still throw `RangeError`. New `getZoom()` exposes the current
  factor. HTML zoom controls (`src/render/zoom-controls.ts`, real
  buttons like the Task 4.3 palette: out, reset with percentage,
  in; step ×1.25, disabled at the bounds) are attached on `init`
  and removed on `destroy`; pinch zoom remains Phase 6.
  `maximize(value)`/`minimize(value)` are kept as deprecated
  wrappers over `setZoom` (factor ± `value / 20`, so the v1
  example calls `maximize(5)`/`minimize(5)` step by 0.25;
  `minimize` still ignores a step that would cross the 0.05
  floor) until the documented removal in the Phase 7 migration
  guide. The facade now owns sizing: the renderer's
  `ResizeObserver` reports container changes through
  `onContainerResize` and the facade recomputes fit width × zoom
  (with a guard against shrink-wrapping containers echoing the
  zoomed canvas width back as a new base, and no-op resize
  suppression so each change redraws once). Tests: 1 new unit
  test (clamp and wrapper steps; 249 unit tests passing); E2E
  grows from 14 to 16 (zoom buttons scale/reset with unchanged
  DOM node count and correct painting after zoom; `setZoom`
  scaling/clamping and `maximize(5)`/`minimize(5)` steps).
- v1 interaction parity (Task 4.5): three behaviors the owner
  missed when first playing the v2 board are back. (1) Drag
  preview: while the pointer is down, painting/marking is
  transient — the straight horizontal or vertical segment from
  the gesture origin to the current endpoint (a diagonal endpoint
  previews only the origin, as v1's auxiliary layer did) is drawn
  on the Canvas over the unchanged model, backtracking shrinks
  it, and only release commits (model, one history entry, move
  emission, validation/`onFinish`). `getState()` during a drag
  therefore still reports the pre-gesture board. Touch uses the
  same preview: a tap commits on release, a touch drag previews
  its segment, and a long-press mark previews until release;
  `pointercancel`, lost pointer capture and detach discard the
  preview without committing. The Task 4.3 move contract is
  preserved (one history entry per gesture, one move per changed
  layer, exact relay). (2) Pencil cursor: the board shows the v1
  SVG pencil filled with the selected color
  (`src/render/pencil-cursor.ts`, applied through
  `Renderer.setCursor`), refreshed on every color change; hosts
  can customize it with the new `cursor` facade option — a
  complete CSS `cursor` string, or a function from the selected
  color to one (`NonogramCursor`, exported from the barrel).
  (3) Middle button: a middle press on the canvas cycles to the
  next palette color without painting, marking or autoscrolling,
  scoped to the canvas (never v1's global `document.body`
  handler); palette buttons and `C` / `Shift+C` keep working.
  This revises the Task 4.3 color-switching decision. Tests: 6
  new unit tests (preview/backtrack/diagonal/cancel transaction,
  middle-button cycling, pencil cursor encoding; 255 unit tests
  passing); E2E grows from 16 to 20 (preview with backtracking
  and commit-on-release, middle button + cursor following the
  color, custom cursor, touch-cancel discarding the preview;
  long-press now also asserts the uncommitted preview).
- Phase 4 gate benchmark (Task 4.6): the Phase 2 benchmark
  repeated against the final renderer — new `canvas-v2` driver
  (`bench/canvas-v2.ts`, `npm run bench:v2`) driving the real
  `Nonogram` facade from source through a Vite dev server in the
  browser runner, same scenarios, metric definitions and timing
  constants, same Chrome for Testing as the v1 baseline; results
  in `bench/results/canvas-v2.json`, table and conclusion in
  ADR-001. The drag metric dispatches real Pointer Events (one
  gesture per frame: preview segment across 4 cells, commit on
  release), so it measures the final Task 4.5 interaction path;
  an earlier gate run before the parity task (closed PR #64) had
  measured synchronous `makeMove` paints instead. Gate criterion
  met: at 30x30 and 50x50 the final renderer beats the v1 in
  every metric (drag gesture throughput 394/264 fps vs 90/21,
  move 0.39/0.73 ms vs 3.74/14.58 ms, mount 4.9/13.2 ms vs
  34.7/93.0 ms, zoom step 7.8/10.4 ms vs 12.6/45.2 ms, 9 DOM
  nodes vs 5,111/14,135, undo snapshots 180/500 KB vs
  29.2/81.1 MB of serialized SVG). Recorded honestly: the final
  renderer is slower than the disposable prototype (the gap is
  clues, validation, history and controls the prototype never
  had), the preview drag path costs more than the earlier
  `makeMove` loop, and the 20x20 zoom step is still worse than
  the v1 (6.8 vs 5.9 ms — a full redraw paints every clue number
  as canvas text; the known fix is an offscreen clue-layer cache,
  deliberately not done in the gate task). `editor-max` is
  measured as a 125x50 nonogram (editor renderer is Phase 5).
  Phase 4 is complete; Phase 5 (editor Canvas renderer) is next.

- Canvas editor renderer (Task 5.1): the editor draws on the
  shared `CanvasRenderer` base (`src/render/editor-renderer.ts`),
  only the current grid at its current size — the v1 editor
  pre-allocated a fixed 125x50 SVG grid (12,500 squares plus
  auxiliaries) whatever the board size; a 5x5 editor now draws 25
  cells on one canvas and a 20x20 draws 400, with no
  pre-allocation at any size and a single DOM node in the
  container. Grid lines (thicker every `gridLength`), the hover
  highlight, the painted square and the drag preview were
  extracted from the nonogram renderer into base-class helpers
  (`paintGridLines`, `paintHighlight`, `paintBoardCell`, shared
  `PreviewSquare` type) so both boards share one drawing
  implementation; the base also gained `setBoardSize` so
  `setGridLength` moves the geometry in place on the same canvas
  instead of recreating nodes. The `Editor` facade attaches the
  renderer and the Phase 4 pointer path on `init` (drag preview
  committing on release, pencil cursor, middle-button and
  `C` / `Shift+C` color cycling, custom `cursor` option via the
  shared `BoardCursor` type); the editor has no mark layer, so
  `PointerHandler` gained an `allowMark` option and
  right-button/long-press input is ignored, as in v1. Boundary
  with Task 5.2: HTML palette buttons, size arrows and clear are
  not in this task — color selection is middle-button/`C` for
  now, and `setPalette`/`generateJson` keep their Task 3.4
  behavior (the renderer and cursor refresh on `setPalette`).
  Tests: 6 new unit tests (editor renderer layout/preview/
  in-place resize, `allowMark` rejection; 265 unit tests
  passing); E2E grows from 20 to 23 (`tests/e2e/editor.spec.ts`:
  opening 5x5 and 20x20 with DOM node count 1,
  `setGridLength` on the same canvas element, drag preview with
  commit on release, middle-button color cycling, right button
  not marking).

- Editor specifics (Task 5.2): the editor gains its HTML controls
  — palette buttons (the Phase 4 `ColorPalette`, now always shown
  as the v1 palette squares were, rebuilt on `setPalette` with the
  selection reset to the first paintable color), the six v1 size
  arrows as real buttons (`src/render/editor-controls.ts`:
  width, height and both, stepping by `gridLength` within the v1
  bounds — minimum dimension 3, maximum 125x50 — each dimension
  independently, disabled when its step would cross a bound) and
  a clear button backed by a new `Editor.clear()` (one history
  entry, undo restores the drawing, clearing a blank board is a
  no-op). Arrow resizes preserve the overlapping drawing on the
  same canvas and restart history, like `setGridLength`;
  `onChange` fires once per committed change (paint gesture,
  resize, clear, palette). `generateJson` keeps the exact v1
  structure — colors rebuilt from the cells in scan order with
  unused palette colors dropped and indices remapped, clues
  recomputed — validated against the Mario fixture (exact
  reproduction), a new drawing at 5x5 and 20x20 in E2E (structure
  asserted field by field, generated JSON loaded into the v2
  nonogram), and the blank-drawing case (clue lengths clamp to 1,
  the divergence recorded in Task 3.1, so the JSON stays
  loadable). Tests: 3 new unit tests (clear/undo/no-op, unused
  color drop, blank JSON; 268 unit tests passing); E2E grows
  from 23 to 27 (`tests/e2e/editor.spec.ts`: palette selection
  and rebuild, size arrows with bounds, clear + undo,
  generateJson structure at two sizes loading into the
  nonogram; DOM node count is now 12 — canvas + palette +
  controls — still a handful, not thousands).

- Editor to nonogram round-trip (Task 5.3, Checkpoint 3): Phase 5
  closes with proof that the editor and the nonogram talk to each
  other through the puzzle JSON, exercised end to end in a real
  browser (`tests/e2e/roundtrip.spec.ts`). Three cases: a puzzle
  drawn by hand in the editor with real pointer gestures (drag
  preview committing on release, palette color selection), and
  the Mario and Pikachu fixtures loaded into the editor — in each
  case `generateJson()` output is loaded into the nonogram and
  played to completion with real pointer drags, one horizontal
  run at a time, ending in a valid `check()` and exactly one
  `onFinish`; the regenerated fixture JSON reproduces the
  original exactly (colors, settings, points and clue lists), and
  the final board state equals the generated points. The E2E
  harness gained `loadEditorJson`, and `loadPuzzleJson` now wires
  `onFinish` like the other game loaders. No integration defect
  surfaced, so no library code changed in this task. From here
  the v2 is usable — editor and nonogram both playable in Canvas;
  the remaining phases are responsiveness/accessibility (Phase 6)
  and packaging/release (Phase 7). Tests: unit tests unchanged
  (268 passing); E2E grows from 27 to 30 (the three round-trip
  cases).
- Editor visual adjustment (Task 5.3, additional commit): after
  testing the editor locally, the author asked for the v1 spatial
  layout back. The six size arrows moved from a row above the
  board to their v1 positions around it — height arrows centered
  below the grid, width arrows mid-height to its right, combined
  arrows on the bottom-right diagonal, decrease nearer the board
  than increase in each pair — still real buttons with the same
  labels and disabled bounds; the clear button sits between the
  palette and the board, outside the arrow arrangement. The
  editor canvas also stopped fitting the container width (which
  made arrow resizes invisible on a blank board: the canvas kept
  its size and the cells shrank) and now uses the natural v1 cell
  size of 20 CSS pixels, so the board visibly grows and shrinks
  when resized and the host page scrolls if needed. The nonogram
  keeps its container fit. No semantics changed: step is still
  `gridLength`, bounds are still 3 and 125x50, the drawing is
  preserved and `generateJson` is untouched. Tests: unit tests
  unchanged (268 passing); E2E grows from 30 to 31 (arrow
  positions relative to the canvas and the canvas growing from
  100px to 200px on an increase-both click; the DOM node count
  stays 12).
- Grid step split (Task 5.3, additional commit): testing the
  editor locally, the author questioned the v1 `setGridLength`,
  which coupled three things under one name — the size-arrow
  step, the thick-line interval and a reset of the board to
  `value` x `value`. The responsibilities are now separate: the
  new `Editor.setGridStep(value)` changes only the step and the
  thick-line interval, leaving board dimensions and the drawing
  untouched (arrow bounds refresh for the new step, `onChange`
  fires because the generated JSON changed), while
  `setGridLength(value)` stays as a deprecated alias with the
  full v1 step-plus-reset behavior for compatibility, to be
  documented in the Phase 7 migration guide. The JSON format is
  unchanged: the step is still written as `settings.gridLength`
  and read back on `init`; internally the concept is renamed to
  "grid step" (session, editor renderer and controls). Tests:
  unit tests grow from 268 to 270 (`setGridStep` semantics and
  validation, thick lines moving to the new interval; the
  deprecated alias keeps its v1 test); E2E grows from 31 to 32
  (draw, `setGridStep(3)`, increase-both grows 5x5 to 8x8 with
  no reset, arrow bounds refresh for the new step).
- `setGridLength` resize-only (Task 5.3, additional commit):
  testing the split above, the author noticed the deprecated
  alias still dragged the step along — `setGridLength(10)` after
  `setGridStep(3)` made the next increase-both jump 10x10 to
  20x20 instead of 13x13. He explicitly accepted breaking with
  v1 here, as v1 has no users: in v2 `setGridLength(value)` only
  resizes the board to `value` x `value` and preserves the
  current grid step, so `generateJson()` keeps writing the
  preserved step as `settings.gridLength`. This supersedes the
  full-v1-behavior alias described in the entry above; the
  method stays `@deprecated` in favor of `setGridStep`, to be
  documented in the Phase 7 migration guide. Tests: unit and
  E2E counts unchanged (270 unit, 32 E2E); the alias test and
  the `setGridStep` E2E now cover the author's scenario
  (5x5, step 3, increase-both to 8x8, `setGridLength(10)`,
  increase-both to 13x13, JSON `gridLength` still 3).

- Calculated values (Task 5.3, additional commit): v1 parity
  recovered after the author's local testing — the feature was
  missing from the plan/spec parity inventory. Both boards again
  show the two numbers that follow the pointer: the horizontal
  run length of the hovered cell's color right of its row and
  the vertical run length below its column, bold serif sized to
  the cell, in the cell's color (gray over an empty cell, whose
  empty run is counted), growing with the drag preview and
  clearing when the pointer leaves the board. The counting is
  shared core logic (`src/core/calculated.ts`,
  `computeCalculatedValues` with a preview overlay), drawn by
  both renderers from the shared `CanvasRenderer` base; the
  canvas gained a one-cell trailing margin on the right and
  bottom to hold the numbers, so the editor canvas is now
  `(width + 1) x (height + 1)` cells at the natural 20px and
  the nonogram fit includes the margin. No public API or JSON
  format change. Tests: unit tests grow from 270 to 281 (core
  counting at edges, empty runs, interrupting colors, marks
  ignored, paint/erase preview overlay; both renderers drawing
  the numbers in the margin); E2E grows from 32 to 34 (editor
  and nonogram: margin blank without pointer, numbers present
  during the drag preview and on hover, cleared on leave).
- Responsive sizing (Task 6.1): the board canvas now follows its
  container on its own. The `CanvasRenderer` base reports the
  container content-box size through the `ResizeObserver`
  (deduplicated, so the canvas resizing its own container never
  loops or redraws twice; an identical-size resize is a no-op),
  and watches for device pixel ratio changes through a
  resolution media query, so dragging the window between
  monitors or browser zoom re-renders sharp at the new ratio;
  `destroy()` disconnects the observer and removes the watch.
  The nonogram fits the container width down to a minimum
  legible cell size of 12 CSS pixels — a grid that does not fit
  keeps that size and scrolls inside the wrapper instead of
  shrinking cells and clue numbers into illegibility (zooming
  out below the minimum stays possible, as the user asking).
  The editor keeps the natural 20px cell size decided in Task
  5.3 at every container width and scrolls the same way. The
  library imposes no global CSS: `examples/style.css` gained
  the documented `.dynamicpix-wrapper` rules (`width: 100%`,
  `max-width: 100%`, `overflow: auto`, canvas `max-width: none`)
  and the README documents them for consumers. Tests: unit
  tests grow from 281 to 285 (observer dedupe/echo guard,
  self-resize without a facade callback, DPR-change
  notification and re-arm, identical-resize no-op); E2E grows
  from 34 to 42 (`tests/e2e/responsive.spec.ts`: nonogram fit
  and editor natural size at 360px, 768px and 1280px with
  screenshots attached to the report, live container resize
  with clicks still landing, 50x50 grid keeping the minimum
  cell size and scrolling inside the wrapper without page
  overflow).
- Keyboard input (Task 6.2): the nonogram and the editor now work
  with the keyboard alone. Arrow keys move a visible cell focus
  (double ring drawn over the cell, container outline while
  keyboard focus is active; the row/column highlight and the
  calculated values follow the focused cell like they follow the
  mouse, and pointer hover syncs the focus cell so the next arrow
  continues from under the mouse), `Space`/`Enter` paints, `X`
  marks (game only — ignored in the editor, like the right
  button), `C`/`Shift+C` cycles the paint color (moved from the
  pointer handler, which owned it since Task 4.3, so it cannot
  fire twice), `Ctrl+Z`/`Cmd+Z` undoes and `Ctrl+Shift+Z` /
  `Ctrl+Y` redoes. Keys are documented in README.md and
  AGENTS.md. The handler attaches to the instance container and
  only acts when the event target is the container or its canvas,
  so there are no global shortcuts and buttons inside the
  container keep native Space/Enter activation. Holding
  Space/Enter/X behaves like holding the mouse button (usability
  follow-up after local testing by Lucas): the keydown starts
  the same drag preview, arrow keys extend it as a straight
  segment (backtracking shrinks it, diagonal previews only the
  origin), auto-repeat is ignored, the first key pressed owns
  the gesture (pressing Enter or X while Space is held does
  nothing, and only releasing the owning key commits), and
  losing focus, detaching, or freezing mid-hold discards the
  preview without committing. Keyboard paint/mark commits
  through the exact pointer gesture path — same toggle
  semantics, one history entry per gesture,
  same `onMove`/`onChange`/`onFinish`, frozen or solved boards
  ignore painting while navigation and undo keep working. The
  highlight/focus state and band redraws shared by both board
  renderers moved into the `CanvasRenderer` base. Focus changes
  are reported through one callback, the extension point the
  Task 6.3 ARIA layer announces from; no ARIA yet. Tests: unit
  tests grow from 285 to 302 (pure key translation; handler
  navigation/clamping, target scoping, disabled and no-mark
  modes, focus show/hide, hover sync, detach, and the
  hold/release gesture cycle: extension, key ownership,
  cancel on focus loss and detach); E2E grows from 42 to 48
  (`tests/e2e/a11y.spec.ts`: a 5x5 puzzle completed with the
  keyboard alone, navigate/paint/mark/undo/redo with focus ring
  and calculated values following, keys inert while focus is
  outside the instance, editor paint/color-cycle/undo with X
  ignored, holding Space/X previewing without touching the
  model and committing one segment on release, focus loss
  mid-hold discarding the preview).
- Contrast fixes (Task 6.3, contrast part): clue numbers are now
  black or white over their run-color square, whichever reads
  better by WCAG contrast ratio (the v1 always used white,
  unreadable on light runs); a validated line's number keeps its
  run color adjusted to WCAG 4.5:1 against the background; the
  calculated-values gray darkened from `#808080` to `#767676`
  (4.5:1 on white). The contrast math lives in one place,
  `src/render/contrast.ts`. Decision recorded with this change:
  the rest of Task 6.3 — the ARIA layer and textual clue fallback
  (PR #72) — was tested by Lucas with VoiceOver on macOS on
  2026-12-10 and found functional but too verbose to ship without
  a large polishing effort that does not fit 2.0.0, so full
  screen-reader accessibility was removed from the 2.0.0 scope —
  whether it is implemented in a future version is undecided, with
  no committed release — and PR #72 was closed unmerged, its
  branch kept as reference;
  keyboard, visible focus and these contrast fixes stay in
  2.0.0. ADR-001 records the revision. Tests: unit tests grow
  from 302 to 308 (contrast math: ratios, readable clue text,
  4.5:1 adjustment, calculated-values gray; renderer gray
  expectation updated); E2E unchanged at 48.

- Responsive examples (Task 6.4): `examples/nonogram.html` and
  `examples/editor.html` rewritten as simple responsive v2 pages
  (viewport meta, fluid layout with wrapping toolbars and a
  small-screen media query, `.dynamicpix-wrapper` from Task 6.1),
  driven by `examples/nonogram.js` / `examples/editor.js` modules
  importing the library source through the Vite dev server
  (`npm run dev`, then `/examples/nonogram.html` or
  `/examples/editor.html`). The nonogram example loads the Mario
  fixture and keeps the v1 page features that have a v2
  equivalent — load puzzle JSON, load/save state (now the v2
  state object as JSON), undo/redo, check, restart, show
  solution — reporting through a status line instead of `alert`;
  the editor example starts from a blank 10x10, keeps load JSON,
  undo/redo, the four v1 palettes and JSON export, and its grid
  radios now call `setGridStep` (step only, no resize) instead of
  the v1 `setGridLength` coupling. Removed: Font Awesome 4.7.0
  (2016) and its icon buttons (text buttons instead), every
  inline `onclick`/`onchange` handler (`addEventListener`
  throughout), the fixed-size v1 configuration (`size`,
  `showErrorsOnCheck`, `keepCorrectPaintedSquares`,
  `finishCallback`) and the `../dist/*.js` v1 script tags. The
  polished official demo stays Phase 7. Tests: E2E grows from 48
  to 54 (`tests/e2e/responsive.spec.ts` opens both examples at
  360/768/1280px, asserts no horizontal page overflow, plays and
  checks the nonogram, draws in the editor and exports JSON);
  unit tests unchanged at 308.
- Embeddability and multi-instance gate (Task 6.5, closing
  Phase 6): two boards on one page are proven independent.
  `tests/e2e/multi-instance.spec.ts` plays on instance A and
  asserts B's model, rendering, history, `receiveMove` events
  and finish count are untouched (and vice versa), keyboard
  focus and `Ctrl+Z` stay inside the focused instance, resizing
  A's container does not resize B, `destroy()` of A empties its
  container while B keeps playing by pointer and keyboard, and
  a nonogram and an editor coexist without interfering,
  including destroying the editor mid-game. The harness gained a
  truly independent second instance (own event/finish counters,
  geometry, undo and destroy). The source half of the gate is
  automated in `tests/isolation.test.ts`: searching `src/`
  (v1 copy under `src/legacy/` excluded) for
  `getElementsByTagName`, `getElementById`, `document.body.on*`
  and `document.on*` handlers, global id assignment and
  document-wide queries returns zero occurrences, so the
  isolation cannot silently regress. No leak was found and no
  library code changed. Tests: unit tests grow from 308 to 315
  (the source gate); E2E grows from 54 to 58. Phase 6 is
  complete: responsive container following (6.1), keyboard
  (6.2), contrast (6.3, ARIA layer removed from scope, future
  undecided), responsive
  examples (6.4) and this gate (6.5).
- Packaging (Task 7.1, opening Phase 7): `npm run build` now
  generates the publishable package in `dist/` — ESM
  (`dynamicpix.mjs`), CJS (`dynamicpix.cjs`), UMD
  (`dynamicpix.umd.js`, `DynamicPix` global) and the `.d.ts` tree
  rooted at `index.d.ts`. Vite library mode runs first, emptying
  `dist/`; declarations come from the new `tsconfig.build.json`,
  which includes `src/` alone so test/bench declarations no longer
  leak into the output. `package.json` gained `main`, `module`,
  `types`, `unpkg`/`jsdelivr`, an `exports` map
  (`types`/`import`/`require` — deliberately no `default`
  condition, which npm's normalization would sort before `import`
  and break ESM named exports), `files: ["dist"]`,
  `sideEffects: false`, a `prepack` build hook, and version
  `2.0.0` (nothing published yet; publishing is Task 7.3). The
  public surface was reviewed down to `Nonogram`, `Editor` and the
  public types: the internal assert helpers and the
  renderer/input contracts are no longer re-exported from
  `src/index.ts`. The hand-versioned v1 files left `dist/`
  (`dist/nonogram.js`, `dist/editor.js` and every
  `dist/*/1.x.y/*-min.js`); v1 stays preserved byte-for-byte in
  `src/legacy/` and in the `v1.2.3` tag, and `dist/` is generated
  only — `git status` is clean after a build. A `LICENSE` file
  (MIT) was added so the tarball ships the license text.
  ADR-004 is completed and Accepted. New `npm run test:package`
  smoke test packs the library, installs the tarball into a
  throwaway consumer outside the repository, and imports it as
  ESM, as CJS, as a UMD global and from a strict TypeScript
  consumer, instantiating both facades DOM-free. Unit and E2E
  counts unchanged (315 and 58).
- Compatibility and migration guide (Task 7.2):
  `docs/migration-v1-to-v2.md` documents every deliberate break
  from the v1 public surface with before/after examples — module
  loading and PascalCase names, required container, removed
  options (`size`, `showErrorsOnCheck`, editor constructor
  sizing), `keepCorrectPaintedSquares` renamed to
  `lockCorrectCells` (see below),
  `finishCallback` renamed to `onFinish` with no default alert,
  editor `init(data)` always requiring data, object saved state
  with the exact v1 string pair, indexed move colors with
  `previousColor` always present and `receiveMove` dispatched on
  the instance container instead of `document`, structured
  `check()` report instead of the v1 error count, `generateJson()`
  returning an object instead of a JSON string, container-fit
  zoom plus `setZoom` with deprecated `maximize`/`minimize`
  wrappers on the nonogram only, `setGridStep` split from the
  deprecated resize-only `setGridLength`, palette replacement
  recoloring by index, blank-puzzle clue lengths clamped to 1,
  lifecycle/validation errors instead of silent no-ops, bounded
  history with undo crossing `solve()`, Canvas rendering with no
  global IDs or document handlers, manual clue toggling removed,
  and keyboard/contrast accessibility in 2.0.0 with the full
  ARIA layer out of scope and its future undecided. The audit also surfaced breaks the
  original list had not named — `check()` and `generateJson()`
  return types, hex-string move colors, removed config options
  and manual clue toggling — all now in the guide. Shim decision:
  no lowercase `window.nonogram` / `window.editor` compatibility
  shim is adopted. An alias alone would still break on the new
  constructor, container, state, return values and move payload,
  and a faithful adapter would reintroduce fixed element IDs and
  the document-wide event that multi-instance isolation removed;
  the supported script-tag path is the UMD `DynamicPix` global.
  To make the documented migration actually usable,
  `parseState`, `serializeState` and `toCellIndex` are now
  exported from the package entry point (previously core-only).
  New `tests/compatibility.test.ts` (15 tests) exercises the
  public surface against the Mario/Pikachu fixtures and the v1
  saved-state fixture, pinning both the preserved formats and
  the deliberate divergences; the package smoke test now also
  imports the state pair and `toCellIndex` as ESM/CJS/UMD/TS and
  asserts no lowercase legacy globals are installed. The README
  links the guide (full rewrite stays Task 7.4). Unit tests grow
  from 315 to 330; E2E unchanged at 58. Review follow-up on the
  same PR: the audit had documented `keepCorrectPaintedSquares`
  as removed, but its absence was an inventory omission from the
  Phase 3 facade design, not a deliberate decision, so the option
  is restored as `lockCorrectCells` (default `false`): a cell
  painted with its solution color is locked against local pointer
  and keyboard input — no erase, repaint or mark, and a drag
  segment skips it while committing the rest; blank cells are
  never locked. The lock is a local interaction rule only, as in
  v1: undo/redo, `solve()`, `loadState()` and remote `makeMove()`
  still change locked cells. Covered by new unit tests
  (`tests/input/local-gesture.test.ts`, `tests/nonogram.test.ts`)
  and one E2E test; unit tests grow from 330 to 337, E2E from 58
  to 59. The same review also renamed `showErrorsImmediately` to
  `showLiveErrors` — same meaning, shorter name, no alias under
  the old name (2.0.0 has not shipped yet); the migration guide
  records both renames. A further review correction on the same PR
  aligned the accessibility wording everywhere (ADR-001, this
  changelog, the migration guide, `AGENTS.md` and code comments):
  the ARIA layer removed from 2.0.0 is not a planned 2.1 item —
  whether it is ever implemented is undecided, with no committed
  version.
- npm publishing workflows (Task 7.3): `.github/workflows/prerelease.yml`
  publishes pre-release tags (`v*-alpha.*`, `v*-beta.*`, `v*-rc.*`)
  to npm with dist-tag `next` and creates a GitHub pre-release, and
  `.github/workflows/release.yml` publishes stable `vX.Y.Z` tags
  with dist-tag `latest` and a stable GitHub Release. Both run
  install, lint, unit tests and build before publishing, read the
  token from the `NPM_TOKEN` GitHub secret (never committed), and
  refuse to publish when the tag does not match the `package.json`
  version or when the tagged commit is not on the expected branch
  (`development` for pre-releases, `master` for the official
  release). The npm name `dynamicpix` was verified as available on
  the registry on 2026-12-10 (registry returned 404), so no scoped
  fallback name is needed. `package.json` gained the npm page
  metadata (`author`, `repository`, `homepage`, `bugs`, `keywords`,
  `publishConfig.access: public`); the `unpkg`/`jsdelivr` fields
  from Task 7.1 already point at the generated UMD build, so after
  the first publish the CDN build is available at
  `https://cdn.jsdelivr.net/npm/dynamicpix/dist/dynamicpix.umd.js`.
  Nothing was published in this task: the first pre-release still
  needs the `NPM_TOKEN` secret configured and a version bump plus
  tag on `development`, both by the maintainer.
- Pre-release test version (Task 7.3): package version bumped to
  `2.0.0-rc.1` so the maintainer can tag `v2.0.0-rc.1` on
  `development` and validate the publishing pipeline end to end —
  npm publish with dist-tag `next` plus the GitHub pre-release.
  This is a pipeline test, not the official 2.0.0 release, which
  still ships only from `master` with dist-tag `latest`.

- Final documentation (Task 7.4): `README.md` rewritten in
  English for the community — what the library is, npm and
  CDN/jsDelivr installation (UMD `DynamicPix` global), playable
  nonogram and editor quick starts with snippets checked against
  the real API, responsive-container CSS, mouse/touch/keyboard
  controls, the full public API (options including
  `showLiveErrors` and `lockCorrectCells`, methods, `onMove` /
  `receiveMove` / `makeMove` relaying, `onFinish`, state saving
  with the v1 `parseState` / `serializeState` pair, TypeScript
  surface), the unchanged puzzle JSON format, the repository
  examples, the migration-guide link, and the accessibility
  state of 2.0.0 (keyboard, visible focus and contrast in; ARIA
  layer out, future undecided — nothing promised that is not
  implemented and tested). The screenshots in `docs/`
  (`nonogram_view.png`, `editor_view.png`) were recaptured from
  the current v2 examples. The acceptance test was run for real:
  following only the README in a clean directory, installing
  `dynamicpix@next` from npm, importing it and playing the
  quick-start puzzle. This entry stays under Unreleased; the
  2.0.0 section is dated and closed by the official release
  task (7.5). Follow-up on Task 7.3: the maintainer configured
  the `NPM_TOKEN` secret, tagged `v2.0.0-rc.1` on
  `development`, the pre-release workflow published it to npm
  with dist-tag `next`, and the published package was validated
  by installing `dynamicpix@next` in an external consumer
  (ESM and CJS imports). Review follow-up (Task 7.4): the
  editor's built-in Clear button was removed before the 2.0.0
  release — its English label would be imposed on hosts in other
  languages, while the color palette stays as strictly
  necessary. The public `Editor.clear()` method is unchanged
  (one history entry, undo restores, blank board is a no-op);
  hosts wire their own control to it, as the editor example now
  does. The editor screenshot was recaptured without the button,
  tightly framed around palette, board and arrows. Same review:
  the editor size arrows became inline SVG icons — one arrow
  path rotated to the six directions, neutral gray via
  `currentColor`, discreet transparent buttons with subtle
  hover and visible keyboard focus — replacing both the v1
  magenta glyphs and the heavy gray HTML buttons, keeping the
  v1 spatial layout, descriptive `aria-label`s and the disabled
  state at the size limits. No icon font, no new dependency.

### Removed

- The v1 working copy under `src/legacy/` (Task 7.5, final
  validation): before removing it, the `v1.2.3` tag was
  re-verified on the remote — it points to
  `cef8cd3a748a519d91f28ea6b7b4a783fff2f4a2`, and
  `dist/nonogram.js` (nonogram 1.2.3) and `dist/editor.js`
  (editor 1.0.0) at that tag are byte-for-byte identical to the
  removed copy (SHA-256 `ffe4e545…` and `92414a83…`). The tag is
  now the single archive of the v1 code; the v1 benchmark driver
  reads both scripts from it (`git show v1.2.3:dist/…`) instead
  of the working copy, and the `src/legacy` excludes left both
  tsconfigs. Final validation on `development` before the
  removal: 337 unit tests, 59 E2E tests, package smoke test,
  lint, typecheck and build all green; the `canvas-v2`
  benchmarks were repeated — deterministic metrics unchanged
  (9 DOM nodes, same undo payloads), timings roughly 1.5-2x the
  Phase 4 gate numbers recorded in ADR-001 (features added in
  Phases 5-6 and machine variance; drag throughput stays far
  above both 60 fps and the v1 baseline at every size).
- All `.gitkeep` placeholders (Task 7.5): every directory they
  held open now has real content, except `src/a11y/` and
  `src/compat/`, which were empty — the ARIA layer is not in
  2.0.0 (future undecided, ADR-001 revision) and no legacy shim
  was adopted (Task 7.2 decision) — so both directories are
  gone, along with their entries in the AGENTS.md structure
  tree.

### Changed

- Lint and format scripts gained `--no-error-on-unmatched-pattern`:
  ESLint 8 and Prettier fail when `tests/` or `bench/` contain no
  `.ts` files yet, so the spec scripts could not pass in Phase 0
  without this flag (Task 0.3).

### Notes

- Task 0.1 baseline: `master` HEAD
  `cef8cd3a748a519d91f28ea6b7b4a783fff2f4a2` (merge of PR #32,
  "Nonogram Version 1.2.3", 2023-03-21). Tag `v1.2.3` was created
  on that HEAD and verified on the remote on 2026-12-06:
  `git ls-remote --tags origin` returns `v1.2.3` →
  `cef8cd3a748a519d91f28ea6b7b4a783fff2f4a2`, and
  `dist/nonogram.js` (nonogram 1.2.3) and `dist/editor.js`
  (editor 1.0.0) are browsable at that tag on GitHub. The tag was
  created by the repository owner, because the local git has no
  push credential and the GitHub connector has no tag-creation
  operation.
- Task 0.4 exception (owner action, not a new pattern): the
  `.github/workflows/ci.yml` file was added to `development` by a
  direct commit from the repository owner (Lucas, commit
  `e48f813`, "Add CI workflow for Node.js project", 2026-12-06),
  because the GitHub App installation has no Workflows permission
  to create or alter workflow files (its permissions are read
  access to metadata and read/write access to code, issues and
  pull requests). The pattern remains unchanged: work goes through
  PRs to `development`, never through direct commits.
- Task 0.4 CI validation: the workflow was verified green in
  GitHub Actions run
  [#47672238658](https://github.com/kazluBR/dynamicpix/actions/runs/47672238658)
  (PR #35, commit `3e1412d`, status Success, 56s), after local
  validation with `npm ci && npm run lint && npm test && npm run build`.
  PR #35 carried only a throwaway validation file and was closed
  without merging. The run shows one warning: Node.js 20 is
  deprecated on the runners and the actions are forced to run on
  Node.js 24; the workflow keeps Node 20 as specified until a
  decision to upgrade is recorded.
- Branch protection is not configured: there is no available tool
  to configure it (the GitHub connector has no branch-protection
  operation), so manual setup by the owner is pending. Until then
  the gitflow is followed by discipline. `development` is currently
  unprotected, which is what made the owner's direct commit above
  possible; `master` is protected.
- Merged branches `feature/0.2-tooling`, `feature/0.3-lint`,
  `feature/0.6-changelog`, `feature/0.5-legacy` and
  `feature/0.7-agents` and the validation branch `feature/0.4-ci`
  remain on the remote: the GitHub connector has no delete-branch
  operation and the local git has no push credential, so remote
  branches cannot be deleted with the available tools.
- Phase 0 gate (Task 0.8): the foundation is complete and verified.
  Local validation passes on `development` at `58b1b1b` (merge of
  PR #38): `npx tsc --noEmit`, `npm ci`, `npm run lint`, `npm test`
  (no test files yet, `passWithNoTests`) and `npm run build`
  (empty placeholder entry, as expected in Phase 0). The CI of
  PR #38 was confirmed green by the repository owner in the GitHub
  UI. The examples are unchanged from v1 (`examples/` and `dist/`
  identical to `master`); `dist/nonogram.js` and `dist/editor.js`
  are byte-identical to the copies in `src/legacy/` and to the
  files at tag `v1.2.3`, so the examples behave as in v1. During
  this session the execution-risk check fired again on local git
  commands; the owner re-authorized proceeding with local commands
  (2026-12-06), as on the first occurrence.
- Phase 1 gate (Task 1.8): the in-memory model is complete and
  verified. Local validation passes on `development` at `d4bf78a`
  (merge of PR #47): `npx tsc --noEmit`, `npm ci`,
  `npm run lint` (0 errors, 0 warnings), `npm test` (118 tests
  passing in 7 files) and `npm run build`. A grep for `document`,
  `window`, `HTMLCanvasElement` and `HTMLElement` in `src/core/`
  returns zero real matches (the only match is the word
  "documented" in a pre-existing comment in `parse.ts`), so the
  core has no DOM dependency. The model is stable and ready for
  Phase 2 (benchmark and Canvas decision confirmation). Decisions
  and divergences recorded during Phase 1:
  - Task 1.1: clues are `{number, color}` objects, not
    `number[][]` — spec section 2.4 was factually wrong against
    the v1 format (verified in `generated jsons/mario.json` and
    `src/legacy/editor.js`); `PuzzleJson`/`ClueSet` use
    `Clue[][]`. `"rootDir": "src"` was removed from
    `tsconfig.json`: the spec tsconfig (`rootDir: src` +
    `include: [src, tests, bench]`) is rejected by `tsc`
    (TS6059) as soon as the first test file exists. `PuzzleState`
    gained `marks: readonly boolean[]` — v1 keeps marks as an
    independent layer restored by undo.
  - Task 1.2: `src/vite-env.d.ts` added (standard Vite setup
    file; the tests import fixtures with `?raw` because
    `node:fs` has no type declarations under this `tsc` setup).
  - Task 1.3: v1 builds each clue list in reverse run order —
    the editor scans each line from the far edge (right-to-left
    for rows, bottom-to-top for columns) and appends each run
    as it completes, so the run nearest the grid comes first.
    This is preserved, not a divergence: it is load-bearing for
    the renderer, which draws clue `j` at `pos - j * size`. The
    implementation collects runs in reading order and reverses
    each list, reproducing the `mario.json` and `pikachu.json`
    clues exactly.
  - Task 1.4: the model starts empty — `puzzle.points` is the
    solution, not the starting grid. In `MARK`/`UNMARK` moves,
    the `Move` color is the color that remains in the cell;
    marking never changes the cell's color (in v1, a mark's
    `move.color` was the color selected at drag time, meaningless
    for the mark itself).
  - Task 1.5: `PuzzleModel` gained `getSolutionCell(position)`,
    mirroring `getCell` — the solution is stored as a second
    flat `Uint8Array` inside the model, built from
    `puzzle.points` in the constructor and exposed one cell at
    a time, never as a mutable grid. v2 `valid` is exactly a
    v1-validated row and v2 `invalid` is exactly a v1 `check()`
    error; `incomplete` is only the explicit separation of the
    third case, not a divergence.
  - Task 1.6: `History` is a class, not an interface + factory
    (both allowed by the spec). Contract: push the initial state
    first to undo back to the start, then push the state after
    each move; a new push discards any redoable future.
    Snapshots are defensive copies of `PuzzleState`, never
    `XMLSerializer`/`DOMParser` — the v1 undo bottleneck this
    removes.
  - Task 1.7: `mario.json` and `pikachu.json` are byte-for-byte
    copies of the v1 examples (SHA-256 identical, not
    reformatted — they keep the pre-existing Prettier warnings
    of the originals). `state-v1.json` was generated by
    replaying the v1 `Nonogram#getState` format over a scripted
    mid-game Mario board (rows 0-2 as the solution, row 3 up to
    column 5, one wrong cell at (0, 4) with color 1 where the
    solution is 0); no saved v1 state file exists in the
    repository, and marks are not part of a saved v1 state.
- Phase 2 decision (Task 2.4, Checkpoint 2): Canvas 2D is
  **accepted** as the v2.0.0 renderer (ADR-001 status `Proposed`
  → `Accepted`), decided with numbers on 2026-12-06 in Google
  Chrome for Testing 158.0.8127.107, from
  `bench/results/v1-baseline.json` (Task 2.2) and
  `bench/results/canvas-prototype.json` (Task 2.3). The gain is
  orders of magnitude in every metric, at every size: mount
  28x–133x faster (0.4–2.2 ms vs 25.4–111.8 ms); a move
  ~500x–15,000x faster and flat (~0.001–0.003 ms, O(1) per dirty
  region) instead of growing with the grid (1.8–14.6 ms,
  O(grid)); drag below 60 fps of throughput in the v1 from
  30x30 (21–90 fps) vs orders of magnitude above 60 fps in the
  Canvas prototype (78,000–263,000 fps of throughput); a zoom
  step 3x–50x faster (0.7–1.8 ms vs 5.9–45.2 ms); 1 DOM node vs
  2,327–14,135; undo retained only as model snapshots
  (80 KB–1.25 MB) vs 12.9–81.1 MB of serialized SVG strings with
  no cap in the v1. Honesty notes: the harness drag is
  synchronous paint throughput (no vsync), not a displayed frame
  rate — measured the same way on both sides; single-run digits
  vary (one repeated run showed a single low drag outlier of
  10,761 fps at 20x20 from a scheduling stall), so the orders of
  magnitude are what matter. The prototype has no clues, no
  accessibility, no Pointer Events and no DPR scaling, but that
  feature gap does not change the orders of magnitude. The
  prototype is disposable and is not the base of the final
  renderer (Phase 4, spec § 2.5); the ARIA layer and keyboard
  navigation remain mandatory in the same version (Phase 6).
  Phase 2 is complete; Phase 3 (shared core) can proceed.
- Task 3.1 decisions and divergences (shared core extraction):
  `events.ts` was created, as the spec allowed, because the move
  contract is a domain concern shared by both facades while its
  DOM dispatch is not; no runtime `parseMove` validator was added
  (the spec types `makeMove` as receiving a `Move`, and the model
  accessors already throw `RangeError` on invalid positions or
  colors — revisit in Phase 7 if untrusted move payloads must be
  accepted). Freeze lives on the model as a flag the input layer
  reads; it deliberately does not block `paint` / `mark` /
  `solve` / `loadState`, matching v1, where only the mouse
  handlers checked `#freeze`. `setColors` keeps cell indices and
  therefore recolors by index, a semantic difference from the v1
  editor (squares held fill strings, so `setPalette` left
  existing fills untouched); it rejects a palette too small for
  any cell or solution index instead of corrupting the board.
  `toPuzzleJson` clamps `horizontalNumbersLength` /
  `verticalNumbersLength` to at least 1: v1 `#getMaxNumbers`
  returns 0 for a blank puzzle, but `parsePuzzle` requires
  positive settings, so a v1 blank-puzzle JSON could never be
  loaded back in v2; clamping keeps generated JSON
  round-trippable. `toPuzzleJson` lives in `model.ts`, not
  `parse.ts`, because `parse.ts` importing the `PuzzleModel`
  type while `model.ts` imports `toCellIndex` from `parse.ts`
  would create an import cycle (ESLint `import/no-cycle`).
  Deferred to Task 3.4 (facades): palette selection state
  (`colorSelected` / mark mode), the editor `setGridLength`
  resize, and wiring `History` into undo/redo — input/facade
  concerns, not domain logic; if the wiring duplicates across
  facades, extraction will be proposed then. The v1 `check()`
  error count remains covered by `validateAll`'s structured
  report (Phase 1 decision).
- Task 3.4 decisions and divergences (thin facades): the shared
  wiring was extracted into the internal `src/facade-session.ts`
  (composed model + history, palette selection, zoom, recording
  renderer stub, lifecycle) instead of duplicated in both
  facades — the extraction Task 3.1 deferred; spec section 2.2
  lists only `nonogram.ts` / `editor.ts` at this layer, so the
  extra internal file is a recorded divergence, justified by the
  Phase 3 no-duplication gate (Task 3.5). `getState()` returns
  the `PuzzleState` object from spec section 2.4 (with the real
  `historyLength` from the composed `History`); the v1 string
  form remains available as `serializeState` / `parseState` in
  the core. `init` validates data through `parsePuzzle` and
  throws typed errors (v1 trusted the JSON blindly), and facade
  methods throw before `init` / after `destroy` instead of the
  v1 silent no-ops. The `receiveMove` event is dispatched on the
  instance container, not on `document` as in v1, so instances
  stay isolated; `makeMove` / `undoMove` never re-emit, as in
  v1, keeping move relaying loop-free — local emission is wired
  to pointer input in Phase 4. `solve()` records a history state
  (v1 did not), so undo crosses a solve. Editor `setGridLength`
  rebuilds the fixed-dimension core model at the new square size
  preserving the overlapping drawing and marks, restarts undo
  history there (old-dimension snapshots cannot load back) and
  throws `RangeError` on invalid values instead of the v1 silent
  ignore. The v1 editor `maximize` / `minimize` are not
  implemented: spec section 2.4 lists zoom only on `Nonogram`,
  where they exist as deprecated wrappers over `setZoom`
  (factor steps of `value / 20`, the v1 default cell size, one
  redraw instead of the O(grid) attribute rewrite).
- Phase 3 gate (Task 3.5): duplication verification complete —
  objective O5 (zero duplicated domain logic between editor and
  nonogram) is met. Method: normalized duplicate-block search
  (4+ consecutive code lines, comments and blank lines ignored)
  across every `src/` file except `src/legacy/`, identical-line
  and definition-name searches, and manual review of the Task 3.1
  extractions and both facades. Before the fix the scan found one
  duplicated block of 6 lines — the empty-marks `PuzzleState`
  literal in `src/core/parse.ts` and `src/facade-session.ts` —
  and the same literal shape in three more sites
  (`src/core/model.ts`, `src/core/history.ts`, `src/editor.ts`);
  all five now construct state through `createPuzzleState` in
  `src/core/state.ts`. The only block left after the fix is the
  `getState` / `loadState` delegation pair shared by the two
  facade APIs, which is interface surface over the shared
  session, not domain logic. Same-name methods elsewhere are
  interface implementations (`Renderer` stub), facade-to-session
  delegations, or core operations the facades expose — each
  behavior is implemented exactly once. Where every extracted
  function lives now:
  - grid, paint/mark/unmark, freeze/unfreeze, solve, palette
    replacement (`setColors`), state object form
    (`toState` / `loadState`) and editor JSON generation
    (`toPuzzleJson`): `src/core/model.ts`
    (`createModel` / `PuzzleModel`);
  - clue computation: `src/core/clues.ts` (`computeClues`);
  - line/board validation: `src/core/validate.ts`
    (`validateCell` / `validateAll`);
  - undo/redo history: `src/core/history.ts` (`History`);
  - puzzle input validation and the v1 saved-state string pair:
    `src/core/parse.ts` (`parsePuzzle`, `serializeState`,
    `parseState`, `toCellIndex`);
  - move relay domain half: `src/core/events.ts`
    (`applyMove` / `revertMove`, exact `receiveMove` payload);
  - `PuzzleState` construction: `src/core/state.ts`
    (`createPuzzleState`, this gate);
  - shared assertions: `src/core/assert.ts`
    (`assertNever` / `assertDefined`);
  - renderer contract: `src/render/renderer.ts`
    (`Renderer` / `DirtyRegion`, no implementation yet);
  - pointer translation: `src/input/pointer.ts`
    (`translatePointerInput`, `InputHandler` contract);
  - shared facade wiring (model + history composition, palette
    selection, zoom, renderer stub, lifecycle):
    `src/facade-session.ts` (internal);
  - product-specific surface only: `src/nonogram.ts` (check,
    solve, freeze, move relaying, `onFinish` / `onMove`, zoom)
    and `src/editor.ts` (points as drawing, `setGridLength`,
    `setPalette`, `generateJson`, `onChange`).
    Validation on this branch: `npm ci`, `npx tsc --noEmit`,
    `npm run lint` (0 errors), `npm test` (206 tests in 16 files)
    and `npm run build` all green; the core still imports no DOM,
    render or input module. Phase 3 is complete except Task 3.6
    (Node 24 tooling migration), which runs next, before Phase 4.

## [1.2.3] - 2023-03-21 (Nonogram)

- Bug fix on mark squares when the `keepCorrectPaintedSquares`
  configuration is enabled.
- Improvement on the freeze functionality.
- PR #32 ("Nonogram Version 1.2.3").

## [1.0.0] (Editor)

- First version of the editor.
