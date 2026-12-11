# ADR-001: Canvas 2D as the v2.0.0 renderer

## Status

Accepted

## Context

The v1 library renders with SVG: thousands of nodes per instance
(a 30x30 grid is 3,600+ nodes; the editor pre-allocates 12,500
fixed nodes), state lives in the DOM, each interaction scans the
whole grid (O(grid)), and undo serializes the entire SVG. There is
no touch support and no responsiveness.

## Decision

Adopt **Canvas 2D** as the renderer for v2.0.0, with an in-memory
state model, undo by model snapshot, and Pointer Events plus
`ResizeObserver`/DPR — keeping the puzzle JSON format and the
essential public API.

**Status: Accepted** — decided in Task 2.4 (Checkpoint 2,
2026-12-06) on the measured numbers in "Baseline measured" and
"Decision record" below. The benchmark confirmed the recommendation
by orders of magnitude in every metric, so the decision is final.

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

## Baseline measured (Tasks 2.2 and 2.3)

Measured with `npm run bench:v1` (v1) and `npm run bench:canvas`
(Canvas prototype) — same scenarios, same metric definitions and
same timing constants as the model harness (see `bench/README.md`),
in Google Chrome for Testing 158.0.8127.107, on 2026-12-06. Full
results in `bench/results/v1-baseline.json` and
`bench/results/canvas-prototype.json`. Timings are real-browser
timings on the machine that ran them: compare orders of magnitude,
not single digits. The deterministic metrics (`domNodes`,
`undoMemoryBytes`, `undoSerialized`) are exact. The `zoom` column is
the cost of one real zoom step (one cell-size step, which rebuilds
every node in the v1 and redraws the whole grid in the Canvas
prototype); the harness `resize` column is often ~0 for both,
because the integer cell size barely moves across its five
containers.

| Scenario            | mount v1 | mount Canvas | move v1 | move Canvas | drag v1 | drag Canvas | resize v1 | resize Canvas | zoom v1 | zoom Canvas | DOM v1 | DOM Canvas | undo snap. v1 | undo snap. Canvas | undo serialized (v1 only) |
| ------------------- | -------: | -----------: | ------: | ----------: | ------: | ----------: | --------: | ------------: | ------: | ----------: | -----: | ---------: | ------------: | ----------------: | ------------------------: |
| 20 (20x20)          |     25.4 |          0.9 |    1.84 |      0.0033 |     196 |      78,000 |       6.0 |           1.7 |     5.9 |         1.8 |  2,327 |          1 |         80 KB |             80 KB |                   12.9 MB |
| 30 (30x30)          |     34.7 |          0.4 |    3.74 |      0.0021 |      90 |     124,200 |       0.1 |             0 |    12.6 |         1.1 |  5,111 |          1 |        180 KB |            180 KB |                   29.2 MB |
| 50 (50x50)          |     93.0 |          0.7 |   14.58 |      0.0010 |      21 |     262,692 |       0.0 |             0 |    45.2 |         0.9 | 14,135 |          1 |        500 KB |            500 KB |                   81.1 MB |
| editor-max (125x50) |    111.8 |          2.2 |   10.52 |      0.0009 |      26 |     239,649 |       0.0 |             0 |    31.4 |         0.7 | 12,695 |          1 |       1.25 MB |           1.25 MB |                   58.6 MB |

Notes on the v1 numbers:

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
  are no-ops for the v1. The `zoom` column is the cost a user
  actually feels when zooming: one `maximize(1)` rebuilds every
  node's geometry (5.9 ms at 20x20, 45.2 ms at 50x50).

## Canvas prototype measured (Task 2.3)

The prototype (`bench/canvas-prototype.ts`, disposable — not the
final renderer) is grid + paint + dirty-region redraw only: no
clues, no accessibility, no Pointer Events, no DPR scaling. Its cell
array mirrors the Phase 1 model's `Uint8Array` layout; the model
cost itself is already measured by the `model` driver
(microseconds per move), so the numbers above measure the draw cost
the prototype adds. The final renderer (Phase 4) drives the real
model and adds the missing features; the feature gap does not change
the orders of magnitude below.

