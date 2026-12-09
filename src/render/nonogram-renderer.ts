// src/render/nonogram-renderer.ts — Canvas nonogram renderer (Task 4.2).
//
// Draws the game board on the shared CanvasRenderer base (Task 4.1):
// clue numbers on colored squares, grid lines (thicker every
// grid-step cells, `settings.gridLength`), painted cells, marks,
// immediate error marks and the row/column highlight under the
// pointer. The visual
// language reproduces v1 (`src/legacy/nonogram.js`): clue index 0 is
// the run nearest the grid (the reverse clue order from Task 1.3 is
// load-bearing), a validated line fades its clue squares and bolds
// the numbers in the run color, marks are a gray bullet and errors
// an inverted-color cross. This class reads the model; it never
// changes domain state. Pointer input (including the hover that
// moves the highlight) belongs to `src/input/pointer-handler.ts`
// (Task 4.3); the facade forwards hover cells to `setHighlight`.

import type { CalculatedValues } from '../core/calculated.js'
import type { PuzzleModel } from '../core/model.js'
import type { CellPosition, Clue, PuzzleJson } from '../core/types.js'
import { CanvasRenderer } from './canvas-renderer.js'
import type { ContainerSize } from './canvas-renderer.js'
import type { PreviewSquare } from './canvas-renderer.js'
import type { DirtyRegion } from './renderer.js'

// v1 palette constant (src/legacy/nonogram.js).
const NUMBER_DEFAULT_COLOR = '#ffffff'

/** One transient drag-preview cell drawn over the model (Task 4.5). */
export type NonogramPreviewSquare = PreviewSquare

/** Options accepted by {@link NonogramRenderer}. */
export interface NonogramRendererOptions {
  /** Element that will own the canvas (created and appended here). */
  readonly container?: HTMLElement
  /** Facade sizing callback, forwarded to the base class (Task 4.4). */
  readonly onContainerResize?: (size: ContainerSize) => void
  /** Existing canvas to draw on, instead of creating one (test seam). */
  readonly canvas?: HTMLCanvasElement
  /** The composed core model; the renderer only reads it. */
  readonly model: PuzzleModel
  /** Puzzle data: clue lists and settings (offsets, gridLength). */
  readonly puzzle: PuzzleJson
  /** v1 `showErrorsImmediately`: cross wrongly painted cells at once. */
  readonly showErrorsImmediately?: boolean
  /** Development coordinate overlay, forwarded to the base class. */
  readonly debug?: boolean
}

/**
 * Inverts a `#rgb`/`#rrggbb` color, as v1 did for the error cross so
 * it stays visible on any painted color. Non-hex colors fall back to
 * black instead of producing garbage.
 */
export function invertColor(color: string): string {
  const hex = color.startsWith('#') ? color.slice(1) : color
  const expanded =
    hex.length === 3
      ? hex
          .split('')
          .map((digit) => digit + digit)
          .join('')
      : hex
  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) {
    return '#000000'
  }
  const channel = (offset: number): string =>
    (255 - parseInt(expanded.slice(offset, offset + 2), 16)).toString(16).padStart(2, '0')
  return `#${channel(0)}${channel(2)}${channel(4)}`
}

/** Canvas renderer for the playable nonogram (spec section 2.5). */
export class NonogramRenderer extends CanvasRenderer {
  private readonly model: PuzzleModel
  private readonly puzzle: PuzzleJson
  private readonly showErrorsImmediately: boolean
  private highlight: CellPosition | null = null
  private readonly preview = new Map<string, NonogramPreviewSquare>()
  private readonly validRows: boolean[]
  private readonly validColumns: boolean[]
  // Font measured once per cell size, never per cell per frame.
  private fontCellSize = 0
  private clueFont = ''

