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
