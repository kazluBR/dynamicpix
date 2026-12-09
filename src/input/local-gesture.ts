// src/input/local-gesture.ts — one local drag as a transaction
// (Task 4.3).
//
// Pointer commands arrive batched per animation frame while the
// player drags. This class applies them to the model immediately
// (so the next frame draws the new board) while remembering every
// changed cell's pre-gesture state, then produces the move(s) to
// emit when the gesture ends. History, emission and the finish
// check stay with the facade, exactly where v1 did them
// (`#endColorsChange`): once per drag, never per cell.
//
// Toggle semantics reproduce v1: the first cell fixes the operation
// for the whole drag — painting a cell that already has the
// selected color erases, marking a marked cell unmarks, marking a
// painted cell clears the paint, and painting a marked cell removes
// the mark. Dragging therefore never flips a cell back and forth,
// and revisiting a cell inside one drag changes nothing.

import type { PuzzleModel } from '../core/model.js'
import { toCellIndex } from '../core/parse.js'
import type { CellIndex, Move, MoveSquare } from '../core/types.js'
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

/** Accumulates one drag's changes and builds its move(s) at the end. */
export class LocalGesture {
  private operation: LocalOperation | null = null
  private targetColor: CellIndex | null = null
  private readonly squares = new Map<string, LocalSquare>()
  /** Rows changed since the last `consumeDirty` (redraw bands). */
  private readonly dirtyRows = new Set<number>()
  private readonly dirtyColumns = new Set<number>()

  /**
   * Applies one translated command. A `drag` command with no
   * preceding down command is ignored, as is revisiting a cell.
   */
  apply(command: InputCommand, model: PuzzleModel): void {
    if (this.operation === null) {
      if (command.kind === 'drag') {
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
    }
    const targetColor = this.targetColor
    if (targetColor === null) {
      return
    }
    const key = `${command.cell.i},${command.cell.j}`
    if (this.squares.has(key)) {
      return
    }
    const previousColor = model.getCell(command.cell)
    const previousMarked = model.isMarked(command.cell)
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
      return
    }
    this.squares.set(key, {
      i: command.cell.i,
      j: command.cell.j,
      previousColor,
      previousMarked,
      finalColor,
      finalMarked,
    })
    if (finalColor !== previousColor) {
      model.paint(command.cell, finalColor)
    }
    if (finalMarked !== previousMarked) {
      if (finalMarked) {
        model.mark(command.cell)
      } else {
        model.unmark(command.cell)
      }
    }
    this.dirtyRows.add(command.cell.j)
    this.dirtyColumns.add(command.cell.i)
  }

  /** Rows/columns changed since the last call; clears the record. */
  consumeDirty(): { rows: number[]; columns: number[] } {
    const dirty = { rows: [...this.dirtyRows], columns: [...this.dirtyColumns] }
    this.dirtyRows.clear()
    this.dirtyColumns.clear()
    return dirty
  }

  /**
   * The move(s) representing the whole drag, or an empty array when
   * nothing changed. A gesture that changed both layers (painting
   * over marks, marking over paint) yields one move per layer —
   * `PAINT` plus `MARK`/`UNMARK`, same preserved payload shape — so
   * a host relaying every move to a second instance reproduces the
   * exact board, which v1's single combined move could not
   * represent. `selectedColor` fills the `color` field of an
   * `UNMARK` move, mirroring how v1 carried the selected color.
   */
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
}
