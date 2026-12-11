// src/core/model.ts — in-memory puzzle model (Task 1.4, consolidated
// in Task 3.1).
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
// is not copied into the cells. It is stored separately as a flat
// `Uint8Array` (`solution`), so validation (Task 1.5) can compare the
// current grid against it cell by cell without keeping a second copy
// of the whole `PuzzleJson`. The solution is exposed only through
// `getSolutionCell`, one cell at a time — never as a mutable grid.
// `createModel` trusts its input to be a well-formed `PuzzleJson` (as
// produced by `parsePuzzle`, Task 1.2); only the structural minimum
// (positive integer dimensions, and solution colors in range via
// `toCellIndex`) is re-checked here, so a programming error fails
// loudly instead of building a broken grid.
//
// A `Move` records one operation for undo and for the preserved
// `receiveMove` contract. For `MARK` / `UNMARK` the move's `color` is
// the color that stays in the cell: marking never changes the cell
// color, and v1's `move.color` for a mark is just the color selected
// at drag time, which carries no meaning for the mark itself.

import { assertDefined } from './assert.js'
import { computeClues } from './clues.js'
import { toCellIndex } from './parse.js'
import { createPuzzleState } from './state.js'
import type { CellIndex, CellPosition, Move, PuzzleJson, PuzzleState } from './types.js'

export interface PuzzleModel {
  readonly width: number
  readonly height: number
  readonly colors: readonly string[]
  getCell(position: CellPosition): CellIndex
  /**
   * The solution color of a cell (from `puzzle.points`).
   *
   * Minimal extension added in Task 1.5: `validateCell` needs the
   * solution to compare against, and the minimal interface from
   * Task 1.4 did not expose it. One accessor, mirroring `getCell`,
   * keeps the solution encapsulated (flat `Uint8Array` inside the
   * implementation) instead of exposing the whole solution grid.
   */
  getSolutionCell(position: CellPosition): CellIndex
  /**
   * Whether a cell carries a mark (the "this cell is empty" overlay).
   *
   * Minimal extension added in Task 4.2: the nonogram renderer needs
   * to draw the mark layer, and the minimal interface did not expose
   * it. One accessor, mirroring `getCell`, keeps the marks grid
   * encapsulated instead of exposing the whole `Uint8Array`.
   */
  isMarked(position: CellPosition): boolean
  paint(position: CellPosition, color: CellIndex): Move
  mark(position: CellPosition): Move
  unmark(position: CellPosition): Move
  toState(): PuzzleState
  loadState(state: PuzzleState): void
  /**
   * Whether interaction is frozen. Freeze is an input gate, exactly
   * as in v1 (`src/legacy/nonogram.js` `#freeze`, checked only in the
   * mouse handlers): it never blocks `paint` / `mark` / `unmark`
   * themselves, so programmatic moves, `solve` and `loadState` keep
   * working while frozen. The facade/input layer reads this flag and
   * ignores pointer input while it is set.
   */
  readonly isFrozen: boolean
  /** Freezes interaction (see `isFrozen`). Extracted from src/legacy/nonogram.js freeze. */
  freeze(): void
  /** Unfreezes interaction (see `isFrozen`). Extracted from src/legacy/nonogram.js unfreeze. */
  unfreeze(): void
  /**
   * Replaces the palette. Cells and solution keep their color
   * indices, so replacing the palette recolors the board by index —
   * a deliberate semantic difference from the v1 editor, where
   * squares held fill strings and `setPalette` left existing fills
   * untouched (`src/legacy/editor.js` `setPalette`). Throws
   * `RangeError` on an empty/non-string palette or when a cell or
   * solution index would fall outside the new palette.
   */
  setColors(colors: readonly string[]): void
  /**
   * Paints every cell with its solution color. Marks are left
   * untouched, as in v1. Extracted from src/legacy/nonogram.js solve.
   */
  solve(): void
}