What the side-by-side table shows:

- **Mount is 28x to 133x faster** (0.4–2.2 ms vs 25.4–111.8 ms):
  one canvas element plus a full draw, instead of thousands of SVG
  nodes.
- **A move is flat, not O(grid)**: ~0.001–0.003 ms at every size —
  the dirty-region redraw is O(1) per move — vs 1.8–14.6 ms in the
  v1, which grows with the grid (roughly 500x to 15,000x faster).
  The Canvas move time sits near the timer resolution; read the
  order of magnitude, not the digits.
- **Drag stays orders of magnitude above the 60 fps bar**
  (78,000–263,000 fps of paint throughput vs 21–196 fps). Read
  honestly: the harness drag loop paints synchronously, without
  vsync, so both numbers are paint throughput, not displayed frame
  rates — but they are measured the same way, and the v1 falls
  below 60 fps of throughput at 30x30 while the Canvas prototype
  stays far above it at every size. Repeated runs give the same
  orders of magnitude (mount under 2.5 ms, move ~0.001–0.004 ms,
  zoom ~1–2 ms); one repeated run showed a single low drag outlier
  (10,761 fps at 20x20) from a scheduling stall, so single-run drag
  digits vary — the orders of magnitude are what matter.
- **A zoom step is 0.7–1.8 ms vs 5.9–45.2 ms** (3x to 50x): a full
  Canvas redraw instead of rebuilding every node's geometry.
- **DOM nodes: 1 vs thousands.** The prototype creates exactly one
  element per instance, as the target architecture requires.
- **Undo is identical in the snapshot column by design** (same
  100-state history, same payload). The difference is the last
  column: the v1 additionally retains 12.9–81.1 MB of serialized SVG
  strings, with no cap; the Canvas prototype never serializes
  anything, so its retained undo is exactly the snapshot column.

For reference, the model driver (Phase 1 core, no rendering)
measures the same scenarios in microseconds per move with 0 DOM
nodes — that is the ceiling the renderer has to stay close to, and
the Canvas prototype stays within a few microseconds of it per move
while adding the actual drawing.

## Decision record (Task 2.4 — Checkpoint 2)

Decided on 2026-12-06, in Google Chrome for Testing
158.0.8127.107, from `bench/results/v1-baseline.json` (Task 2.2)
and `bench/results/canvas-prototype.json` (Task 2.3). Canvas 2D is
clearly superior in every measured metric, at every size — the gain
is not marginal, so option A (optimized SVG) is not taken:

- **Mount:** 28x to 133x faster (0.4–2.2 ms vs 25.4–111.8 ms).
- **Move:** ~500x to 15,000x faster, and flat (~0.001–0.003 ms at
  every size, O(1) per dirty region) instead of growing with the
  grid (1.8–14.6 ms, O(grid)).
- **Drag:** the v1 falls below 60 fps of paint throughput at 30x30
  (90 fps) and beyond (21 fps at 50x50, 26 fps at editor-max);
  the Canvas prototype stays orders of magnitude above 60 fps at
  every size (78,000–263,000 fps of throughput).
- **Zoom step:** 3x to 50x faster (0.7–1.8 ms vs 5.9–45.2 ms).
- **DOM nodes:** 1 per instance vs 2,327–14,135.
- **Undo:** the v1 retains 12.9–81.1 MB of serialized SVG strings
  with no cap; the Canvas prototype retains only the model
  snapshots (80 KB–1.25 MB), never serializing anything.

Read honestly: the harness drag loop paints synchronously, without
vsync, so both drag numbers are paint throughput, not displayed
frame rates — but they are measured the same way on both sides.
Single-run digits vary (one repeated run showed a single low drag
outlier of 10,761 fps at 20x20 from a scheduling stall); the orders
of magnitude are what matter, and they are the same across repeated
runs. The prototype has no clues, no accessibility, no Pointer
Events and no DPR scaling, but that feature gap does not change the
orders of magnitude: the final renderer (Phase 4) adds those
features on the same drawing path.

Consequences of accepting:

- Proceed to Phase 3 (shared core), then Phase 4 (final Canvas
  renderer, spec § 2.5).