  constructor(options: NonogramRendererOptions) {
    const canvas = options.canvas ?? document.createElement('canvas')
    if (options.container !== undefined && canvas.parentElement !== options.container) {
      options.container.appendChild(canvas)
    }
    super({
      canvas,
      ...(options.container !== undefined ? { container: options.container } : {}),
      ...(options.onContainerResize !== undefined
        ? { onContainerResize: options.onContainerResize }
        : {}),
      columns: options.puzzle.settings.width,
      rows: options.puzzle.settings.height,
      offsetColumns: options.puzzle.settings.horizontalNumbersLength,
      offsetRows: options.puzzle.settings.verticalNumbersLength,
      // One trailing cell each way for the calculated values.
      trailingColumns: 1,
      trailingRows: 1,
      ...(options.debug !== undefined ? { debug: options.debug } : {}),
    })
    this.model = options.model
    this.puzzle = options.puzzle
    this.showErrorsImmediately = options.showErrorsImmediately ?? false
    this.validRows = new Array<boolean>(this.rows).fill(false)
    this.validColumns = new Array<boolean>(this.columns).fill(false)
    this.refreshValidation(null)
  }

  /** The cell under the pointer, or null. Exposed for tests/debug. */
  getHighlight(): CellPosition | null {
    return this.highlight
  }

  /**
   * The calculated values currently drawn under the pointer, or
   * null when the pointer is off the board. Exposed for
   * tests/debug; the counting lives in the shared core.
   */
  getCalculatedValues(): CalculatedValues | null {
    return this.currentCalculatedValues(this.model, this.highlight, this.preview)
  }

  /**
   * Moves the row/column highlight, repainting only the bands the
   * old and new highlights touch (clue area included).
   */
  setHighlight(cell: CellPosition | null): void {
    const previous = this.highlight
    if (previous?.i === cell?.i && previous?.j === cell?.j) {
      return
    }
    this.highlight = cell
    if (previous !== null) {
      this.drawBands(previous)
    }
    if (cell !== null) {
      this.drawBands(cell)
    }
  }

  /**
   * Replaces the transient drag preview drawn over the model. The
   * facade redraws the affected bands; an empty array clears it.
   * Preview cells never change validation or error crosses, which
   * only move when the gesture commits (Task 4.5).
   */
  setPreview(squares: readonly NonogramPreviewSquare[]): void {
    this.preview.clear()
    for (const square of squares) {
      this.preview.set(`${square.i},${square.j}`, square)
    }
  }

  override draw(dirty: DirtyRegion | null): void {
    this.refreshValidation(dirty)
    super.draw(dirty)
  }

