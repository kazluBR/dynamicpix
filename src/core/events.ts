// src/core/events.ts — move events (Task 3.1).
//
// The `receiveMove` contract: every completed drag is reported as a
// `Move` with the exact v1 shape
// `{action, color, squares: [{i, j, previousColor}]}` — field names
// and structure never change (spec § 2.4, compatibility notes). In v1
// the move was dispatched as a DOM `CustomEvent` on the page root
// (`src/legacy/nonogram.js`, `#endColorsChange`) and consumed back
// through `makeMove` / `undoMove`, which is how a host page could
// relay moves between two instances. The core owns the domain half
// of that contract — applying and reverting a move on the model —
// while dispatching the DOM event and invoking the `onMove` callback
// belong to the facade (Task 3.4), because `src/core/` never imports
// the DOM.
//
// Payload values (divergence recorded in Phase 1, kept here): v1
// carried color strings in `color` / `previousColor` and omitted
// `previousColor` on MARK/UNMARK squares; v2 carries `CellIndex`
// values and always includes `previousColor`, per spec § 2.4. For
// MARK/UNMARK the move's `color` is the color that stays in the cell
// (see `src/core/model.ts`).
//
// Applying a move does not touch history: the caller (facade) pushes
// the resulting state, exactly as v1 `makeMove` called `#addState`
// after painting. Invalid positions or colors throw `RangeError`
// from the model accessors, so a malformed external move fails loudly
// instead of corrupting the grid. A move is applied square by square;
// if a later square is invalid, earlier squares stay applied — the
// same partial-application behavior as v1 `makeMove`.

import { assertNever } from './assert.js'
import type { PuzzleModel } from './model.js'
import type { Move } from './types.js'

// Extracted from src/legacy/nonogram.js makeMove (domain half: the
// SVG fill/opacity writes become model paint/mark/unmark; validation
// and history stay with the caller, as in v1).
/**
 * Applies an external move to the model: PAINT paints every square
 * with the move's color, MARK marks every square, UNMARK unmarks
 * every square. Marks never change cell colors.
 */
export function applyMove(model: PuzzleModel, move: Move): void {
  switch (move.action) {
    case 'PAINT':
      for (const square of move.squares) {
        model.paint({ i: square.i, j: square.j }, move.color)
      }
      return
    case 'MARK':
      for (const square of move.squares) {
        model.mark({ i: square.i, j: square.j })
      }
      return
    case 'UNMARK':
      for (const square of move.squares) {
        model.unmark({ i: square.i, j: square.j })
      }
      return
    default:
      return assertNever(move.action)
  }
}

// Extracted from src/legacy/nonogram.js undoMove (domain half, same
// split as applyMove above).
/**
 * Reverts a move previously applied with `applyMove`: PAINT paints
 * every square back to its `previousColor`, MARK unmarks, UNMARK
 * marks again. Applying then reverting the same move restores the
 * exact prior cells and marks.
 */
export function revertMove(model: PuzzleModel, move: Move): void {
  switch (move.action) {
    case 'PAINT':
      for (const square of move.squares) {
        model.paint({ i: square.i, j: square.j }, square.previousColor)
      }
      return
    case 'MARK':
      for (const square of move.squares) {
        model.unmark({ i: square.i, j: square.j })
      }
      return
    case 'UNMARK':
      for (const square of move.squares) {
        model.mark({ i: square.i, j: square.j })
      }
      return
    default:
      return assertNever(move.action)
  }
}
