// src/core/calculated.ts — calculated values (v1 parity, Task 5.3).
//
// The v1 editor and nonogram both showed two numbers following the
// pointer: the length of the horizontal run of the hovered cell's
// color through that cell, drawn right of its row, and the length
// of the vertical run, drawn below its column, both numbers in the
// cell's color (gray for an empty cell). The feature was missing
// from the v2 plan/spec parity inventory and was recovered after
// the author's local testing. The counting itself is domain logic
// shared by both boards, so it lives here exactly once; renderers
// only draw the result. No DOM, no Canvas.

import type { PuzzleModel } from './model.js'
import type { CellIndex, CellPosition } from './types.js'

/** The two run lengths through a cell and the color they share. */
export interface CalculatedValues {
  /** Consecutive cells of `color` in the row, through the cell. */
  readonly horizontal: number
  /** Consecutive cells of `color` in the column, through the cell. */
  readonly vertical: number
  /** Color index of the hovered cell (0 = empty run). */
  readonly color: CellIndex
}

/**
 * One transient drag-preview cell overlaid on the model while
 * counting, so the numbers grow with the preview segment exactly
 * as the v1 auxiliary layer fed `#refreshCalculatedValues`.
 */
export interface CalculatedOverlayCell {
  readonly i: number
  readonly j: number
  readonly color: CellIndex
}

/**
 * Computes the calculated values for `position`: the lengths of
 * the horizontal and vertical runs of the cell's effective color
 * passing through it. The effective color is the overlay color
 * when a preview cell covers the position, else the model color —
 * so an erase preview counts as empty, and a paint preview extends
 * the run before the gesture commits. Marks never affect the
 * count, as in v1. Throws `RangeError` for a position outside the
 * grid, like the model accessors.
 */
export function computeCalculatedValues(
  model: PuzzleModel,
  position: CellPosition,
  overlay: readonly CalculatedOverlayCell[] = [],
): CalculatedValues {
  const { i, j } = position
  if (
    !Number.isInteger(i) ||
    !Number.isInteger(j) ||
    i < 0 ||
    i >= model.width ||
    j < 0 ||
    j >= model.height
  ) {
    throw new RangeError(
      `Cell position (${i}, ${j}) is outside the ${model.width}x${model.height} grid.`,
    )
  }
  const overlayColors = new Map<string, CellIndex>()
  for (const cell of overlay) {
    overlayColors.set(`${cell.i},${cell.j}`, cell.color)
  }
  const colorAt = (x: number, y: number): CellIndex =>
    overlayColors.get(`${x},${y}`) ?? model.getCell({ i: x, j: y })
  const color = colorAt(i, j)
  let horizontal = 1
  for (let x = i - 1; x >= 0 && colorAt(x, j) === color; x--) {
    horizontal++
  }
  for (let x = i + 1; x < model.width && colorAt(x, j) === color; x++) {
    horizontal++
  }
  let vertical = 1
  for (let y = j - 1; y >= 0 && colorAt(i, y) === color; y--) {
    vertical++
  }
  for (let y = j + 1; y < model.height && colorAt(i, y) === color; y++) {
    vertical++
  }
  return { horizontal, vertical, color }
}