class PuzzleModelImpl implements PuzzleModel {
  readonly width: number
  readonly height: number
  colors: readonly string[]
  private readonly cells: Uint8Array
  private readonly marks: Uint8Array
  private readonly solution: Uint8Array
  private frozen = false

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
    // The solution is stored flat, in the same layout as the cells,
    // so validation reads it with the same index math. Each point is
    // converted at this boundary via `toCellIndex`, which rejects an
    // out-of-range color instead of silently storing a broken solution.
    this.solution = new Uint8Array(width * height)
    for (let j = 0; j < height; j++) {
      // Explicit annotations: without them, `tsc` reports TS7022
      // (`point` implicitly `any`) — the narrowed type of `row`
      // (via `assertDefined`) feeding the inference of `point`.
      const row: number[] | undefined = puzzle.points[j]
      assertDefined(row, `puzzle.points[${j}]`)
      for (let i = 0; i < width; i++) {
        const point: number | undefined = row[i]
        assertDefined(point, `puzzle.points[${j}][${i}]`)
        this.solution[j * width + i] = toCellIndex(point, this.colors.length)
      }
    }
  }

  getCell(position: CellPosition): CellIndex {
    return this.colorAt(this.cells, this.index(position))
  }

  getSolutionCell(position: CellPosition): CellIndex {
    return this.colorAt(this.solution, this.index(position))
  }

  isMarked(position: CellPosition): boolean {
    return this.marks[this.index(position)] === 1
  }

  // Extracted from src/legacy/nonogram.js mouse painting
  // (#endColorsChange) and src/legacy/editor.js painting: one cell
  // painted with the selected color, recorded as a PAINT move.
  paint(position: CellPosition, color: CellIndex): Move {
    if (!Number.isInteger(color) || color < 0 || color >= this.colors.length) {
      throw new RangeError(
        `Color index ${color} is outside the ${this.colors.length} colors of this puzzle.`,
      )
    }
    const index = this.index(position)
    const previousColor = this.colorAt(this.cells, index)
    this.cells[index] = color
    return {
      action: 'PAINT',
      color,
      squares: [{ i: position.i, j: position.j, previousColor }],
    }
  }

  // Extracted from src/legacy/nonogram.js mark overlay (#endColorsChange
  // mark branch): the mark layer flips, the cell color never changes.
  mark(position: CellPosition): Move {
    return this.markMove('MARK', position, true)
  }

  // Extracted from src/legacy/nonogram.js mark overlay (UNMARK branch
  // of #endColorsChange).
  unmark(position: CellPosition): Move {
    return this.markMove('UNMARK', position, false)
  }

  // Extracted from src/legacy/nonogram.js getState, as the object form:
  // the v1 string form lives in parse.ts (serializeState/parseState).
  toState(): PuzzleState {
    // The model owns no history: the standalone `History` (Task 1.6)
    // is composed by the facade, so `historyLength` stays 0 here.
    return createPuzzleState(
      Array.from(this.cells, (cell) => toCellIndex(cell, this.colors.length)),
      this.width,
      this.height,
      Array.from(this.marks, (marked) => marked === 1),
    )
  }

  // Extracted from src/legacy/nonogram.js loadState, as the object
  // form (see toState above).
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

  get isFrozen(): boolean {
    return this.frozen
  }

  freeze(): void {
    this.frozen = true
  }

  unfreeze(): void {
    this.frozen = false
  }

  setColors(colors: readonly string[]): void {
    if (colors.length === 0 || colors.some((color) => typeof color !== 'string')) {
      throw new RangeError('Palette must be a non-empty array of color strings.')
    }
    // Cells and solution store indices into the palette: shrinking it
    // below an index in use would leave the board pointing at colors
    // that no longer exist, so reject instead of corrupting silently.
    for (let k = 0; k < this.cells.length; k++) {
      const cell = this.cells[k]
      assertDefined(cell, `cell at index ${k}`)
      const solutionCell = this.solution[k]
      assertDefined(solutionCell, `solution cell at index ${k}`)
      if (cell >= colors.length || solutionCell >= colors.length) {
        throw new RangeError(
          `Palette of ${colors.length} colors is too small: the board uses color index ${Math.max(cell, solutionCell)}.`,
        )
      }
    }
    // Defensive copy, as in the constructor.
    this.colors = [...colors]
  }

  solve(): void {
    this.cells.set(this.solution)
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

  /** A color stored in a flat grid (`cells` or `solution`), converted at the model boundary. */
  private colorAt(grid: Uint8Array, index: number): CellIndex {
    const cell = grid[index]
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
    const previousColor = this.colorAt(this.cells, index)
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

// Extracted from src/legacy/editor.js generateJson, with
// #getHorizontalNumbers / #getVerticalNumbers via computeClues
// (src/core/clues.ts) and #getMaxNumbers for the settings lengths.
/**
 * Serializes the model's current grid as a puzzle JSON — the editor's
 * "generate JSON" operation. The color list is rebuilt from the cells
 * in row-major scan order, starting with the background color
 * (`colors[0]`): palette colors no cell uses are dropped and point
 * indices are remapped to the rebuilt list, exactly as v1. Clues are
 * recomputed from the points. `gridStep` is the editor's grid
 * step, carried into `settings.gridLength` unchanged (the v1
 * field name, kept for format compatibility).
 *
 * Divergence from v1 (recorded): the clue lengths are clamped to at
 * least 1. v1 `#getMaxNumbers` returns 0 for a blank puzzle, but
 * `parsePuzzle` requires positive settings, so a v1 blank-puzzle JSON
 * could never be loaded back in v2; clamping keeps the generated
 * JSON round-trippable and the layout meaning (clue slots to draw)
 * unchanged.
 */
export function toPuzzleJson(model: PuzzleModel, gridStep: number): PuzzleJson {
  if (!Number.isInteger(gridStep) || gridStep <= 0) {
    throw new RangeError(`grid step must be a positive integer, got ${gridStep}.`)
  }
  const background = model.colors[0]
  assertDefined(background, 'model.colors[0]')
  const colors: string[] = [background]
  const points: number[][] = []
  const pointsAsIndex: CellIndex[][] = []
  for (let j = 0; j < model.height; j++) {
    const row: number[] = []
    const rowAsIndex: CellIndex[] = []
    for (let i = 0; i < model.width; i++) {
      const color = model.colors[model.getCell({ i, j })]
      assertDefined(color, `model color at (${i}, ${j})`)
      let index = colors.indexOf(color)
      if (index === -1) {
        colors.push(color)
        index = colors.length - 1
      }
      row.push(index)
      rowAsIndex.push(toCellIndex(index, colors.length))
    }
    points.push(row)
    pointsAsIndex.push(rowAsIndex)
  }
  const clues = computeClues(pointsAsIndex)
  const maxClues = (rows: readonly (readonly unknown[])[]): number =>
    Math.max(1, ...rows.map((row) => row.length))
  return {
    colors,
    settings: {
      width: model.width,
      height: model.height,
      gridLength: gridStep,
      horizontalNumbersLength: maxClues(clues.horizontal),
      verticalNumbersLength: maxClues(clues.vertical),
    },
    points,
    horizontalNumbers: clues.horizontal.map((row) => [...row]),
    verticalNumbers: clues.vertical.map((row) => [...row]),
  }
}
