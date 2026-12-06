# ADR-001: Canvas 2D as the v2.0.0 renderer

## Status

Proposed

## Context

The v1 library renders with SVG: thousands of nodes per instance
(a 30x30 grid is 3,600+ nodes; the editor pre-allocates 12,500
fixed nodes), state lives in the DOM, each interaction scans the
whole grid (O(grid)), and undo serializes the entire SVG. There is
no touch support and no responsiveness.

## Decision

Adopt **Canvas 2D** as the recommended renderer for v2.0.0, with an
in-memory state model, undo by model snapshot, and Pointer Events
plus `ResizeObserver`/DPR — keeping the puzzle JSON format and the
essential public API.

This decision is only final after the Phase 2 benchmark (Task 2.4).
Until then its status stays `Proposed`.

## Alternatives considered

- **A. Keep SVG, optimized:** lower risk, accessibility "for free",
  but keeps the DOM performance ceiling. Partial gain only.
- **B. Canvas 2D (recommended):** 1 element per instance, dirty-region
  redraw, O(1) hit-test, cheap undo, unified Pointer Events, DPR
  scaling. Cost: reimplement hit-test, hover and accessibility.
- **C. Hybrid Canvas + DOM:** grid in Canvas, clues in DOM. Pragmatic
  if clue accessibility is the top priority and the full ARIA layer
  is not wanted in v2.0.0. Permanent cost of keeping two layers in sync.
- **D. WebGL:** not recommended. Complexity with no benefit for 2D
  rectangles and text.

## Consequences

- If accepted: hit-test, hover, cursor, focus and the clue ruler
  must be reimplemented; the ARIA layer is mandatory; per-cell
  inspection in DevTools is lost (mitigated with a debug mode via
  `getState()` and a coordinate overlay in development).
- If rejected: fall back to option A; Phases 4-5 become "optimized
  SVG renderer"; update the spec before proceeding.

## Baseline measured (Task 2.2)

Measured with `npm run bench:v1` (same scenarios, same metric
definitions and same timing constants as the model harness — see
`bench/README.md`), in Google Chrome for Testing 158.0.8127.107,
on 2026-12-06. Full results in `bench/results/v1-baseline.json`.
Timings are real-browser timings on the machine that ran them:
compare orders of magnitude, not single digits. The deterministic
metrics (`domNodes`, `undoMemoryBytes`, `undoSerialized`) are exact.

| Scenario | mount (ms) | move (ms) | drag (fps) | resize (ms) | zoom step (ms) | DOM nodes | undo, snapshot-equiv. | undo, serialized total | Canvas (Task 2.3) |
| -------- | ---------: | --------: | ---------: | ----------: | -------------: | --------: | --------------------: | ---------------------: | ----------------- |
| 20 (20x20) | 25.4 | 1.84 | 196 | 6.0 | 5.9 | 2,327 | 80 KB | 12.9 MB | TBD |
| 30 (30x30) | 34.7 | 3.74 | 90 | 0.1 | 12.6 | 5,111 | 180 KB | 29.2 MB | TBD |
| 50 (50x50) | 93.0 | 14.58 | 21 | 0.0 | 45.2 | 14,135 | 500 KB | 81.1 MB | TBD |
| editor-max (125x50) | 111.8 | 10.52 | 26 | 0.0 | 31.4 | 12,695 | 1.25 MB | 58.6 MB | TBD |

Notes on the numbers:

- **A move gets slower as the grid grows** (1.8 ms at 20x20, 14.6 ms
  at 50x50): every `makeMove` validates the whole grid and
  serializes the whole SVG once (`#validate` + `#addState`). The
  cost of one move is O(grid), not O(move).
- **Drag falls below 60 fps at 30x30 and beyond** (90 fps at 30x30,
  21 fps at 50x50, 26 fps at editor-max): a drag stroke is not
  fluid on larger grids in the v1.
- **DOM nodes**: 2,327 at 20x20, 14,135 at 50x50. The editor always
  builds the full 125x50 grid (12,695 nodes), whatever the puzzle
  size.
- **Undo is the heaviest cost**: the v1 keeps one serialized SVG
  string per state, with no cap — 101 states retained after 100
  moves, 12.9 MB at 20x20 and 81.1 MB at 50x50 (mean 128 KB and
  803 KB per state). The snapshot-equivalent column (80 KB to
  500 KB) is what the same history costs as model snapshots
  (100 states x cells x 2 bytes), for comparison.
- **`resizeMs` is ~0 because the integer cell size barely moves**
  across the harness's five containers, so most of those resizes
  are no-ops for the v1. The `zoom step` column is the cost a user
  actually feels when zooming: one `maximize(1)` rebuilds every
  node's geometry (5.9 ms at 20x20, 45.2 ms at 50x50).

For reference, the model driver (Phase 1 core, no rendering)
measures the same scenarios in microseconds per move with 0 DOM
nodes — that is the ceiling the renderer has to stay close to, and
what the Canvas prototype (Task 2.3) is measured against.

## Conditions (non-negotiable)

1. **Benchmark before rewriting** (Phase 2): measure current SVG vs.
   the Canvas prototype at 30x30 and 50x50 (creation time, time per
   move, FPS while dragging, memory). If the measured gain is small,
   re-evaluate option A before proceeding.
2. **Accessibility as a requirement, not as a follow-up:** ARIA layer
   + keyboard navigation in the same version (Phase 6).
3. **Preserved contract:** JSON and `getState`/`loadState`/`receiveMove`
   preserved; breaking changes only where unavoidable.

## References

- Spec § 2.5 (Canvas 2D, Pointer Events, ResizeObserver/DPR rules)
- Phase 2 benchmark (Tasks 2.1-2.4)
