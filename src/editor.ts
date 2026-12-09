// src/editor.ts — Editor facade (Task 3.4).
//
// The public editor API from spec section 2.4, as a thin facade
// over the shared core: every operation delegates to `src/core/`
// through the shared `FacadeSession` wiring. What is specific to
// the editor lives here: the board *is* the drawing (`points` are
// loaded as cells on `init`), `setGridStep` sets the size-arrow
// step and thick-line interval without resizing (the v1
// `setGridLength` stays as a deprecated alias that now only
// resizes the square grid, preserving the step), `setPalette`
// replaces the colors and
// `generateJson`
// serializes the drawing back to the v1 puzzle format. Game-only
// operations (`check`, `solve`, freeze, move relaying) live in
// `src/nonogram.ts`.
//
// Since Task 5.1 the facade attaches the real Canvas editor
// renderer (`src/render/editor-renderer.ts`) on init plus the
// Pointer Events handler with drag preview, pencil cursor and
// middle-button color cycling, reusing the Phase 4 interaction
// path; the editor has no mark layer, so right-button/long-press
// input is ignored, as in v1. Since Task 5.2 the facade also
// attaches the editor controls: HTML palette buttons (reusing the
// Phase 4 palette, always shown as in v1), the v1 size arrows as
// buttons arranged around the board stepping width/height by
// the grid step, and clear. The editor canvas uses the natural v1
// cell size (no container fit), so resizing visibly grows or
// shrinks the board as in v1 (Task 5.3 visual adjustment). In
// DOM-free environments the recording
// stub stays, keeping the facade testable without a browser. The
// v1 editor also
// had `maximize` / `minimize`; spec section 2.4 does not list them
// for the Editor (zoom is a Nonogram API in v2), so they are not
// implemented here — recorded in CHANGELOG.md.

import { AriaLayer, boardLabel, cellLabel, colorName } from './a11y/aria.js'
import { ClueFallback } from './a11y/fallback.js'
import { createModel, toPuzzleJson } from './core/model.js'
import { toCellIndex } from './core/parse.js'
import { createPuzzleState } from './core/state.js'
import type { CellIndex, PuzzleJson, PuzzleState } from './core/types.js'
import { FacadeSession } from './facade-session.js'
import { KeyboardHandler } from './input/keyboard.js'
import { LocalGesture } from './input/local-gesture.js'
import type { InputCommand, PointerGridGeometry } from './input/pointer.js'
import { PointerHandler } from './input/pointer-handler.js'
import { ColorPalette } from './render/color-palette.js'
import {
  EditorControls,
  MAX_EDITOR_HEIGHT,
  MAX_EDITOR_WIDTH,
  MIN_EDITOR_DIMENSION,
} from './render/editor-controls.js'
import { EditorRenderer } from './render/editor-renderer.js'
import { resolveBoardCursor } from './render/pencil-cursor.js'
import type { BoardCursor } from './render/pencil-cursor.js'

/** Custom board cursor; see `BoardCursor` in `src/render/pencil-cursor.ts`. */
export type EditorCursor = BoardCursor

/** Natural cell size in CSS pixels (the v1 default size). */
const BASE_CELL_SIZE = 20

export interface EditorOptions {
  readonly container: HTMLElement
  /** Custom board cursor; defaults to the v1 pencil (Task 5.1). */
  readonly cursor?: EditorCursor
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
  private readonly container: HTMLElement
  private readonly cursor: EditorCursor | undefined
  private renderer: EditorRenderer | null = null
  private pointerHandler: PointerHandler | null = null
  private keyboardHandler: KeyboardHandler | null = null
  private palette: ColorPalette | null = null
  private controls: EditorControls | null = null
  private ariaLayer: AriaLayer | null = null
  private clueFallback: ClueFallback | null = null
  private gesture: LocalGesture | null = null

  constructor(options: EditorOptions) {
    this.session = new FacadeSession('Editor', options)
    this.onChange = options.onChange
    this.container = options.container
    this.cursor = options.cursor
  }

  /**
   * Initializes the editor from puzzle data: the puzzle points
   * become the current drawing (v1 `#loadPoints`). An optional
   * saved state is applied on top. Invalid data throws a typed
   * `PuzzleParseError` instead of failing cryptically as in v1.
   */
  init(data: PuzzleJson, saveState?: PuzzleState): void {
    this.session.init(data, saveState, true)
    this.detachInput()
    this.gesture = null
    this.attachRenderer()
    this.notifyChange()
  }

