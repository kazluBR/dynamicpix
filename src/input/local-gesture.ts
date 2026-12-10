// src/input/local-gesture.ts — one local drag as a preview
// transaction (Tasks 4.3 and 4.5).
//
// Pointer commands arrive batched per animation frame while the
// player drags. This class computes the transient preview for the
// current drag endpoint without changing the model, so `getState()`
// stays at its pre-gesture value and backtracking shrinks the
// preview exactly as v1's auxiliary layer did
// (`#cleanAllSquaresAndMarksAux`). The preview is the straight
// horizontal or vertical segment from the gesture origin to the
// current endpoint; a diagonal endpoint previews only the origin,
// matching v1's `#changeColorSquares`. `commit()` applies the final
// preview once, at release, and produces the move(s) to emit.
// History, emission and the finish check stay with the facade,
// exactly where v1 did them (`#endColorsChange`): once per drag,
// never per cell. Canceling simply discards the preview.
//
// Toggle semantics reproduce v1: the first cell fixes the operation
// for the whole drag — painting a cell that already has the
// selected color erases, marking a marked cell unmarks, marking a
// painted cell clears the paint, and painting a marked cell removes
// the mark.
//
// Locked cells (`lockCorrectCells`, restored in Task 7.2) are a
// local-interaction rule, exactly as v1's
// `keepCorrectPaintedSquares`: a gesture starting on a locked cell
// is inert, and a drag segment crossing one skips it — the rest of
// the segment still previews and commits. The lock is judged on the
// pre-gesture model, so a cell painted correctly by this very
// gesture only locks from the next one. Undo/redo, `solve`,
// `loadState` and remote `makeMove` never pass through here and are
// unaffected.

import type { PuzzleModel } from '../core/model.js'
import { toCellIndex } from '../core/parse.js'
import type { CellIndex, CellPosition, Move, MoveSquare } from '../core/types.js'
import type { InputCommand } from './pointer.js'

type LocalOperation = 'paint' | 'mark' | 'unmark'

interface LocalSquare {
  readonly i: number
  readonly j: number
  readonly previousColor: CellIndex
  readonly previousMarked: boolean
  readonly finalColor: CellIndex
  readonly finalMarked: boolean
}

/** One transient cell appearance shown while a drag is previewed. */
export interface LocalPreviewSquare {
  readonly i: number
  readonly j: number
  readonly color: CellIndex
  readonly marked: boolean
}

/** Options for one local gesture. */
export interface LocalGestureOptions {
  /**
   * Cells local input must not change (the nonogram's
   * `lockCorrectCells`). Judged on the pre-gesture model.
   */
  readonly isLockedCell?: (cell: CellPosition, model: PuzzleModel) => boolean
}

/** Accumulates one drag preview and commits it at the end. */
export class LocalGesture {
  private readonly isLockedCell: ((cell: CellPosition, model: PuzzleModel) => boolean) | undefined
  private operation: LocalOperation | null = null
  private targetColor: CellIndex | null = null
  private origin: CellPosition | null = null
  private endpoint: CellPosition | null = null
  private squares = new Map<string, LocalSquare>()
  /** Rows changed since the last `consumeDirty` (redraw bands). */
  private readonly dirtyRows = new Set<number>()
  private readonly dirtyColumns = new Set<number>()

  constructor(options: LocalGestureOptions = {}) {
    this.isLockedCell = options.isLockedCell
  }

  /**
   * Updates the preview from one translated command. The first
   * non-drag command fixes the operation and origin; later drag
   * commands move the endpoint. The model is only read.
   */
  apply(command: InputCommand, model: PuzzleModel): void {
    if (this.operation === null) {
      if (command.kind === 'drag') {
        return
      }
      if (this.isLockedCell?.(command.cell, model) === true) {
        // Pressing a locked cell starts no gesture at all: the
        // operation stays unset, so later drag commands are
        // ignored too, as in v1.
        return
      }
      const current = model.getCell(command.cell)
      const marked = model.isMarked(command.cell)
      if (command.kind === 'paint') {
        this.operation = 'paint'
        this.targetColor =
          current === command.color ? toCellIndex(0, model.colors.length) : command.color
      } else if (command.kind === 'mark') {
        this.operation = marked ? 'unmark' : 'mark'
        this.targetColor = toCellIndex(0, model.colors.length)
      } else {
        this.operation = 'unmark'
        this.targetColor = toCellIndex(0, model.colors.length)
      }
      this.origin = command.cell
    }
    this.endpoint = command.cell
    this.refreshPreview(model)
  }

  /** The changed cells in the current preview, in segment order. */
  previewSquares(): LocalPreviewSquare[] {
    return [...this.squares.values()].map((square) => ({
      i: square.i,
      j: square.j,
      color: square.finalColor,
      marked: square.finalMarked,
    }))
  }

  /** Rows/columns touched by the current preview. */
  previewBands(): { rows: number[]; columns: number[] } {
    const rows = new Set<number>()
    const columns = new Set<number>()
    for (const square of this.squares.values()) {
      rows.add(square.j)
      columns.add(square.i)
    }
    return { rows: [...rows], columns: [...columns] }
  }