- The prototype (`bench/canvas-prototype.ts`) is disposable: it is
  not the base of the final renderer and is never imported by
  `src/`.
- The ARIA layer and keyboard navigation remain mandatory in the
  same version (Phase 6); Canvas without ARIA is a regression and
  cannot ship.

## Phase 4 gate measured (Task 4.6)

The Phase 2 benchmark was repeated against the final renderer —
the real `Nonogram` facade with the Canvas renderer (Tasks
4.1-4.2), Pointer Events wiring (Task 4.3), zoom (Task 4.4) and
the v1 interaction parity of Task 4.5 (drag preview, pencil
cursor, middle-button cycle), clues, validation, history and
HTML controls included — with `npm run bench:v2` (`canvas-v2`
driver, `bench/canvas-v2.ts`): same scenarios, same metric
definitions and timing constants, same Google Chrome for Testing
158.0.8127.107, on 2026-12-09. Full results in
`bench/results/canvas-v2.json`; the driver mapping and its
documented differences are in `bench/README.md`. Three full runs
gave the same picture (mount 3.2-13.2 ms at 20x20-50x50, move
0.28-0.73 ms, drag 258-636 fps); the table records the last run.
As in Phase 2, compare orders of magnitude, not single digits;
`domNodes` and `undoMemoryBytes` are exact.

An earlier gate run (closed PR #64, before Task 4.5) measured the
drag loop through synchronous `makeMove` paints. The gate was
renumbered after the parity task so the recorded numbers measure
the final path: the drag metric now dispatches real Pointer
Events — one gesture per frame, preview segment across 4 cells,
commit on release. The preview path is visibly more expensive
than the `makeMove` loop (drag 636/394/264 fps here against
729/639/302 fps in the closed run, same scenarios), which is the
honest cost of preview redraw plus commit per gesture; it stays
far above the v1.

| Scenario            | mount v1 | mount final | move v1 | move final | drag v1 | drag final | zoom v1 | zoom final | DOM v1 | DOM final | undo serialized v1 | undo final |
| ------------------- | -------: | ----------: | ------: | ---------: | ------: | ---------: | ------: | ---------: | -----: | --------: | -----------------: | ---------: |
| 20 (20x20)          |     25.4 |         4.6 |    1.84 |       0.28 |     196 |        636 |     5.9 |        6.8 |  2,327 |         9 |            12.9 MB |      80 KB |
| 30 (30x30)          |     34.7 |         4.9 |    3.74 |       0.39 |      90 |        394 |    12.6 |        7.8 |  5,111 |         9 |            29.2 MB |     180 KB |
| 50 (50x50)          |     93.0 |        13.2 |   14.58 |       0.73 |      21 |        264 |    45.2 |       10.4 | 14,135 |         9 |            81.1 MB |     500 KB |
| editor-max (125x50) |    111.8 |        23.7 |   10.52 |       1.29 |      26 |        183 |    31.4 |       19.1 | 12,695 |         9 |            58.6 MB |    1.25 MB |

Times in ms; drag in fps of gesture throughput (synchronous
pointer gestures, no vsync, measured the same way on both sides
— see the Phase 2 notes). The `zoom` column is one real zoom
step (one cell-size step, full redraw). `editor-max` is a
125x50 nonogram in v2 (the editor renderer is Phase 5); the v1
measured its editor class.

What the gate numbers show:

- **The acceptance criterion is met.** Playing 30x30 and 50x50 is
  fluid and better than the v1 in every metric: drag throughput
  394 and 264 fps against the v1's 90 and 21 (the v1 fell below
  the 60 fps bar at 30x30; the final renderer stays more than 4x
  above it even at 50x50, preview included), move about 10x and
  20x faster, mount about 7x faster, zoom step faster, 9 DOM
  nodes instead of thousands, undo snapshots instead of tens of
  MB of serialized SVG. Painting by mouse and touch and the
  preserved `getState`/`loadState`/`check`/`receiveMove`
  contract are covered by the Phase 4 E2E suite (20 tests,
  green).
