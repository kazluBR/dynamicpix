# Benchmark harness

Reproducible benchmark for DynamicPix v2.0.0 (Phase 2, Task 2.1).

The harness measures fixed scenarios with fixed metrics, so the v1
baseline (Task 2.2), the Canvas prototype (Task 2.3) and the final
Canvas renderer (Task 4.6, the Phase 4 gate) are compared on the
same puzzles, with the same definitions, through the same code
path. What varies between those tasks is only the **driver**: a
`BenchmarkDriver` mounts an instance, paints cells, resizes it and
reports how many DOM nodes it created. This directory ships the
`model` driver (the Phase 1 in-memory core, no rendering). The `v1`
driver (Task 2.2) runs in a real browser instead — see
[Measuring the v1 baseline](#measuring-the-v1-baseline-browser-runner)
— because the legacy code needs a real DOM/SVG implementation; the
`canvas` driver (Task 2.3) joins it there — see
[Measuring the Canvas prototype](#measuring-the-canvas-prototype-browser-runner)
— and so does the `canvas-v2` driver (Task 4.6) — see
[Measuring the final renderer](#measuring-the-final-renderer-browser-runner).

## How to run

```bash
npm run bench -- --scenario 20
```

| Flag            | Values                                | Default                    |
| --------------- | ------------------------------------- | -------------------------- |
| `--scenario`    | `20`, `30`, `50`, `editor-max`, `all` | `all`                      |
| `--driver`      | `model`                               | `model`                    |
| `--json`        | (flag, no value)                      | off: human-readable + JSON |
| `--help` / `-h` | (flag, no value)                      | —                          |

Scenarios are fixed grids with fixed seeds (`bench/puzzles.ts`):
`20` is 20x20, `30` is 30x30, `50` is 50x50, `editor-max` is
125x50 — the largest grid the v1 editor allows.

## Output format

Every run prints one human-readable line per scenario, then the same
result as JSON (for automated comparison). With `--json` only the
JSON is printed.

Example (`npm run bench -- --scenario 20` — timings vary by machine):

```text
dynamicpix benchmark — driver: model
20 (20x20): mount 0.168 ms, move 0.0025 ms, drag 397556 fps, resize 0.0014 ms, domNodes 0, undoMemory 80000 B (100 moves)
--- JSON ---
{
  "driver": "model",
  "scenarios": [
    {
      "scenario": "20",
      "driver": "model",
      "width": 20,
      "height": 20,
      "mountMs": 0.168,
      "moveMs": 0.0025,
      "dragFps": 397556,
      "resizeMs": 0.0014,
      "domNodes": 0,
      "undoMemoryBytes": 80000,
      "undoMoves": 100
    }
  ]
}
```

## How to interpret each metric

| Metric            | Definition                                                                                                    | What it tells you                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mountMs`         | Median time to build the instance, over 5 runs.                                                               | Cost of creating/mounting one game. For v1 this includes building the SVG DOM; for the model driver it is just `createModel`; for the Canvas prototype it is creating the canvas plus a full draw.                                                                                                                                                                                                                                                                                                                        |
| `moveMs`          | Mean time to paint one cell (every cell painted once).                                                        | Cost of a single move. The model driver paints in microseconds; a DOM driver pays a node update per move; the Canvas prototype pays one dirty-region redraw.                                                                                                                                                                                                                                                                                                                                                              |
| `dragFps`         | Frames per second while drag-painting: at least 120 frames, 4 cells painted per frame along a row-major path. | Whether a drag stroke stays fluid. 60 fps is the bar for a smooth drag. The model driver reports a very high number because no drawing happens per frame — it is the ceiling imposed by the model alone, not the frame rate a user would see. The Canvas driver adds the draw cost per frame, so its number is paint throughput in the harness loop (synchronous paints, no vsync) — compare it with the v1 number measured the same way, not with a displayed frame rate.                                                |
| `resizeMs`        | Median time of a resize/zoom, over 5 runs.                                                                    | Cost of adapting to a new container size. For v1 this rebuilds the SVG; for the model driver it is the O(1) layout math the renderer derives the cell size from; for the Canvas prototype it recomputes the cell size and redraws the grid. The integer cell size barely moves across the harness's five containers, so this is often ~0 — the `zoom step` recorded per driver (`resizeRebuild` in the results files) is the resize cost a user actually feels.                                                           |
| `domNodes`        | DOM nodes the mounted instance created.                                                                       | The v1 cost driver: the editor pre-allocates 12,500 SVG nodes at 125x50. The model driver creates 0; Canvas creates 1 element per instance.                                                                                                                                                                                                                                                                                                                                                                               |
| `undoMemoryBytes` | Undo-history payload bytes after `undoMoves` (100) moves.                                                     | Memory retained by undo. It is the deterministic snapshot payload: 1 byte per cell color + 1 byte per mark, per stored state (`states x cells x 2`). The v1 driver reports this same snapshot-equivalent number so drivers stay comparable — and additionally measures what the v1 actually retains: the serialized SVG strings, recorded per scenario as `undoSerialized` in `bench/results/v1-baseline.json` (see below). The Canvas prototype keeps model snapshots only, so its retained undo is exactly this number. |
| `undoMoves`       | Moves recorded in the undo history (always 100).                                                              | The `History` default limit (Task 1.6).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

## Measuring the v1 baseline (browser runner)

The v1 driver cannot run in-process: the legacy code (read from
the `v1.2.3` tag, `dist/nonogram.js` and `dist/editor.js`; the
working copy under `src/legacy/` was removed in Task 7.5)
builds real SVG in the DOM, reads nodes back by id and serializes
the whole SVG for undo. It is measured in a real Chrome through
`bench/browser-bench.ts`, with the same scenarios, the same metric
definitions and the same timing constants as `bench/bench.ts` — the
page-side measurement mirrors `runScenario` step by step, so the
numbers are comparable with the `model` driver.

Prerequisite — Chrome for Testing (Playwright's own CDN is blocked
in this sandbox, so the browser comes from Chrome for Testing):

```bash
npx @puppeteer/browsers install chrome@stable
```

Run it:

```bash
npm run bench:v1 -- --scenario 20
npm run bench:v1 -- --scenario editor-max --json
```

| Flag            | Values                                | Default                    |
| --------------- | ------------------------------------- | -------------------------- |
| `--scenario`    | `20`, `30`, `50`, `editor-max`, `all` | `all`                      |
| `--driver`      | `v1`                                  | `v1`                       |
| `--json`        | (flag, no value)                      | off: human-readable + JSON |
| `--help` / `-h` | (flag, no value)                      | —                          |

Every run writes `bench/results/v1-baseline.json` (the recorded
baseline) and prints the same result. The file holds the harness
metrics plus, per scenario, `undoSerialized`: what the v1 actually
retains for undo — `statesRetained` (101: the initial state plus one
per move; the v1 has no history cap, unlike the v2 `History`),
`meanBytesPerState` and `totalBytes` of the serialized `#main` SVG
strings — and `resizeRebuild`: the time of one real zoom step
(`maximize(1)`), which rebuilds every node's geometry. It is recorded
separately because the harness `resizeMs` barely moves the integer
cell size across its five containers, so most of those resizes are
no-ops for the v1; the zoom-step number is the cost a user actually
feels when zooming.

How the v1 driver maps the harness operations (see
`runV1ScenarioInPage` in `bench/browser-bench.ts`):

- `mount`: `new nonogram({ size })` + `init(puzzle)` for the play
  scenarios; `new editor({ size })` + `init(puzzle)` for
  `editor-max`, which always builds the full 125x50 grid. The cell
  size comes from the scenario (`settings.gridLength`).
- `paintCell`: the nonogram paints through its public `makeMove`
  (which validates the whole grid and serializes the SVG once per
  move — that is the v1 cost being measured). The editor has no
  public move API, so it paints through the same mouse path a user
  takes: `mousedown` on the cell's aux rect, `mouseup` on the body
  (which ends the drag and saves the state).
- `resize`: the v1 has no container-based resize; its zoom is the
  cell size (`maximize`/`minimize`), which rebuilds every node's
  geometry. The target cell size is the one that fits the container.
- `domNodes`: the svg element itself plus every node it created.
- `snapshot`: the board read back from the DOM (`getState()` parsed
  for the nonogram; fills read directly for the editor, which has no
  `getState`/`loadState`).

The browser binary is resolved from `DYNAMICPIX_CHROME_PATH` first,
otherwise from the latest version under
`~/.cache/puppeteer/chrome` (the `@puppeteer/browsers` install
location). Timings are real-browser timings on the machine that ran
them — compare orders of magnitude, not single digits. The
deterministic metrics (`domNodes`, `undoMemoryBytes`,
`undoSerialized`) are exact and must match across runs.

## Measuring the Canvas prototype (browser runner)

The Canvas prototype (`bench/canvas-prototype.ts`, Task 2.3) is
measured in the same Chrome, through the same browser runner, with
the same scenarios, metric definitions and timing constants as the
v1 baseline. Run it:

```bash
npm run bench:canvas -- --scenario 20
npm run bench:canvas -- --scenario editor-max --json
```

| Flag            | Values                                | Default                    |
| --------------- | ------------------------------------- | -------------------------- |
| `--scenario`    | `20`, `30`, `50`, `editor-max`, `all` | `all`                      |
| `--driver`      | `canvas`                              | `canvas`                   |
| `--json`        | (flag, no value)                      | off: human-readable + JSON |
| `--help` / `-h` | (flag, no value)                      | —                          |

Every run writes `bench/results/canvas-prototype.json` (the recorded
prototype numbers) and prints the same result. The file holds the
harness metrics plus, per scenario, `resizeRebuild`: the time of one
resize that actually changes the cell size by one step, which
redraws the whole grid — the Canvas counterpart of the v1's zoom
step, recorded the same way so the two stay comparable.

How the Canvas driver maps the harness operations (see
`runCanvasScenarioInPage` in `bench/canvas-prototype.ts`):

- `mount`: create one `<canvas>` element and draw the full grid.
  The cell size comes from the scenario (`settings.gridLength`).
- `paintCell`: set the cell in the prototype's cell array and
  redraw only that cell (dirty region).
- `resize`: recompute the cell size for the container and redraw
  the grid.
- `domNodes`: 1 — the canvas element itself.
- `snapshot`: a defensive copy of the cell array.

The prototype is disposable and minimal: grid + paint + dirty-region
redraw only — no clues, no accessibility, no Pointer Events, no DPR
scaling. Its cell array mirrors the Phase 1 model's `Uint8Array`
layout (`j * width + i`); the model cost itself is already measured
by the `model` driver, so the prototype numbers measure the draw
cost. The final renderer (Phase 4) drives the real model and adds
the missing features; do not build on the prototype without review,
and do not import it from `src/`.

## Measuring the final renderer (browser runner)

The `canvas-v2` driver (Task 4.6, the Phase 4 gate) measures the
real thing: the `Nonogram` facade with the Canvas renderer
(Tasks 4.1-4.2), Pointer Events wiring (Task 4.3), zoom
(Task 4.4) and the v1 interaction parity of Task 4.5 (drag
preview, pencil cursor, middle-button cycle), clues, validation,
history and HTML controls included.
It runs in the same Chrome, through the same browser runner, with
the same scenarios, metric definitions and timing constants as the
v1 baseline. The library is loaded from source through a Vite dev
server the runner starts in-process — the same way the E2E harness
loads it — serving `bench/canvas-v2.html`, whose entry
(`bench/canvas-v2.ts`) exposes the measurement to the runner. Run
it:

```bash
npm run bench:v2 -- --scenario 20
npm run bench:v2 -- --scenario 50 --json
```

| Flag            | Values                                | Default     |
| --------------- | ------------------------------------- | ----------- |
| `--scenario`    | `20`, `30`, `50`, `editor-max`, `all` | `all`       |
| `--driver`      | `canvas-v2`                           | `canvas-v2` |
| `--json`        | (flag, no value)                      | off         |
| `--help` / `-h` | (flag, no value)                      | —           |

Every run writes `bench/results/canvas-v2.json` (the recorded gate
numbers) and prints the same result, including `resizeRebuild`:
the time of one zoom step growing the cell size by 1px, which
redraws the whole board — the counterpart of the v1 `maximize(1)`
step, recorded the same way so the two stay comparable. The gate
conclusion and the v1 x prototype x final table live in ADR-001.

How the `canvas-v2` driver maps the harness operations (see
`bench/canvas-v2.ts`):

- `mount`: `new Nonogram({ container })` + `init(puzzle)`, with the
  container width set so the cell size equals the scenario
  `settings.gridLength` (10px), clue area included — the same cell
  size the v1 and prototype drivers mount at.
- `paintCell`: the public `makeMove`, the same path the v1 driver
  measures. It includes what a real v2 move costs: model update,
  history snapshot, row/column band redraw and the finish check.
- `drag`: real Pointer Events dispatched on the canvas — one
  gesture per frame: `pointerdown`, moves across 4 cells (the
  Task 4.5 preview segment), then `pointerup`, which flushes the
  preview and commits it (model, one history entry, validation,
  band redraw, finish check). That is the path a player actually
  drags through, measured synchronously like the v1 drag, so the
  numbers are throughput without vsync on both sides. In real use
  the handler batches preview redraws per animation frame, so a
  frame here is one preview redraw plus one commit for 4 painted
  cells. Segments tile each row (leftover columns are skipped when
  the width is not a multiple of 4); revisiting a segment toggles
  it, exactly as a player's repeated drag would.
- `resize`: zoom is the v2 resize (Task 4.4) — one `setZoom` to
  the cell size that fits the harness container, one redraw. As
  with the other drivers, the harness `resizeMs` median can land
  on no-op steps when the integer cell size barely moves; the
  `resizeRebuild` zoom step is the cost a user actually feels.
- `domNodes`: every element the instance created in the container
  — the canvas plus the palette and zoom buttons (9), bounded by
  the controls, never by the grid. The v1 counts its svg plus
  descendants; the prototype counts its single canvas.
- `snapshot`: the facade `getState()`.
- `editor-max` is measured as a 125x50 nonogram: the v1 measured
  its editor class, and the v2 editor renderer is Phase 5, so the
  scenario proves the play renderer at the editor's maximum grid.

## Determinism and comparability

- **Puzzles are deterministic.** Every scenario puzzle is generated
  from a fixed seed with a seeded PRNG (`mulberry32` in
  `bench/puzzles.ts`); there is no `Math.random()` anywhere in the
  harness. The same scenario always produces the same puzzle, and
  every generated puzzle is self-checked with `parsePuzzle` before
  it is used.
- **Timings vary between runs and machines.** Compare orders of
  magnitude and medians across repeated runs, not single digits.
  `undoMemoryBytes` and `domNodes` are deterministic and must match
  exactly across runs (e.g. scenario `20` always reports
  `undoMemoryBytes: 80000`).
- **Compare drivers with the JSON output.** Pipe `--json` into a
  file per driver and diff the `scenarios` arrays.

## Adding a driver (Tasks 2.2 and 2.3)

Implement `BenchmarkDriver` (`bench/bench.ts`: `mount`,
`paintCell`, `resize`, `domNodes`, `snapshot`, `restore`,
`destroy`), register it in `createDriver` / `listDriverNames`,
and run the same scenarios with `--driver <name>`. No measurement
code changes: the harness, the scenarios and the metric definitions
stay fixed.

That holds for drivers that can run in-process (the `model` driver).
A driver that needs a real browser — the `v1` driver (Task 2.2), the
`canvas` driver (Task 2.3) and the `canvas-v2` driver (Task 4.6) —
lives in the browser runner
(`bench/browser-bench.ts`) instead: same scenarios, same metric
definitions, same timing constants imported from `bench/bench.ts`,
with the measurement mirrored page-side (`runV1ScenarioInPage`).
Register it in `listBrowserDriverNames` there and run it with
`npm run bench:v1 -- --driver <name>`.

## What this harness does not measure (yet)

The `model` driver measures the Phase 1 core only — no rendering,
no input handling, no browser. The `v1` driver (Task 2.2) adds the
real DOM/SVG cost in Chrome, the `canvas` driver (Task 2.3) adds
the per-frame draw cost of the prototype, and the `canvas-v2`
driver (Task 4.6) measures the final renderer end to end through
the facade, drag preview included. What remains unmeasured:
real input latency (synthetic pointer events measure handler and
rendering cost, not the browser's input pipeline), DPR scaling
above 1 and the accessibility layer — Phase 6 concerns, measured
when those land.