  /**
   * Creates the Canvas editor renderer and sizes it at the
   * natural v1 cell size. Only the current grid is drawn — no
   * fixed 125x50 pre-allocation as in v1. Skipped in DOM-free
   * environments, where the stub renderer stays.
   */
  private attachRenderer(): void {
    if (typeof document === 'undefined' || typeof this.container.appendChild !== 'function') {
      return
    }
    const renderer = new EditorRenderer({
      container: this.container,
      model: this.session.requireModel(),
      gridStep: this.session.gridStep,
      // The facade owns sizing (natural cell size); the renderer's
      // ResizeObserver only reports that the container changed,
      // which never resizes the editor board.
      onContainerResize: (): void => this.resizeRenderer(),
    })
    this.renderer = renderer
    this.session.setRenderer(renderer)
    this.resizeRenderer()
    this.refreshCursor()
    this.attachInput(renderer)
    this.attachA11y(renderer)
    this.attachControls(renderer)
  }

  /**
   * Attaches the editor controls around the canvas: the HTML
   * palette (always shown, as the v1 palette squares were), the
   * clear button and the size arrows in their v1 spatial layout
   * (Task 5.2, layout adjusted in Task 5.3).
   */
  private attachControls(renderer: EditorRenderer): void {
    const canvas = renderer.getCanvas()
    if (canvas === null) {
      return
    }
    this.controls?.destroy()
    this.controls = null
    this.attachPalette(canvas)
    this.controls = new EditorControls(this.container, canvas, {
      onResize: (widthDirection, heightDirection): void =>
        this.resizeByStep(widthDirection, heightDirection),
      onClear: (): void => this.clear(),
    })
    this.refreshControls()
  }

  /** (Re)builds the palette buttons for the model's current colors. */
  private attachPalette(canvas: HTMLCanvasElement): void {
    this.palette?.destroy()
    this.palette = ColorPalette.create(
      this.container,
      canvas,
      this.session.requireModel().colors,
      (index): void => this.selectColor(index),
      true,
    )
    this.palette?.refresh(this.session.selectedColor)
  }

  /** Selects a palette color by index (1 is the first paintable color). */
  private selectColor(index: number): void {
    const colors = this.session.requireModel().colors
    if (index < 1 || index >= colors.length) {
      return
    }
    this.session.selectedColor = toCellIndex(index, colors.length)
    this.session.markMode = false
    this.palette?.refresh(this.session.selectedColor)
    this.refreshCursor()
  }

  /** Reflects the current board size in the size-arrow bounds. */
  private refreshControls(): void {
    const model = this.session.requireModel()
    this.controls?.refresh(model.width, model.height, this.session.gridStep)
  }

  /**
   * Wires pointer input to the renderer's canvas, reusing the
   * Phase 4 path: drag preview committing on release, pencil
   * cursor, middle-button and `C` / `Shift+C` color cycling. The
   * editor has no mark layer, so mark input is disabled.
   */
  private attachInput(renderer: EditorRenderer): void {
    const canvas = renderer.getCanvas()
    if (canvas === null) {
      return
    }
    const handler = new PointerHandler({
      geometry: (): PointerGridGeometry => {
        const model = this.session.requireModel()
        return {
          originX: 0,
          originY: 0,
          cellSize: renderer.getState().cellSize,
          columns: model.width,
          rows: model.height,
          trailingColumns: 1,
          trailingRows: 1,
        }
      },
      selectedColor: (): CellIndex => this.session.selectedColor,
      allowMark: false,
      onCommand: (command): void => this.applyLocalCommand(command),
      onBatchEnd: (): void => this.drawDirtyBands(),
      onGestureEnd: (): void => this.finishLocalGesture(),
      onGestureCancel: (): void => this.cancelLocalGesture(),
      onHover: (cell): void => {
        renderer.setHighlight(cell)
        renderer.setKeyboardFocus(null)
        this.keyboardHandler?.syncFocus(cell)
      },
      onCycleColor: (direction): void => this.cycleSelectedColor(direction),
    })
    this.pointerHandler = handler
    handler.attach(canvas)
    this.attachKeyboard(renderer, canvas)
  }