- **The final renderer is slower than the disposable prototype,
  as expected, and the gap is the feature set.** The prototype
  (mount 0.4-2.2 ms, move ~0.001-0.003 ms, drag
  78,000-263,000 fps) drew a bare grid with no clues, validation,
  history or controls. A final-renderer move goes through the
  public `makeMove`: model update, history snapshot (a full state
  copy), row/column band redraw including clue squares and their
  text, and the finish check; a drag gesture adds event
  translation, the preview segment and its redraw, and the commit
  on release. That is the honest cost of playing the real game,
  and it still beats the v1 — which paid whole-grid validation
  plus whole-SVG serialization — at every size.
- **One number is worse than the v1, recorded honestly: the
  20x20 zoom step** (6.8 ms vs 5.9 ms). A zoom step is a full
  redraw, and the final redraw paints every clue square with its
  number as canvas text — hundreds of `fillText` calls the
  prototype never made and the v1 paid as SVG attribute writes.
  At 30x30 and beyond the v1's O(nodes) rebuild overtakes that
  cost and the final renderer wins (7.8 vs 12.6 ms; 10.4 vs
  45.2 ms), so the gate criterion — 30x30 and 50x50 — is not
  affected. The known fix, if zoom ever feels slow on small
  boards, is caching the clue layer on an offscreen canvas and
  blitting it per redraw; it is deliberately not done in the gate
  task, which measures rather than optimizes.
- **DOM nodes: 9 at every size** — one canvas plus the palette
  and zoom buttons, bounded by the controls, never by the grid.

Conclusion: Phase 4 closes with the decision confirmed on the
real renderer, not only on the prototype. Proceed to Phase 5
(editor renderer on the same base).

## Conditions (non-negotiable)

1. **Benchmark before rewriting** (Phase 2): done in Tasks 2.2–2.4
   — the gain is orders of magnitude, not small, so option A was
   not re-evaluated; the decision is recorded above.
2. **Accessibility as a requirement, not as a follow-up:** ARIA layer
   - keyboard navigation in the same version (Phase 6).
   Revised on 2026-12-10 — see "Revision (Task 6.3)" below: keyboard
   navigation, visible focus and contrast stay in 2.0.0; the ARIA
   layer and textual fallback were removed from the 2.0.0 scope,
   with no commitment to a future version.
3. **Preserved contract:** JSON and `getState`/`loadState`/`receiveMove`
   preserved; breaking changes only where unavoidable.

## Revision (Task 6.3, 2026-12-10): ARIA layer removed from 2.0.0, future undecided

The original decision above is kept as history. This section revises
condition 2 only; the Canvas 2D decision itself is unchanged.

Task 6.3 implemented the full ARIA layer and textual clue fallback
(PR #72): `role="application"` canvas, live-region announcements of
the focused cell, progress and completion, and visually hidden
row/column clue lists, at O(width + height) DOM nodes, with green
automated tests. Lucas then tested it with a real screen reader
(VoiceOver on macOS) on 2026-12-10. The verdict: it works, but it
is too verbose to be genuinely usable, and polishing announcement
wording, cadence and navigation into a good screen-reader experience
is a large piece of work in its own right — larger than what fits
the 2.0.0 scope, and a permanent maintenance cost every future
feature would have to keep in sync.

Decision (Lucas, 2026-12-10): full accessibility — ARIA layer plus
textual fallback — is no longer a 2.0.0 requirement. Whether it is
implemented in some future version is undecided: there is no
planned release for it and no commitment that it will ship. If it
is ever revisited, it would need to be designed and polished with
real screen-reader testing from the start. PR #72 was closed
unmerged;
its branch (`feature/6.3-aria-layer`) is kept as the reference
implementation. What stays in 2.0.0 from Phase 6: keyboard play and
editing with hold-to-preview gestures and visible cell focus
(Task 6.2), and the contrast fixes from Task 6.3 (clue numbers
black or white by WCAG ratio, validated-line numbers adjusted to
4.5:1, calculated-values gray darkened to `#767676`).

## References

- Spec § 2.5 (Canvas 2D, Pointer Events, ResizeObserver/DPR rules)
- Phase 2 benchmark (Tasks 2.1-2.4)
