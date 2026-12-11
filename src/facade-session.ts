// src/facade-session.ts — shared facade wiring (Task 3.4).
//
// Internal module, not part of the public API: it holds everything
// the Nonogram and Editor facades have in common — the composed core
// (model + history), the renderer, palette selection state, zoom and
// the init / undo / redo / getState / loadState / destroy plumbing —
// so that wiring exists exactly once instead of being duplicated in
// both facades (the extraction Task 3.1 deferred to this task). The
// facades keep only what is specific to each product.
//
// Divergence from spec section 2.2 (recorded in CHANGELOG.md): the
// target structure lists only `src/nonogram.ts` and `src/editor.ts`
// at this layer. This file was added because the alternative —
// copy-pasting the session wiring into both facades — is exactly the
// duplication Phase 3 exists to eliminate (verified by the Task 3.5
// gate).
//
// The renderer starts as a recording stub: both facades replace
// it with their real Canvas renderer on init (Nonogram Task 4.2,
// Editor Task 5.1). The stub satisfies the
// `Renderer` contract and remembers the calls it received, which
// keeps the facades testable without a browser (and usable in
// DOM-free environments, where the stub simply stays).

import { History } from './core/history.js'
import { createModel } from './core/model.js'
import type { PuzzleModel } from './core/model.js'
import { parsePuzzle, toCellIndex } from './core/parse.js'
import { createPuzzleState } from './core/state.js'
import type { CellIndex, Move, PuzzleJson, PuzzleState } from './core/types.js'
import type { DirtyRegion, Renderer } from './render/renderer.js'

/**
 * Recording renderer stub used until a facade attaches its Canvas
 * renderer (Nonogram in Task 4.2, Editor in Task 5.1) and in DOM-free
 * environments. It draws nothing; it only remembers the calls so
 * facade behavior stays observable in tests.
 */
export class StubRenderer implements Renderer {
  readonly draws: (DirtyRegion | null)[] = []
  readonly resizes: { width: number; height: number; dpr: number }[] = []
  cursor: string | null = null
  destroyed = false

  draw(dirty: DirtyRegion | null): void {
    this.draws.push(dirty)
  }

  resize(width: number, height: number, dpr: number): void {
    this.resizes.push({ width, height, dpr })
  }

  hitTest(): null {
    // No drawing surface exists yet, so no point is inside the grid.
    return null
  }

  setCursor(cursor: string): void {
    this.cursor = cursor
  }

  destroy(): void {
    this.destroyed = true
  }
}

/**
 * Zoom factor bounds (Task 4.4). The minimum keeps the v1 floor of
 * a 1px cell at the natural 20px size (factor 0.05); the maximum
 * keeps the backing store bounded on large boards. `setZoom`
 * clamps into this range instead of throwing, so button steps and
 * the deprecated `maximize`/`minimize` wrappers can simply ask.
 */
export const MIN_ZOOM = 0.05
export const MAX_ZOOM = 8

/** Options every facade shares; each facade adds its own callbacks. */
export interface FacadeSessionOptions {
  readonly container: HTMLElement
  readonly maxHistory?: number
}

/**
 * The composed core plus presentation state shared by both facades.
 * One session per facade instance; nothing is shared between
 * instances and no global DOM state is touched.
 */
export class FacadeSession {
  readonly container: HTMLElement
  renderer: Renderer = new StubRenderer()
  private readonly history: History
  private readonly facadeName: string
  private model: PuzzleModel | null = null
  private destroyed = false
  /** Palette color selected for painting (v1 `colorSelected`). */
  selectedColor: CellIndex = toCellIndex(0, 1)
  /** Whether the mark tool is selected instead of a color (v1 `markSelected`). */
  markMode = false
  /**
   * Grid step: size-arrow step and thick-line interval, carried
   * into the editor JSON as `settings.gridLength` (v1 field name,
   * kept for format compatibility; Task 5.3).
   */
  gridStep = 5
  /** Current zoom factor; 1 is the natural size. */
  zoom = 1

  constructor(facadeName: string, options: FacadeSessionOptions) {
    this.facadeName = facadeName
    this.container = options.container
    this.history = new History(options.maxHistory ?? 100)
  }