  /**
   * Wires keyboard input (Task 6.2): arrows move the cell focus
   * (highlight, calculated values and focus ring follow), holding
   * Space/Enter paints — preview while held, arrows extend it,
   * release commits through the same gesture path as a pointer
   * drag — C / Shift+C cycles the color, Ctrl+Z undoes and
   * Ctrl+Shift+Z / Ctrl+Y redoes. The editor has no mark layer,
   * so X is ignored, like the right button. Keys only act while
   * focus is inside this instance's container.
   */
  private attachKeyboard(renderer: EditorRenderer, canvas: HTMLCanvasElement): void {
    const keyboard = new KeyboardHandler({
      dimensions: (): { columns: number; rows: number } => {
        const model = this.session.requireModel()
        return { columns: model.width, rows: model.height }
      },
      allowMark: false,
      onFocusChange: (cell): void => {
        renderer.setHighlight(cell)
        renderer.setKeyboardFocus(cell)
        this.announceCell(cell)
      },
      onGestureStart: (_kind, cell): boolean => this.startKeyboardGesture(cell),
      onGestureMove: (cell): void => this.moveKeyboardGesture(cell),
      onGestureEnd: (): void => this.finishLocalGesture(),
      onGestureCancel: (): void => this.cancelLocalGesture(),
      onUndo: (): void => this.undo(),
      onRedo: (): void => this.redo(),
      onCycleColor: (direction): void => this.cycleSelectedColor(direction),
    })
    this.keyboardHandler = keyboard
    keyboard.attach(this.container, canvas)
  }

  /**
   * Starts a held keyboard paint gesture: the preview shows
   * exactly as with the mouse button held, and only the key
   * release commits (Task 6.2 usability follow-up). Returns
   * false mid-pointer-drag, so the key owns no gesture. The
   * editor has no mark layer; the handler never starts a mark
   * gesture here (`allowMark: false`).
   */
  private startKeyboardGesture(cell: { i: number; j: number }): boolean {
    if (this.gesture !== null) {
      return false
    }
    this.applyLocalCommand({ kind: 'paint', cell, color: this.session.selectedColor })
    this.drawDirtyBands()
    return true
  }

  /** Extends the held keyboard gesture preview to the focused cell. */
  private moveKeyboardGesture(cell: { i: number; j: number }): void {
    if (this.gesture === null) {
      return
    }
    this.applyLocalCommand({ kind: 'drag', cell, color: this.session.selectedColor })
    this.drawDirtyBands()
  }

  /** Detaches pointer/keyboard input and removes palette/control buttons. */
  private detachInput(): void {
    this.pointerHandler?.detach()
    this.pointerHandler = null
    this.keyboardHandler?.detach()
    this.keyboardHandler = null
    this.palette?.destroy()
    this.palette = null
    this.controls?.destroy()
    this.controls = null
    this.ariaLayer?.destroy()
    this.ariaLayer = null
    this.clueFallback?.destroy()
    this.clueFallback = null
  }

  /**
   * Attaches the ARIA layer (Task 6.3): the canvas is labeled as
   * an application, keyboard focus and drawing changes are
   * announced through live regions, and the clues of the current
   * drawing are mirrored as text lists (kept current by
   * `notifyChange`). No node per cell — two live regions plus
   * one list item per row/column.
   */
  private attachA11y(renderer: EditorRenderer): void {
    const canvas = renderer.getCanvas()
    if (canvas === null) {
      return
    }
    const model = this.session.requireModel()
    const layer = new AriaLayer(
      this.container,
      canvas,
      boardLabel('editor', model.width, model.height),
    )
    this.ariaLayer = layer
    this.clueFallback = new ClueFallback(this.container, layer.fallbackId)
  }

  /** Announces the keyboard-focused cell to screen readers. */
  private announceCell(cell: { i: number; j: number } | null): void {
    if (cell === null || this.ariaLayer === null) {
      return
    }
    const model = this.session.requireModel()
    const colorIndex = model.getCell(cell)
    this.ariaLayer.announce(
      cellLabel({
        position: cell,
        colorIndex,
        color: model.colors[colorIndex] ?? '',
        marked: model.isMarked(cell),
      }),
    )
  }

  /** Cycles the selected paint color (`C` / `Shift+C` and middle button). */
  private cycleSelectedColor(direction: 1 | -1): void {
    const colors = this.session.requireModel().colors
    if (colors.length <= 2) {
      return
    }
    const paintable = colors.length - 1
    const current = this.session.selectedColor - 1
    const next = (current + direction + paintable) % paintable
    this.session.selectedColor = toCellIndex(next + 1, colors.length)
    this.session.markMode = false
    this.palette?.refresh(this.session.selectedColor)
    this.refreshCursor()
    this.ariaLayer?.announce(
      `Color ${colorName(colors[this.session.selectedColor] ?? '', this.session.selectedColor)} selected.`,
    )
  }

  /**
   * Applies the board cursor for the selected color: the host's
   * custom cursor when given, else the v1 pencil filled with the
   * selected color.
   */
  private refreshCursor(): void {
    if (this.renderer === null) {
      return
    }
    const colors = this.session.requireModel().colors
    const selected = colors[this.session.selectedColor] ?? '#000000'
    this.renderer.setCursor(resolveBoardCursor(this.cursor, selected))
  }

