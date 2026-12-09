// src/render/renderer.ts — renderer contract (Task 3.2).
//
// This module defines only the interface every renderer must satisfy.
// It contains no drawing implementation: the Canvas renderer arrives in
// Phase 4. The dependency direction is one-way — renderers may import
// domain types from `src/core/`, while `src/core/` never imports this
// module or any renderer implementation. Facades (Task 3.4) are the
// layer that wires a concrete renderer to the shared core.

import type { CellPosition } from '../core/types.js'

/**
 * A rectangular region of the board that needs to be redrawn.
 *
 * Coordinates are expressed in cells, not pixels: `x` is the first
 * column, `y` is the first row, and `width` / `height` are measured in
 * cells. A renderer converts this region to its own drawing coordinates
 * exactly once when drawing.
 */
export interface DirtyRegion {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/**
 * The contract between the shared core's consumers (the facades) and a
 * concrete renderer.
 *
 * Implementations draw the current model state; they do not own domain
 * state and must not change game rules. A renderer instance belongs to
 * exactly one facade instance and releases everything it allocated when
 * `destroy()` is called.
 */
export interface Renderer {
  /**
   * Draws the current board state.
   *
   * `draw(null)` redraws everything. `draw(dirty)` redraws only the
   * given cell region and must not repaint cells outside that region.
   */
  draw(dirty: DirtyRegion | null): void

  /**
   * Resizes the drawing surface to `width` by `height` CSS pixels at
   * the given device pixel ratio (`dpr`), then redraws as needed so the
   * board remains correct and sharp at the new size and scale.
   */
  resize(width: number, height: number, dpr: number): void

  /**
   * Converts drawing-surface coordinates (`x`, `y`) to the board cell
   * under that point.
   *
   * Returns `null` when the point is outside the grid, including clue
   * areas and any margin around the board.
   */
  hitTest(x: number, y: number): CellPosition | null

  /**
   * Sets the pointer cursor shown over the drawing surface.
   *
   * The value is a CSS cursor name (for example `default`, `pointer`
   * or `crosshair`); implementations apply it to their own surface only.
   */
  setCursor(cursor: string): void

  /**
   * Releases every resource owned by this renderer: listeners,
   * observers, animation frames, timers and references to DOM nodes or
   * model objects. After `destroy()`, the instance must not draw or
   * react to input again.
   */
  destroy(): void
}
