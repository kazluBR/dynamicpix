// src/render/canvas-renderer.ts — shared Canvas 2D renderer base (Task 4.1).
//
// This is the final renderer base decided in ADR-001 (Canvas 2D), built
// to the requirements of spec section 2.5. It is not derived from the
// disposable benchmark prototype in `bench/`.
//
// Responsibilities of this base class:
// - own exactly one <canvas> per instance (spec 2.5, rule 1);
// - scale the backing store by devicePixelRatio so lines and text stay
//   sharp on retina displays (rule 6);
// - redraw only the dirty cell region, converting cell coordinates to
//   pixels exactly once (rule 3);
// - recompute the cell size on resize and redraw exactly once (rule 6);
// - convert surface coordinates back to board cells in O(1) (rule 2);
// - release the canvas, the ResizeObserver and every reference on
//   destroy(), idempotently (rule 8).
//
// What a cell looks like is not decided here: subclasses implement
// `paintCell` (Task 4.2 for the nonogram, Phase 5 for the editor).
// This class holds no game logic and never changes domain state.

import type { CellPosition } from '../core/types.js'
import type { DirtyRegion, Renderer } from './renderer.js'

/** Options accepted by {@link CanvasRenderer}. */
export interface CanvasRendererOptions {
  /**
   * Element that will own the canvas. When given (and no `canvas` is
   * supplied) the renderer creates its canvas inside this container and
   * observes it with a `ResizeObserver` when available.
   */
  readonly container?: HTMLElement
  /**
   * Called when the observed container changes size, instead of the
   * renderer resizing itself to the container box. The facade owns
   * sizing (fit width × zoom, Task 4.4), so it recomputes the canvas
   * size; without this callback the renderer resizes to the
   * container's content box directly.
   */
  readonly onContainerResize?: () => void
  /**
   * Existing canvas to draw on, instead of creating one. Mainly a seam
   * for tests and for facades that already own the element.
   */
  readonly canvas?: HTMLCanvasElement
  /** Number of board columns (cells), excluding any clue offset. */
  readonly columns: number
  /** Number of board rows (cells), excluding any clue offset. */
  readonly rows: number
  /**
   * Clue area width, in cells, reserved on the left of the board.
   * Defaults to 0 (editor); the nonogram renderer passes its clue size.
   */
  readonly offsetColumns?: number
  /** Clue area height, in cells, reserved above the board. Defaults to 0. */
  readonly offsetRows?: number
  /**
   * Development aid: when true, each painted cell also gets its
   * `i,j` coordinates drawn over it. Off by default; never enable in
   * production builds.
   */
  readonly debug?: boolean
}

/** Read-only snapshot of the renderer geometry (accessibility/debug hook). */
export interface CanvasRendererState {
  readonly columns: number
  readonly rows: number
  readonly cssWidth: number
  readonly cssHeight: number
  readonly dpr: number
  readonly cellSize: number
  readonly destroyed: boolean
}

/**
 * Shared Canvas 2D base implementing the {@link Renderer} contract.
 *
 * Geometry is expressed in CSS pixels everywhere in this class; the
 * 2D context is scaled by the device pixel ratio so subclass painting
 * code never deals with physical pixels.
 */
export abstract class CanvasRenderer implements Renderer {
  private canvas: HTMLCanvasElement | null
  private ctx: CanvasRenderingContext2D | null
  private readonly container: HTMLElement | null
  private observer: ResizeObserver | null = null
  // Geometry is protected (not private) so subclasses can lay out
  // clue areas and grid lines without duplicating the math (Task 4.2).
  protected readonly columns: number
  protected readonly rows: number
  protected readonly offsetColumns: number
  protected readonly offsetRows: number
  private readonly debug: boolean
  protected cssWidth = 0
  protected cssHeight = 0
  protected dpr = 1
  protected cellSize = 0
  private destroyed = false
  // Single preallocated region reused for full redraws instead of
  // allocating a DirtyRegion per frame (runtime-7.1).
  private readonly fullRegion: { x: number; y: number; width: number; height: number }

  protected constructor(options: CanvasRendererOptions) {
    this.columns = options.columns
    this.rows = options.rows
    this.offsetColumns = options.offsetColumns ?? 0
    this.offsetRows = options.offsetRows ?? 0
    this.debug = options.debug ?? false
    this.container = options.container ?? null
    this.fullRegion = {
      x: -this.offsetColumns,
      y: -this.offsetRows,
      width: options.columns + this.offsetColumns,
      height: options.rows + this.offsetRows,
    }

    const canvas = options.canvas ?? document.createElement('canvas')
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    if (this.container !== null && canvas.parentElement !== this.container) {
      this.container.appendChild(canvas)
    }
    if (this.container !== null && typeof ResizeObserver !== 'undefined') {
      const onContainerResize = options.onContainerResize
      this.observer = new ResizeObserver((entries) => {
        const entry = entries[0]
        if (entry === undefined) {
          return
        }
        if (onContainerResize !== undefined) {
          onContainerResize()
          return
        }
        const ratio =
          typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1
        this.resize(entry.contentRect.width, entry.contentRect.height, ratio)
      })
      this.observer.observe(this.container)
    }
  }