  /**
   * Applies one translated pointer command to the current drag
   * preview (created on the first command of a drag). The model
   * is not changed until release.
   */
  private applyLocalCommand(command: InputCommand): void {
    this.gesture ??= new LocalGesture()
    this.gesture.apply(command, this.session.requireModel())
  }

  /** Shows the current preview and redraws the bands it touched. */
  private drawDirtyBands(): void {
    const gesture = this.gesture
    if (gesture === null) {
      return
    }
    this.renderer?.setPreview(gesture.previewSquares())
    const { rows, columns } = gesture.consumeDirty()
    this.drawBands(rows, columns)
  }

  /** Redraws full row/column bands. */
  private drawBands(rows: readonly number[], columns: readonly number[]): void {
    const model = this.session.requireModel()
    for (const j of rows) {
      this.session.renderer.draw({ x: 0, y: j, width: model.width + 1, height: 1 })
    }
    for (const i of columns) {
      this.session.renderer.draw({ x: i, y: 0, width: 1, height: model.height + 1 })
    }
  }

  /**
   * Commits a released drag: the final preview lands on the model
   * as one history entry, then the change notification.
   */
  private finishLocalGesture(): void {
    const gesture = this.gesture
    if (gesture === null) {
      return
    }
    if (this.session.requireModel().isFrozen) {
      // Frozen mid-gesture: discard the preview instead of
      // committing, like a canceled drag.
      this.cancelLocalGesture()
      return
    }
    this.gesture = null
    const bands = gesture.previewBands()
    const moves = gesture.commit(this.session.requireModel(), this.session.selectedColor)
    this.renderer?.setPreview([])
    this.drawBands(bands.rows, bands.columns)
    if (moves.length === 0) {
      return
    }
    this.session.recordState()
    this.notifyChange()
    const painted = this.session
      .requireModel()
      .toState()
      .cells.filter((cell) => cell !== 0).length
    this.ariaLayer?.announce(`Drawing updated: ${painted} painted cells.`)
  }

  /** Discards a canceled drag preview; the model was never touched. */
  private cancelLocalGesture(): void {
    const gesture = this.gesture
    this.gesture = null
    if (gesture === null) {
      return
    }
    const bands = gesture.previewBands()
    this.renderer?.setPreview([])
    this.drawBands(bands.rows, bands.columns)
  }

  /**
   * Sizes the canvas at the natural v1 cell size
   * (`BASE_CELL_SIZE` CSS pixels per cell) and redraws exactly
   * once through `renderer.resize`. Unlike the nonogram, the
   * editor does not fit the container: resizing the grid grows or
   * shrinks the board visibly, as in v1, and the host page scrolls
   * if the board exceeds it (Task 5.3 visual adjustment).
   */
  private resizeRenderer(): void {
    const renderer = this.renderer
    if (renderer === null) {
      return
    }
    const model = this.session.requireModel()
    // +1 cell each way: the trailing margin holding the
    // calculated values, at the same natural cell size.
    const width = (model.width + 1) * BASE_CELL_SIZE
    const height = (model.height + 1) * BASE_CELL_SIZE
    const dpr = typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1
    const current = renderer.getState()
    if (
      Math.abs(current.cssWidth - width) < 0.01 &&
      Math.abs(current.cssHeight - height) < 0.01 &&
      current.dpr === dpr &&
      current.columns === model.width &&
      current.rows === model.height
    ) {
      return
    }
    renderer.resize(width, height, dpr)
  }

  /**
   * Sets the grid step: the size arrows grow/shrink the board by
   * `value` cells per click and grid lines are thicker every
   * `value` cells. Board dimensions and the drawing are
   * untouched — unlike the v1 `setGridLength`, which coupled the
   * step to a square-grid reset (Task 5.3 split the two
   * responsibilities at the author's request). The generated
   * JSON writes the step as `settings.gridLength`, the v1 field
   * name, so the format is unchanged; `onChange` fires because
   * that JSON changed.
   */
  setGridStep(value: number): void {
    assertGridStep(value)
    this.session.gridStep = value
    this.renderer?.setGridStep(value)
    this.session.renderer.draw(null)
    this.refreshControls()
    this.notifyChange()
  }

