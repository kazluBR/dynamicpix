# Benchmark harness

Reproducible benchmark for DynamicPix v2.0.0 (Phase 2, Task 2.1).

The harness measures fixed scenarios with fixed metrics, so the v1
baseline (Task 2.2) and the Canvas prototype (Task 2.3) are compared
on the same puzzles, with the same definitions, through the same code
path. What varies between those tasks is only the **driver**: a
`BenchmarkDriver` mounts an instance, paints cells, resizes it and
reports how many DOM nodes it created. This directory ships the
`model` driver (the Phase 1 in-memory core, no rendering); the `v1`
and `canvas` drivers arrive in Tasks 2.2 and 2.3.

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

| Metric            | Definition                                                                                                    | What it tells you                                                                                                                                                                                                                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mountMs`         | Median time to build the instance, over 5 runs.                                                               | Cost of creating/mounting one game. For v1 this includes building the SVG DOM; for the model driver it is just `createModel`.                                                                                                                                                                            |
| `moveMs`          | Mean time to paint one cell (every cell painted once).                                                        | Cost of a single move. The model driver paints in microseconds; a DOM driver pays a node update per move.                                                                                                                                                                                                |
| `dragFps`         | Frames per second while drag-painting: at least 120 frames, 4 cells painted per frame along a row-major path. | Whether a drag stroke stays fluid. 60 fps is the bar for a smooth drag. The model driver reports a very high number because no drawing happens per frame — it is the ceiling imposed by the model alone, not the frame rate a user would see. The Canvas driver (Task 2.3) adds the draw cost per frame. |
| `resizeMs`        | Median time of a resize/zoom, over 5 runs.                                                                    | Cost of adapting to a new container size. For v1 this rebuilds the SVG; for the model driver it is the O(1) layout math the renderer derives the cell size from.                                                                                                                                         |
| `domNodes`        | DOM nodes the mounted instance created.                                                                       | The v1 cost driver: the editor pre-allocates 12,500 SVG nodes at 125x50. The model driver creates 0; Canvas creates 1 element per instance.                                                                                                                                                              |
| `undoMemoryBytes` | Undo-history payload bytes after `undoMoves` (100) moves.                                                     | Memory retained by undo. It is the deterministic snapshot payload: 1 byte per cell color + 1 byte per mark, per stored state (`states x cells x 2`). The v1 undo serializes the whole SVG per move; its driver measures the serialized string length the same way, so the numbers stay comparable.       |
| `undoMoves`       | Moves recorded in the undo history (always 100).                                                              | The `History` default limit (Task 1.6).                                                                                                                                                                                                                                                                  |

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

## What this harness does not measure (yet)

The `model` driver measures the Phase 1 core only — no rendering,
no input handling, no browser. DOM cost appears with the `v1`
driver (Task 2.2) and the per-frame draw cost with the `canvas`
driver (Task 2.3). Until then, `dragFps` and `resizeMs` from the
model driver are lower bounds, not user-visible frame rates.
