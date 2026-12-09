// src/editor.ts — Editor facade (Task 3.4).
//
// The public editor API from spec section 2.4, as a thin facade
// over the shared core: every operation delegates to `src/core/`
// through the shared `FacadeSession` wiring. What is specific to
// the editor lives here: the board *is* the drawing (`points` are
// loaded as cells on `init`), `setGridLength` resizes the square
// grid, `setPalette` replaces the colors and `generateJson`
// serializes the drawing back to the v1 puzzle format. Game-only
// operations (`check`, `solve`, freeze, move relaying) live in
// `src/nonogram.ts`.
//
// Phase 3 scope: the renderer is the recording stub from
// `facade-session.ts` and there is no pointer input yet — the
// Canvas editor renderer arrives in Phase 5. The v1 editor also
// had `maximize` / `minimize`; spec section 2.4 does not list them
// for the Editor (zoom is a Nonogram API in v2), so they are not
// implemented here — recorded in CHANGELOG.md.

import { createModel, toPuzzleJson } from './core/model.js'
import { toCellIndex } from './core/parse.js'
import { createPuzzleState } from './core/state.js'
import type { CellIndex, PuzzleJson, PuzzleState } from './core/types.js'
import { FacadeSession } from './facade-session.js'

export interface EditorOptions {
  readonly container: HTMLElement
  /** Called with the generated puzzle JSON after every change to the drawing. */
  readonly onChange?: (json: PuzzleJson) => void
  readonly maxHistory?: number
}

/**
 * A puzzle editor: draws cells on a square grid and generates the
 * puzzle JSON in the exact v1 format.
 */
export class Editor {
  private readonly session: FacadeSession
  private readonly onChange: ((json: PuzzleJson) => void) | undefined

  constructor(options: EditorOptions) {
    this.session = new FacadeSession('Editor', options)
    this.onChange = options.onChange
  }

  /**
   * Initializes the editor from puzzle data: the puzzle points
   * become the current drawing (v1 `#loadPoints`). An optional
   * saved state is applied on top. Invalid data throws a typed
   * `PuzzleParseError` instead of failing cryptically as in v1.
   */
  init(data: PuzzleJson, saveState?: PuzzleState): void {
    this.session.init(data, saveState, true)
    this.notifyChange()
  }

  /**
   * Resizes the square grid to `value` x `value`, preserving the
   * overlapping drawing and marks (v1 kept the drawing in a
   * pre-allocated maximum grid and only changed the visible area;
   * the core model has fixed dimensions, so the facade rebuilds it
   * at the new size). Undo history restarts at the resized board:
   * snapshots of the old dimensions cannot be loaded back.
   */
  setGridLength(value: number): void {
    if (!Number.isInteger(value) || value <= 1) {
      throw new RangeError(`Grid length must be an integer greater than 1, got ${value}.`)
    }
    const model = this.session.requireModel()
    const colors = [...model.colors]
    const points: number[][] = []
    const marks: boolean[] = []
    const state = model.toState()
    for (let j = 0; j < value; j++) {
      const row: number[] = []
      for (let i = 0; i < value; i++) {
        const inside = i < model.width && j < model.height
        row.push(inside ? model.getCell({ i, j }) : 0)
        marks.push(inside ? (state.marks[j * model.width + i] ?? false) : false)
      }
      points.push(row)
    }
    const resized = createModel({
      colors,
      settings: {
        width: value,
        height: value,
        gridLength: value,
        horizontalNumbersLength: 1,
        verticalNumbersLength: 1,
      },
      points,
      horizontalNumbers: [],
      verticalNumbers: [],
    })
    resized.loadState(
      createPuzzleState(
        points.flat().map((point) => toCellIndex(point, colors.length)),
        value,
        value,
        marks,
      ),
    )
    this.session.gridLength = value
    this.session.replaceModel(resized)
    this.notifyChange()
  }

  /**
   * Replaces the palette. Cells keep their color indices, so the
   * drawing recolors by index (core `setColors` semantics,
   * recorded in Task 3.1); the selected color resets to the first
   * paintable color, as in v1 `setPalette`.
   */
  setPalette(list: readonly string[]): void {
    const model = this.session.requireModel()
    model.setColors(list)
    this.session.selectedColor = toCellIndex(list.length > 1 ? 1 : 0, list.length)
    this.session.markMode = false
    this.session.renderer.draw(null)
    this.notifyChange()
  }

  /** Serializes the current drawing as puzzle JSON in the v1 format. */
  generateJson(): PuzzleJson {
    return toPuzzleJson(this.session.requireModel(), this.session.gridLength)
  }

  undo(): void {
    this.session.undo()
    this.notifyChange()
  }

  redo(): void {
    this.session.redo()
    this.notifyChange()
  }

  getState(): PuzzleState {
    return this.session.getState()
  }

  loadState(state: PuzzleState): void {
    this.session.loadState(state)
    this.notifyChange()
  }

  /** Releases the renderer and the composed core. The instance cannot be reused. */
  destroy(): void {
    this.session.destroy()
  }

  /** The palette color currently selected for painting. */
  protected get selectedColor(): CellIndex {
    return this.session.selectedColor
  }

  private notifyChange(): void {
    this.onChange?.(this.generateJson())
  }
}