  /**
   * Resizes the square grid to `value` x `value`, preserving the
   * overlapping drawing and marks and the current grid step (v1
   * kept the drawing in a pre-allocated maximum grid and only
   * changed the visible area; the core model has fixed
   * dimensions, so the facade rebuilds it at the new size). Undo
   * history restarts at the resized board: snapshots of the old
   * dimensions cannot be loaded back.
   *
   * @deprecated Since Task 5.3 the step and the board size are
   * separate responsibilities: use {@link Editor.setGridStep} to
   * change the step. Unlike v1, where this method also set the
   * step to `value`, in v2 it only resizes and preserves the
   * current step — a deliberate divergence decided by the author,
   * as v1 has no users to keep compatible with. Documented in
   * the Phase 7 migration guide.
   */
  setGridLength(value: number): void {
    assertGridStep(value)
    this.resizeBoard(value, value)
  }

  /**
   * One size-arrow step (Task 5.2): width and/or height move by
   * the grid step, each dimension independently bounded as in v1
   * (minimum 3, maximum 125x50); a dimension whose step would
   * cross its bound stays put, as the v1 arrows reverted it.
   */
  private resizeByStep(widthDirection: -1 | 0 | 1, heightDirection: -1 | 0 | 1): void {
    const model = this.session.requireModel()
    const step = this.session.gridStep
    let width = model.width + widthDirection * step
    if (width < MIN_EDITOR_DIMENSION || width > MAX_EDITOR_WIDTH) {
      width = model.width
    }
    let height = model.height + heightDirection * step
    if (height < MIN_EDITOR_DIMENSION || height > MAX_EDITOR_HEIGHT) {
      height = model.height
    }
    if (width === model.width && height === model.height) {
      return
    }
    this.resizeBoard(width, height)
  }

  /** Rebuilds the model at `width` x `height`, preserving the overlap. */
  private resizeBoard(width: number, height: number): void {
    const model = this.session.requireModel()
    const colors = [...model.colors]
    const points: number[][] = []
    const marks: boolean[] = []
    const state = model.toState()
    for (let j = 0; j < height; j++) {
      const row: number[] = []
      for (let i = 0; i < width; i++) {
        const inside = i < model.width && j < model.height
        row.push(inside ? model.getCell({ i, j }) : 0)
        marks.push(inside ? (state.marks[j * model.width + i] ?? false) : false)
      }
      points.push(row)
    }
    const resized = createModel({
      colors,
      settings: {
        width,
        height,
        gridLength: this.session.gridStep,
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
        width,
        height,
        marks,
      ),
    )
    // Same canvas, new geometry: resizing redraws, it never
    // recreates nodes or pre-allocates a maximum grid (Task 5.1).
    this.renderer?.setModel(resized, this.session.gridStep)
    this.session.replaceModel(resized)
    this.resizeRenderer()
    this.refreshControls()
    this.ariaLayer?.setBoardLabel(boardLabel('editor', width, height))
    this.notifyChange()
    this.ariaLayer?.announce(`Board resized to ${width} columns by ${height} rows.`)
  }

  /**
   * Clears the drawing back to the background color (Task 5.2).
   * One history entry, so undo brings the drawing back; clearing
   * an already blank board is a no-op with no notification.
   */
  clear(): void {
    const model = this.session.requireModel()
    const state = model.toState()
    if (state.cells.every((cell) => cell === 0)) {
      return
    }
    model.loadState(
      createPuzzleState(
        state.cells.map(() => toCellIndex(0, model.colors.length)),
        model.width,
        model.height,
      ),
    )
    this.session.renderer.draw(null)
    this.session.recordState()
    this.notifyChange()
    this.ariaLayer?.announce('Drawing cleared.')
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
    if (this.renderer !== null) {
      // Rebuild palette + controls in order for the new colors.
      this.attachControls(this.renderer)
    }
    this.refreshCursor()
    this.notifyChange()
  }

  /** Serializes the current drawing as puzzle JSON in the v1 format. */
  generateJson(): PuzzleJson {
    return toPuzzleJson(this.session.requireModel(), this.session.gridStep)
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

  /** Releases input, the renderer and the composed core. The instance cannot be reused. */
  destroy(): void {
    this.detachInput()
    this.gesture = null
    this.session.destroy()
    this.renderer = null
  }

  /** The palette color currently selected for painting. */
  protected get selectedColor(): CellIndex {
    return this.session.selectedColor
  }

  private notifyChange(): void {
    const json = this.generateJson()
    this.clueFallback?.update(json.horizontalNumbers, json.verticalNumbers, json.colors)
    this.onChange?.(json)
  }
}

/** Shared validation for the grid step (v1 required `value > 1`). */
function assertGridStep(value: number): void {
  if (!Number.isInteger(value) || value <= 1) {
    throw new RangeError(`Grid step must be an integer greater than 1, got ${value}.`)
  }
}