  /**
   * Paints one board cell. `x`/`y` are the cell's top-left corner in
   * CSS pixels (clue offset already applied) and `size` is the cell
   * size in CSS pixels. Called only for cells inside the dirty region.
   */
  protected abstract paintCell(
    ctx: CanvasRenderingContext2D,
    i: number,
    j: number,
    x: number,
    y: number,
    size: number,
  ): void

  /**
   * Paints everything that is not a board cell (background, clue area,
   * grid lines) for the given pixel rectangle. Default: no-op.
   * Subclasses override when they need it; it runs once per draw,
   * clipped to the dirty region, before the cells are painted.
   */
  protected paintBackdrop(
    _ctx: CanvasRenderingContext2D,
    _x: number,
    _y: number,
    _width: number,
    _height: number,
  ): void {
    // Intentionally empty in the base class.
    void _ctx
    void _x
    void _y
    void _width
    void _height
  }

  draw(dirty: DirtyRegion | null): void {
    const ctx = this.ctx
    if (this.destroyed || ctx === null || this.cellSize <= 0) {
      return
    }
    const region = dirty ?? this.fullRegion
    // Clamp the cell region to the board plus its clue offsets (a
    // dirty region may reach into the clue area, e.g. to repaint a
    // clue line after a move), converting to pixels once.
    const startI = Math.max(-this.offsetColumns, region.x)
    const startJ = Math.max(-this.offsetRows, region.y)
    const endI = Math.min(this.columns, region.x + region.width)
    const endJ = Math.min(this.rows, region.y + region.height)
    if (endI <= startI || endJ <= startJ) {
      return
    }
    // Cache geometry in locals before the hot loop (runtime-7.2).
    const cellSize = this.cellSize
    const offsetX = this.offsetColumns * cellSize
    const offsetY = this.offsetRows * cellSize
    const debug = this.debug
    const rectX = offsetX + startI * cellSize
    const rectY = offsetY + startJ * cellSize
    const rectWidth = (endI - startI) * cellSize
    const rectHeight = (endJ - startJ) * cellSize

    ctx.save()
    ctx.beginPath()
    ctx.rect(rectX, rectY, rectWidth, rectHeight)
    ctx.clip()
    this.paintBackdrop(ctx, rectX, rectY, rectWidth, rectHeight)
    // Board cells only: clue-area coordinates never reach paintCell.
    const cellStartI = Math.max(0, startI)
    const cellStartJ = Math.max(0, startJ)
    for (let j = cellStartJ; j < endJ; j++) {
      const y = offsetY + j * cellSize
      for (let i = cellStartI; i < endI; i++) {
        const x = offsetX + i * cellSize
        this.paintCell(ctx, i, j, x, y, cellSize)
        if (debug) {
          ctx.fillText(`${i},${j}`, x + 2, y + cellSize - 2)
        }
      }
    }
    ctx.restore()
  }

  resize(width: number, height: number, dpr: number): void {
    const canvas = this.canvas
    const ctx = this.ctx
    if (this.destroyed || canvas === null || ctx === null) {
      return
    }
    const ratio = dpr > 0 ? dpr : 1
    this.cssWidth = width
    this.cssHeight = height
    this.dpr = ratio
    // Backing store in physical pixels, layout size in CSS pixels.
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`
    // One transform for the whole surface: painting code works in
    // CSS pixels and stays sharp on retina (spec 2.5, rule 6).
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    const totalColumns = this.columns + this.offsetColumns
    const totalRows = this.rows + this.offsetRows
    this.cellSize =
      totalColumns > 0 && totalRows > 0 ? Math.min(width / totalColumns, height / totalRows) : 0
    this.draw(null)
  }

  hitTest(x: number, y: number): CellPosition | null {
    if (this.destroyed || this.cellSize <= 0) {
      return null
    }
    const i = Math.floor(x / this.cellSize) - this.offsetColumns
    const j = Math.floor(y / this.cellSize) - this.offsetRows
    if (i < 0 || j < 0 || i >= this.columns || j >= this.rows) {
      return null
    }
    return { i, j }
  }

  /** The canvas this renderer owns, or null after destroy(). */
  getCanvas(): HTMLCanvasElement | null {
    return this.canvas
  }

  setCursor(cursor: string): void {
    if (this.destroyed || this.canvas === null) {
      return
    }
    this.canvas.style.cursor = cursor
  }

  /** Geometry snapshot for accessibility (Phase 6) and debugging. */
  getState(): CanvasRendererState {
    return {
      columns: this.columns,
      rows: this.rows,
      cssWidth: this.cssWidth,
      cssHeight: this.cssHeight,
      dpr: this.dpr,
      cellSize: this.cellSize,
      destroyed: this.destroyed,
    }
  }

  destroy(): void {
    if (this.destroyed) {
      return
    }
    this.destroyed = true
    if (this.observer !== null) {
      this.observer.disconnect()
      this.observer = null
    }
    if (this.canvas !== null) {
      this.canvas.remove()
      this.canvas = null
    }
    this.ctx = null
  }
}