  /** Rows/columns whose preview changed since the last call. */
  consumeDirty(): { rows: number[]; columns: number[] } {
    const dirty = { rows: [...this.dirtyRows], columns: [...this.dirtyColumns] }
    this.dirtyRows.clear()
    this.dirtyColumns.clear()
    return dirty
  }

  /**
   * Applies the final preview to the model and returns its move(s).
   * A gesture that changed both layers (painting over marks,
   * marking over paint) yields one move per layer — `PAINT` plus
   * `MARK`/`UNMARK`, same preserved payload shape — so a host
   * relaying every move to a second instance reproduces the exact
   * board, which v1's single combined move could not represent.
   * `selectedColor` fills the `color` field of an `UNMARK` move,
   * mirroring how v1 carried the selected color.
   */
  commit(model: PuzzleModel, selectedColor: CellIndex): Move[] {
    const moves = this.moves(selectedColor)
    for (const square of this.squares.values()) {
      const cell = { i: square.i, j: square.j }
      if (square.finalColor !== square.previousColor) {
        model.paint(cell, square.finalColor)
      }
      if (square.finalMarked !== square.previousMarked) {
        if (square.finalMarked) {
          model.mark(cell)
        } else {
          model.unmark(cell)
        }
      }
    }
    return moves
  }

  /** The move(s) the current preview would emit if committed now. */
  moves(selectedColor: CellIndex): Move[] {
    if (this.operation === null || this.targetColor === null || this.squares.size === 0) {
      return []
    }
    const squares = [...this.squares.values()]
    const moves: Move[] = []
    const paintSquares: MoveSquare[] = squares
      .filter((square) => square.previousColor !== square.finalColor)
      .map((square) => ({ i: square.i, j: square.j, previousColor: square.previousColor }))
    if (paintSquares.length > 0) {
      moves.push({ action: 'PAINT', color: this.targetColor, squares: paintSquares })
    }
    const markSquares: MoveSquare[] = squares
      .filter((square) => square.previousMarked !== square.finalMarked)
      .map((square) => ({ i: square.i, j: square.j, previousColor: square.previousColor }))
    if (markSquares.length > 0) {
      const marking = this.operation === 'mark'
      moves.push({
        action: marking ? 'MARK' : 'UNMARK',
        color: marking ? this.targetColor : selectedColor,
        squares: markSquares,
      })
    }
    return moves
  }

  /**
   * Recomputes the preview segment from the unchanged model and
   * records the union of the old and new bands as dirty, so cells
   * the preview shrinks away from are repainted from the model.
   */
  private refreshPreview(model: PuzzleModel): void {
    const origin = this.origin
    const endpoint = this.endpoint
    const targetColor = this.targetColor
    if (origin === null || endpoint === null || targetColor === null || this.operation === null) {
      return
    }
    for (const square of this.squares.values()) {
      this.dirtyRows.add(square.j)
      this.dirtyColumns.add(square.i)
    }
    const next = new Map<string, LocalSquare>()
    for (const cell of this.previewCells(origin, endpoint)) {
      this.dirtyRows.add(cell.j)
      this.dirtyColumns.add(cell.i)
      if (this.isLockedCell?.(cell, model) === true) {
        // The segment skips locked cells and continues past them.
        continue
      }
      const previousColor = model.getCell(cell)
      const previousMarked = model.isMarked(cell)
      let finalColor = previousColor
      let finalMarked = previousMarked
      if (this.operation === 'paint') {
        finalColor = targetColor
        if (finalColor !== 0) {
          finalMarked = false
        }
      } else if (this.operation === 'mark') {
        finalColor = toCellIndex(0, model.colors.length)
        finalMarked = true
      } else {
        finalMarked = false
      }
      if (finalColor === previousColor && finalMarked === previousMarked) {
        continue
      }
      next.set(`${cell.i},${cell.j}`, {
        i: cell.i,
        j: cell.j,
        previousColor,
        previousMarked,
        finalColor,
        finalMarked,
      })
    }
    this.squares = next
  }

  /**
   * Cells in the v1 preview segment: the straight horizontal or
   * vertical line from origin to endpoint. A diagonal endpoint
   * previews only the origin until the pointer returns to the
   * origin row or column.
   */
  private previewCells(origin: CellPosition, endpoint: CellPosition): CellPosition[] {
    if (endpoint.j === origin.j) {
      const step = endpoint.i >= origin.i ? 1 : -1
      const cells: CellPosition[] = []
      for (let i = origin.i; ; i += step) {
        cells.push({ i, j: origin.j })
        if (i === endpoint.i) {
          return cells
        }
      }
    }
    if (endpoint.i === origin.i) {
      const step = endpoint.j >= origin.j ? 1 : -1
      const cells: CellPosition[] = []
      for (let j = origin.j; ; j += step) {
        cells.push({ i: origin.i, j })
        if (j === endpoint.j) {
          return cells
        }
      }
    }
    return [origin]
  }
}
