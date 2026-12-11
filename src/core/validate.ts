// src/core/validate.ts — incremental validation (Task 1.5).
//
// Pure functions: no state, no DOM, no mutation of the model.
// `validateCell` reads only the row and the column of the given cell
// — O(row + column), never O(grid) — and `validateAll` checks every
// row and column (used only by an explicit `check()`).
//
// v1 semantics, reproduced exactly (verified in
// `src/legacy/nonogram.js`, `#validate` and `check`):
// - A line is `valid` when every cell matches the solution: the
//   painted color equals the solution color, and an empty cell (0)
//   matches a solution of 0. This is v1 `#validate`'s "validated"
//   line, which requires the full line to match, empties included.
// - A line is `invalid` when at least one cell is painted (non-zero)
//   with a color different from the solution. Such a cell can never
//   become right by painting more — it must be erased first. This is
//   exactly what v1 `check()` counts as an error: a cell whose color
//   differs from the solution *and* is painted (`opacity == '1'`).
//   Painting the wrong color where the solution is empty (0) is an
//   error too, for the same reason.
// - A line is `incomplete` when no cell is wrongly painted but at
//   least one cell is still empty (0) where the solution has a color.
//   v1 `#validate` leaves such a line unvalidated and `check()`
//   counts no error for it — the v2 `incomplete` state is the
//   explicit split of that third case, not a divergence.
// - Marks are ignored: v1 neither reads the mark overlay in
//   `#validate` nor in `check()`, so a marked cell validates exactly
//   like the same unmarked cell (its underlying color is what
//   counts). The model keeps that split (Task 1.4).
//
// No divergence from v1 was found: a line is v1-validated exactly
// when v2 reports it `valid`, and v1 `check()` counts an error in a
// line exactly when v2 reports it `invalid`.
//
// `validateCell` and `validateAll` agree by construction: validating
// every cell of the grid one by one and merging the reports yields
// the same `result`, `invalidRows` and `invalidColumns` as
// `validateAll` (each invalid line is reported once, by any of its
// cells).

import type { PuzzleModel } from './model.js'
import type { CellPosition, ValidationReport, ValidationResult } from './types.js'

/** Status of one row or column, under the v1 rules above. */
type LineStatus = ValidationResult

/**
 * Status of row `j`: scans the row left to right and stops at the
 * first wrongly painted cell (`invalid` dominates — the rest of the
 * line cannot change that verdict).
 */
function rowStatus(model: PuzzleModel, j: number): LineStatus {
  let status: LineStatus = 'valid'
  for (let i = 0; i < model.width; i++) {
    const position: CellPosition = { i, j }
    const cell = model.getCell(position)
    if (cell !== model.getSolutionCell(position)) {
      // A painted cell with the wrong color is an error; an empty
      // cell where the solution has a color only leaves the line
      // incomplete (it can still be painted correctly).
      if (cell === 0) {
        status = 'incomplete'
      } else {
        return 'invalid'
      }
    }
  }
  return status
}

/** Status of column `i`, same rules as `rowStatus`. */
function columnStatus(model: PuzzleModel, i: number): LineStatus {
  let status: LineStatus = 'valid'
  for (let j = 0; j < model.height; j++) {
    const position: CellPosition = { i, j }
    const cell = model.getCell(position)
    if (cell !== model.getSolutionCell(position)) {
      if (cell === 0) {
        status = 'incomplete'
      } else {
        return 'invalid'
      }
    }
  }
  return status
}

/** Merges the status of one row and one column into a single result. */
function mergeStatuses(row: LineStatus, column: LineStatus): ValidationResult {
  if (row === 'invalid' || column === 'invalid') {
    return 'invalid'
  }
  if (row === 'valid' && column === 'valid') {
    return 'valid'
  }
  return 'incomplete'
}

/**
 * Validates only the row and the column of `position` — O(row +
 * column). The report lists the row and/or the column when they are
 * invalid; `result` is the merge of the two line statuses. An
 * out-of-grid position throws `RangeError` (from the model accessors).
 *
 * Extracted from src/legacy/nonogram.js #validate (per-line validated
 * state) and check (wrongly painted cells), narrowed to the two lines
 * a move can affect.
 */
export function validateCell(model: PuzzleModel, position: CellPosition): ValidationReport {
  const row = rowStatus(model, position.j)
  const column = columnStatus(model, position.i)
  return {
    result: mergeStatuses(row, column),
    invalidRows: row === 'invalid' ? [position.j] : [],
    invalidColumns: column === 'invalid' ? [position.i] : [],
  }
}

/**
 * Validates every row and every column — O(grid). Used only by an
 * explicit `check()`; per-move validation uses `validateCell`.
 *
 * Extracted from src/legacy/nonogram.js #validate and check (whole
 * board form; v1 `check` returned an error count, v2 returns the
 * structured report).
 */
export function validateAll(model: PuzzleModel): ValidationReport {
  const invalidRows: number[] = []
  const invalidColumns: number[] = []
  let hasIncomplete = false
  for (let j = 0; j < model.height; j++) {
    const status = rowStatus(model, j)
    if (status === 'invalid') {
      invalidRows.push(j)
    } else if (status === 'incomplete') {
      hasIncomplete = true
    }
  }
  for (let i = 0; i < model.width; i++) {
    const status = columnStatus(model, i)
    if (status === 'invalid') {
      invalidColumns.push(i)
    } else if (status === 'incomplete') {
      hasIncomplete = true
    }
  }
  const result: ValidationResult =
    invalidRows.length > 0 || invalidColumns.length > 0
      ? 'invalid'
      : hasIncomplete
        ? 'incomplete'
        : 'valid'
  return { result, invalidRows, invalidColumns }
}
