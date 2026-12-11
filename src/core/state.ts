// src/core/state.ts — PuzzleState construction (Task 3.5 gate).
//
// The single place that assembles a `PuzzleState` object. Before
// the Phase 3 duplication gate, the same object literal (cells,
// marks, width, height, historyLength) was built independently in
// the model, the history copy, the saved-state parser, the facade
// session and the editor resize — five copies of one shape, free
// to drift apart. Every construction now goes through here; the
// callers still own deriving the cells and marks they pass in.

import type { CellIndex, PuzzleState } from './types.js'

/**
 * Builds a `PuzzleState` for a `width` x `height` board from its
 * cells. Marks default to all `false` (a board with no marks, as
 * in a v1 saved state) and `historyLength` defaults to 0 (no
 * history recorded yet). The arrays are stored as given, without
 * copying: callers that need isolation (e.g. `History`) pass
 * their own defensive copies.
 */
export function createPuzzleState(
  cells: readonly CellIndex[],
  width: number,
  height: number,
  marks: readonly boolean[] = Array.from({ length: width * height }, () => false),
  historyLength = 0,
): PuzzleState {
  return { cells, marks, width, height, historyLength }
}
