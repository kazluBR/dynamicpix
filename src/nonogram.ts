// src/nonogram.ts — Nonogram facade (Task 3.4).
//
// The public game API from spec section 2.4, as a thin facade over
// the shared core: every operation delegates to `src/core/` (model,
// history, validation, move events) through the shared
// `FacadeSession` wiring. What is specific to the game lives here:
// validating against the solution (`check`), `solve`, freeze,
// `makeMove` / `undoMove` relaying, the `onFinish` / `onMove`
// callbacks and zoom. The editor-specific operations (editing
// points, generating JSON) live in `src/editor.ts`.
//
// Phase 3 scope: the renderer is the recording stub from
// `facade-session.ts` and there is no pointer input yet — the
// Canvas renderer and Pointer Events wiring arrive in Phase 4.
// Locally originated moves will be reported through `emitMove`
// (the preserved `receiveMove` event plus `onMove`); moves applied
// through `makeMove` / `undoMove` are never re-emitted, exactly as
// in v1, so a host page can relay moves between two instances
// without an echo loop.

import { applyMove, revertMove } from './core/events.js'
import type { Move, PuzzleJson, PuzzleState, ValidationReport } from './core/types.js'
import { validateAll } from './core/validate.js'
import { FacadeSession } from './facade-session.js'

export interface NonogramOptions {
  readonly container: HTMLElement
  /** Called when the board transitions into the solved state. Replaces the v1 `alert('Puzzle Finished!')`. */
  readonly onFinish?: () => void
  /** Called with every locally originated move, with the preserved `receiveMove` payload. */
  readonly onMove?: (move: Move) => void
  readonly maxHistory?: number
}

/**
 * A playable nonogram: paints cells against the puzzle solution,
 * validates rows and columns, and reports moves with the preserved
 * `receiveMove` contract.
 */
export class Nonogram {
  private readonly session: FacadeSession
  private readonly onFinish: (() => void) | undefined
  private readonly onMove: ((move: Move) => void) | undefined
  private wasValid = false

  constructor(options: NonogramOptions) {
    this.session = new FacadeSession('Nonogram', options)
    this.onFinish = options.onFinish
    this.onMove = options.onMove
  }

  /**
   * Initializes the game from puzzle data. The board starts empty
   * (`points` is the solution); an optional saved state restores a
   * game in progress. Invalid data throws a typed
   * `PuzzleParseError` instead of failing cryptically as in v1.
   */
  init(data: PuzzleJson, saveState?: PuzzleState): void {
    this.session.init(data, saveState, false)
    this.wasValid = false
    this.notifyIfFinished()
  }

  undo(): void {
    this.session.undo()
    this.notifyIfFinished()
  }

  redo(): void {
    this.session.redo()
    this.notifyIfFinished()
  }

  /** Validates the whole board against the solution. */
  check(): ValidationReport {
    return validateAll(this.session.requireModel())
  }

  /** Paints every cell with its solution color and records the state. */
  solve(): void {
    this.session.requireModel().solve()
    this.session.recordState()
    this.session.renderer.draw(null)
    this.notifyIfFinished()
  }

  getState(): PuzzleState {
    return this.session.getState()
  }

  loadState(state: PuzzleState): void {
    this.session.loadState(state)
    this.notifyIfFinished()
  }

  /**
   * Applies an external move (the receiving half of the
   * `receiveMove` relay), records it in history and redraws.
   * Never re-emits the move.
   */
  makeMove(move: Move): void {
    applyMove(this.session.requireModel(), move)
    this.session.recordState()
    this.session.renderer.draw(null)
    this.notifyIfFinished()
  }

  /** Reverts a move previously applied with `makeMove`. Never re-emits it. */
  undoMove(move: Move): void {
    revertMove(this.session.requireModel(), move)
    this.session.recordState()
    this.session.renderer.draw(null)
    this.notifyIfFinished()
  }

  /** Freezes interaction: the input layer ignores pointer input while frozen. */
  freeze(): void {
    this.session.requireModel().freeze()
  }

  unfreeze(): void {
    this.session.requireModel().unfreeze()
  }

  /** Sets the zoom factor (1 is the natural size) and redraws once. */
  setZoom(factor: number): void {
    this.session.setZoom(factor)
  }

  /**
   * @deprecated Use `setZoom`. Kept as a wrapper until the
   * documented removal (migration guide, Phase 7): v1 grew the
   * cell size (default 20) by `value`, so the zoom factor grows by
   * `value / 20` — one redraw, never the v1 O(grid) attribute
   * rewrite.
   */
  maximize(value: number): void {
    this.session.setZoom(this.session.zoom + value / 20)
  }

  /**
   * @deprecated Use `setZoom`. Mirror of `maximize`: the zoom
   * factor shrinks by `value / 20`, never below the v1 minimum
   * cell size of 1 (factor 0.05); a step that would cross it is
   * ignored, as in v1.
   */
  minimize(value: number): void {
    const next = this.session.zoom - value / 20
    if (next >= 0.05) {
      this.session.setZoom(next)
    }
  }

  /** Releases the renderer and the composed core. The instance cannot be reused. */
  destroy(): void {
    this.session.destroy()
  }

  /**
   * Reports a locally originated move: `onMove` callback plus the
   * `receiveMove` CustomEvent on the container, same payload.
   * Called by the Phase 4 input wiring when a local drag ends,
   * exactly where v1 dispatched the event.
   */
  protected emitMove(move: Move): void {
    this.onMove?.(move)
    this.session.emitMove(move)
  }

  /** Fires `onFinish` once per transition into the solved state. */
  private notifyIfFinished(): void {
    const valid = this.check().result === 'valid'
    if (valid && !this.wasValid) {
      this.onFinish?.()
    }
    this.wasValid = valid
  }
}
