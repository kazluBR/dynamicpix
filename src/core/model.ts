// src/core/model.ts — in-memory puzzle model (Task 1.4).
//
// Pure domain model: the grid lives in a `Uint8Array` (1 byte per
// cell), indexed `j * width + i`, and the marks ("this cell is empty")
// live in a second `Uint8Array` of the same shape. In v1 the marks are
// an independent layer over the board, restored by undo together with
// the cells — the model keeps that split instead of folding marks into
// the grid. No DOM, no Canvas, no events: the renderer only draws this
// model, and input only calls `paint` / `mark` / `unmark`.
//
// The model starts empty (all cells 0, no marks): `puzzle.points` is
// the solution the player paints toward, not the starting grid, so it
// is not copied into the cells. `createModel` trusts its input to be a
// well-formed `PuzzleJson` (as produced by `parsePuzzle`, Task 1.2);
// only the structural minimum (positive integer dimensions) is
// re-checked here, so a programming error fails loudly instead of
// building a broken grid.
//
// A `Move` records one operation for undo and for the preserved
// `receiveMove` contract. For `MARK` / `UNMARK` the move's `color` is
// the color that stays in the cell: marking never changes the cell
// color, and v1's `move.color` for a mark is just the color selected
// at drag time, which carries no meaning for the mark itself.

import { assertDefined } from './assert.js'
import { toCellIndex } from './parse.js'
import type { CellIndex, CellPosition, Move, PuzzleJson, PuzzleState } from './types.js'

export interface PuzzleModel {
  readonly width: number
  readonly height: number
  readonly colors: readonly string[]
  getCell(position: CellPosition): CellIndex
  paint(position: CellPosition, color: CellIndex): Move
  mark(position: CellPosition): Move
  unmark(position: CellPosition): Move
  toState(): PuzzleState
  loadState(state: PuzzleState): void
}

class PuzzleModelImpl implements PuzzleModel {
  readonly width: number
  readonly height: number
  readonly colors: readonly string[]
  private readonly cells: Uint8Array
  private readonly marks: Uint8Array

  constructor(puzzle: PuzzleJson) {
    const { width, height } = puzzle.settings
    if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) {
      throw new RangeError(`Puzzle dimensions must be positive integers, got ${width}x${height}.`)
    }
    this.width = width
    this.height = height
    // Defensive copy: later mutation of the caller's array must not
    // change the colors this model was built with.
    this.colors = [...puzzle.colors]
    this.cells = new Uint8Array(width * height)
    this.marks = new Uint8Array(width * height)
  }

  getCell(position: CellPosition): CellIndex {
    return this.currentColor(this.index(position))
  }

  paint(position: CellPosition, color: CellIndex): Move {
    if (!Number.isInteger(color) || color < 0 || color >= this.colors.length) {
      throw new RangeError(
        `Color index ${color} is outside the ${this.colors.length} colors of this puzzle.`,
      )
    }
    const index = this.index(position)
    const previousColor = this.currentColor(index)
    this.cells[index] = color
    return {
      action: 'PAINT',
      color,
      squares: [{ i: position.i, j: position.j, previousColor }],
    }
  }

  mark(position: CellPosition): Move {
    return this.markMove('MARK', position, true)
  }

  unmark(position: CellPosition): Move {
    return this.markMove('UNMARK', position, false)
  }

  toState(): PuzzleState {
    return {
      cells: Array.from(this.cells, (cell) => toCellIndex(cell, this.colors.length)),
      marks: Array.from(this.marks, (marked) => marked === 1),
      width: this.width,
      height: this.height,
      // The model owns no history in Phase 1: the standalone `History`
      // (Task 1.6) is composed by the facade in Phase 3.
      historyLength: 0,
    }
  }

  loadState(state: PuzzleState): void {
    if (state.width !== this.width || state.height !== this.height) {
      throw new RangeError(
        `Cannot load a ${state.width}x${state.height} state into a ${this.width}x${this.height} model.`,
      )
    }
    const cellCount = this.width * this.height
    if (state.cells.length !== cellCount || state.marks.length !== cellCount) {
      throw new RangeError(
        `State must have exactly ${cellCount} cells and ${cellCount} marks, got ${state.cells.length} cells and ${state.marks.length} marks.`,
      )
    }
    for (let k = 0; k < cellCount; k++) {
      const cell = state.cells[k]
      assertDefined(cell, `state.cells[${k}]`)
      if (cell < 0 || cell >= this.colors.length) {
        throw new RangeError(
          `State cell ${k} has color index ${cell}, outside the ${this.colors.length} colors of this puzzle.`,
        )
      }
      this.cells[k] = cell
      const marked = state.marks[k]
      assertDefined(marked, `state.marks[${k}]`)
      this.marks[k] = marked ? 1 : 0
    }
    // `state.historyLength` is intentionally ignored: the model owns no
    // history in Phase 1 (see `toState`).
  }

  /** Flat index of a cell, `j * width + i`. Throws on out-of-grid positions. */
  private index(position: CellPosition): number {
    const { i, j } = position
    if (
      !Number.isInteger(i) ||
      !Number.isInteger(j) ||
      i < 0 ||
      i >= this.width ||
      j < 0 ||
      j >= this.height
    ) {
      throw new RangeError(
        `Cell position (${i}, ${j}) is outside the ${this.width}x${this.height} grid.`,
      )
    }
    return j * this.width + i
  }

  /** The current color of a cell, converted at the model boundary. */
  private currentColor(index: number): CellIndex {
    const cell = this.cells[index]
    assertDefined(cell, `cell at index ${index}`)
    return toCellIndex(cell, this.colors.length)
  }

  /**
   * Records a mark-layer change. Marking never changes the cell color,
   * so the move reports the color that stays in the cell (see the file
   * header for why `color` is not the selected color here).
   */
  private markMove(action: 'MARK' | 'UNMARK', position: CellPosition, marked: boolean): Move {
    const index = this.index(position)
    const previousColor = this.currentColor(index)
    this.marks[index] = marked ? 1 : 0
    return {
      action,
      color: previousColor,
      squares: [{ i: position.i, j: position.j, previousColor }],
    }
  }
}

/**
 * Creates an empty model for a puzzle: all cells 0 (empty), no marks.
 * `puzzle.points` is the solution the player paints toward, not the
 * starting grid.
 */
export function createModel(puzzle: PuzzleJson): PuzzleModel {
  return new PuzzleModelImpl(puzzle)
}