  protected paintBackdrop(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void {
    const background = this.model.colors[0] ?? '#ffffff'
    ctx.fillStyle = background
    ctx.fillRect(x, y, width, height)
    this.paintClues(ctx, x, y, width, height)
    this.paintGridLines(ctx, x, y, width, height, this.puzzle.settings.gridLength)
    this.paintHighlight(ctx, this.highlight)
    this.paintCalculatedValues(ctx, this.model, this.highlight, this.preview)
  }

  protected paintCell(
    ctx: CanvasRenderingContext2D,
    i: number,
    j: number,
    x: number,
    y: number,
    size: number,
  ): void {
    const position: CellPosition = { i, j }
    const preview = this.preview.get(`${i},${j}`)
    const colorIndex = preview?.color ?? this.model.getCell(position)
    this.paintBoardCell(
      ctx,
      x,
      y,
      size,
      this.model.colors,
      colorIndex,
      preview?.marked ?? this.model.isMarked(position),
    )
    if (
      preview === undefined &&
      this.showErrorsImmediately &&
      colorIndex !== 0 &&
      colorIndex !== this.model.getSolutionCell(position)
    ) {
      ctx.fillStyle = invertColor(this.model.colors[colorIndex] ?? '#000000')
      ctx.font = `${size}px serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('✕', x + size / 2, y + size / 2)
    }
  }

  /** Repaints the full row and column bands through a cell. */
  private drawBands(cell: CellPosition): void {
    this.draw({
      x: -this.offsetColumns,
      y: cell.j,
      width: this.offsetColumns + this.columns + this.trailingColumns,
      height: 1,
    })
    this.draw({
      x: cell.i,
      y: -this.offsetRows,
      width: 1,
      height: this.offsetRows + this.rows + this.trailingRows,
    })
  }

  /**
   * Recomputes validated lines: all of them on a full redraw, only
   * the touched rows/columns on a dirty one. A line is validated
   * when every cell matches the solution (v1 `#validate`).
   */
  private refreshValidation(dirty: DirtyRegion | null): void {
    const rowStart = dirty === null ? 0 : Math.max(0, dirty.y)
    const rowEnd = dirty === null ? this.rows : Math.min(this.rows, dirty.y + dirty.height)
    for (let j = rowStart; j < rowEnd; j++) {
      this.validRows[j] = this.lineMatchesSolution('row', j)
    }
    const colStart = dirty === null ? 0 : Math.max(0, dirty.x)
    const colEnd = dirty === null ? this.columns : Math.min(this.columns, dirty.x + dirty.width)
    for (let i = colStart; i < colEnd; i++) {
      this.validColumns[i] = this.lineMatchesSolution('column', i)
    }
  }

  private lineMatchesSolution(kind: 'row' | 'column', index: number): boolean {
    const length = kind === 'row' ? this.columns : this.rows
    for (let k = 0; k < length; k++) {
      const position: CellPosition = kind === 'row' ? { i: k, j: index } : { i: index, j: k }
      if (this.model.getCell(position) !== this.model.getSolutionCell(position)) {
        return false
      }
    }
    return true
  }

  private paintClues(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void {
    const size = this.cellSize
    this.ensureClueFont(ctx)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    // Horizontal clues: index 0 nearest the grid, extending left.
    for (let j = 0; j < this.rows; j++) {
      const clues = this.puzzle.horizontalNumbers[j] ?? []
      for (let k = 0; k < clues.length; k++) {
        const clue = clues[k]
        if (clue !== undefined) {
          this.paintClue(
            ctx,
            clue,
            (this.offsetColumns - 1 - k) * size,
            (this.offsetRows + j) * size,
            this.validRows[j] ?? false,
            x,
            y,
            width,
            height,
          )
        }
      }
    }
    // Vertical clues: index 0 nearest the grid, extending up.
    for (let i = 0; i < this.columns; i++) {
      const clues = this.puzzle.verticalNumbers[i] ?? []
      for (let k = 0; k < clues.length; k++) {
        const clue = clues[k]
        if (clue !== undefined) {
          this.paintClue(
            ctx,
            clue,
            (this.offsetColumns + i) * size,
            (this.offsetRows - 1 - k) * size,
            this.validColumns[i] ?? false,
            x,
            y,
            width,
            height,
          )
        }
      }
    }
  }

  private paintClue(
    ctx: CanvasRenderingContext2D,
    clue: Clue,
    cellX: number,
    cellY: number,
    lineValid: boolean,
    clipX: number,
    clipY: number,
    clipWidth: number,
    clipHeight: number,
  ): void {
    const size = this.cellSize
    if (
      cellX + size <= clipX ||
      cellY + size <= clipY ||
      cellX >= clipX + clipWidth ||
      cellY >= clipY + clipHeight
    ) {
      return
    }
    const runColor = this.model.colors[clue.color] ?? '#000000'
    // Validated line: the clue square fades to the background and
    // the number turns bold in the run color (v1 #validate).
    ctx.fillStyle = lineValid ? (this.model.colors[0] ?? '#ffffff') : runColor
    ctx.fillRect(cellX, cellY, size, size)
    ctx.font = lineValid ? `bold ${this.clueFont}` : this.clueFont
    ctx.fillStyle = lineValid ? runColor : NUMBER_DEFAULT_COLOR
    ctx.fillText(String(clue.number), cellX + size / 2, cellY + size / 2)
  }

  /** Measures the clue font once per cell size, shrinking to fit. */
  private ensureClueFont(ctx: CanvasRenderingContext2D): void {
    const size = this.cellSize
    if (size === this.fontCellSize && this.clueFont !== '') {
      return
    }
    this.fontCellSize = size
    let fontSize = size * 0.9
    ctx.font = `${fontSize}px serif`
    const twoDigits = ctx.measureText('00').width
    if (twoDigits > size * 0.95 && twoDigits > 0) {
      fontSize = fontSize * ((size * 0.95) / twoDigits)
    }
    this.clueFont = `${fontSize}px serif`
  }
}
