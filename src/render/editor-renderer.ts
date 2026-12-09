// src/render/editor-renderer.ts — Canvas editor renderer (Task 5.1).
//
// Draws the puzzle editor on the shared CanvasRenderer base
// (Task 4.1): only the current grid, at its current size — the v1
// editor pre-allocated a fixed 125x50 SVG grid (12,500 squares plus
// auxiliaries) and toggled visibility; here a 5x5 editor draws 25
// cells on one canvas and a 20x20 draws 400, with no pre-allocation
// at any size. Grid lines, the hover highlight, the painted square
// and the drag preview reuse the base-class helpers extracted from
// the nonogram renderer in this task, so the two boards share one
// drawing implementation. This class reads the model; it never
// changes domain state. Pointer input belongs to
// `src/input/pointer-handler.ts`; the facade forwards hover cells
// to `setHighlight` and preview squares to `setPreview`.
//
// Editor-specific controls (HTML palette, size arrows, clear) are
// Task 5.2; this renderer only draws the board.

import type { CalculatedValues } from '../core/calculated.js'
import type { PuzzleModel } from '../core/model.js'
import type { CellPosition } from '../core/types.js'
import { CanvasRenderer } from './canvas-renderer.js'
import type { ContainerSize } from './canvas-renderer.js'
import type { PreviewSquare } from './canvas-renderer.js'

/** Options accepted by {@link EditorRenderer}. */
export interface EditorRendererOptions {
  /** Element that will own the canvas (created and appended here). */
  readonly container?: HTMLElement
  /** Facade sizing callback, forwarded to the base class. */
  readonly onContainerResize?: (size: ContainerSize) => void
  /** Existing canvas to draw on, instead of creating one (test seam). */
  readonly canvas?: HTMLCanvasElement
  /** The composed core model; the renderer only reads it. */
  readonly model: PuzzleModel
  /**
   * Grid step: thicker lines every `gridStep` cells. The facade
   * owns the value (size-arrow step; written to the generated
   * JSON as `settings.gridLength`) and forwards changes here.
   */
  readonly gridStep: number
  /** Development coordinate overlay, forwarded to the base class. */
  readonly debug?: boolean
}

/** Canvas renderer for the puzzle editor (spec Phase 5). */
export class EditorRenderer extends CanvasRenderer {
  private model: PuzzleModel
  private gridStep: number
  private highlight: CellPosition | null = null
  private readonly preview = new Map<string, PreviewSquare>()

  constructor(options: EditorRendererOptions) {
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
      columns: options.model.width,
      rows: options.model.height,
      // One trailing cell each way for the calculated values.
      trailingColumns: 1,
      trailingRows: 1,
      ...(options.debug !== undefined ? { debug: options.debug } : {}),
    })
    this.model = options.model
    this.gridStep = options.gridStep
  }

  /**
   * Points the renderer at a replacement model (editor grid resize)
   * and updates the board geometry in place: the same canvas keeps
   * drawing, no nodes are recreated and nothing is pre-allocated.
   * The caller resizes/redraws. Preview and highlight are dropped:
   * they referred to the old grid.
   */
  setModel(model: PuzzleModel, gridStep: number): void {
    this.model = model
    this.gridStep = gridStep
    this.preview.clear()
    this.highlight = null
    this.setBoardSize(model.width, model.height)
  }

  /**
   * Updates the thick-line interval in place (facade
   * `setGridStep`); the caller redraws. Board geometry and the
   * drawing are untouched.
   */
  setGridStep(gridStep: number): void {
    this.gridStep = gridStep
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
   * old and new highlights touch.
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
   */
  setPreview(squares: readonly PreviewSquare[]): void {
    this.preview.clear()
    for (const square of squares) {
      this.preview.set(`${square.i},${square.j}`, square)
    }
  }

  protected paintBackdrop(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void {
    ctx.fillStyle = this.model.colors[0] ?? '#ffffff'
    ctx.fillRect(x, y, width, height)
    this.paintGridLines(ctx, x, y, width, height, this.gridStep)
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
    this.paintBoardCell(
      ctx,
      x,
      y,
      size,
      this.model.colors,
      preview?.color ?? this.model.getCell(position),
      preview?.marked ?? this.model.isMarked(position),
    )
  }

  /** Repaints the full row and column bands through a cell. */
  private drawBands(cell: CellPosition): void {
    this.draw({ x: 0, y: cell.j, width: this.columns + this.trailingColumns, height: 1 })
    this.draw({ x: cell.i, y: 0, width: 1, height: this.rows + this.trailingRows })
  }
}