  /**
   * Builds the model from validated puzzle data and records the
   * initial history state. With `loadPoints` the puzzle points
   * become the current cells (the editor editing an existing
   * puzzle, v1 `#loadPoints`); without it the board starts empty
   * and `points` is only the solution (the game). An optional saved
   * state is applied before the initial history entry, as in v1
   * `init` (`loadState` then `#addState`).
   */
  init(data: PuzzleJson, saveState: PuzzleState | undefined, loadPoints: boolean): PuzzleJson {
    this.assertAlive()
    const puzzle = parsePuzzle(data)
    const model = createModel(puzzle)
    if (loadPoints) {
      model.loadState(pointsAsState(puzzle))
    }
    if (saveState !== undefined) {
      model.loadState(saveState)
    }
    this.model = model
    this.gridStep = puzzle.settings.gridLength
    // v1 selects the first paintable color on init (`data.colors[1]`).
    this.selectedColor = toCellIndex(puzzle.colors.length > 1 ? 1 : 0, puzzle.colors.length)
    this.markMode = false
    this.history.clear()
    this.history.push(model.toState())
    this.renderer.draw(null)
    return puzzle
  }

  /**
   * Replaces the renderer (facades attach their Canvas renderer
   * on init), destroying the previous one. The
   * caller sizes and draws the new renderer.
   */
  setRenderer(renderer: Renderer): void {
    this.assertAlive()
    this.renderer.destroy()
    this.renderer = renderer
  }

  /** The composed model. Throws before `init` and after `destroy`. */
  requireModel(): PuzzleModel {
    this.assertAlive()
    if (this.model === null) {
      throw new Error(`${this.facadeName} is not initialized: call init(data) first.`)
    }
    return this.model
  }

  /**
   * Replaces the model (editor grid resize) and restarts history
   * from the new board: snapshots of the old dimensions cannot be
   * loaded into the resized model, so undo does not cross a resize.
   */
  replaceModel(model: PuzzleModel): void {
    this.assertAlive()
    this.model = model
    this.history.clear()
    this.history.push(model.toState())
    this.renderer.draw(null)
  }

  /** Pushes the current model state onto the undo history. */
  recordState(): void {
    this.history.push(this.requireModel().toState())
  }

  undo(): void {
    const state = this.history.undo()
    if (state !== null) {
      this.requireModel().loadState(state)
      this.renderer.draw(null)
    }
  }

  redo(): void {
    const state = this.history.redo()
    if (state !== null) {
      this.requireModel().loadState(state)
      this.renderer.draw(null)
    }
  }

  getState(): PuzzleState {
    const state = this.requireModel().toState()
    // The model owns no history; the facade reports the real length.
    return { ...state, historyLength: this.history.length }
  }

  loadState(state: PuzzleState): void {
    this.requireModel().loadState(state)
    this.renderer.draw(null)
  }

  /**
   * Emits a locally originated move exactly as v1 did: a
   * `receiveMove` CustomEvent whose `detail` is the move, with the
   * preserved payload shape `{action, color, squares}`.
   *
   * Divergence from v1 (recorded): v1 dispatched on `document`;
   * v2 dispatches on the instance container, so multiple instances
   * on one page stay isolated (spec section 2.5). Moves applied
   * through `makeMove` / `undoMove` are never re-emitted — v1 only
   * emitted on local drag end, which is what makes relaying moves
   * between two instances loop-free. Local input wiring arrives in
   * Phase 4; this is the single emission point it will call.
   */
  emitMove(move: Move): void {
    this.container.dispatchEvent(new CustomEvent<Move>('receiveMove', { detail: move }))
  }

  /**
   * Stores the zoom factor, clamped to [MIN_ZOOM, MAX_ZOOM]. Does
   * not redraw: the facade resizes the renderer, which redraws
   * exactly once (Task 4.4 acceptance criterion).
   */
  setZoom(factor: number): void {
    this.assertAlive()
    if (!Number.isFinite(factor) || factor <= 0) {
      throw new RangeError(`Zoom factor must be a positive number, got ${factor}.`)
    }
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, factor))
  }

  destroy(): void {
    if (this.destroyed) {
      return
    }
    this.destroyed = true
    this.renderer.destroy()
    this.model = null
    this.history.clear()
  }

  private assertAlive(): void {
    if (this.destroyed) {
      throw new Error(`${this.facadeName} has been destroyed and cannot be reused.`)
    }
  }
}

/** The puzzle points as a board state (editor: the drawing itself). */
function pointsAsState(puzzle: PuzzleJson): PuzzleState {
  const { width, height } = puzzle.settings
  const cells: CellIndex[] = []
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const point = puzzle.points[j]?.[i] ?? 0
      cells.push(toCellIndex(point, puzzle.colors.length))
    }
  }
  return createPuzzleState(cells, width, height)
}
