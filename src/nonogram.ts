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
// Since Task 4.2 the facade attaches the real Canvas renderer
// (`src/render/nonogram-renderer.ts`) on init, since Task 4.3
// it also attaches the Pointer Events handler
// (`src/input/pointer-handler.ts`) plus an HTML color palette for
// multi-color puzzles, and since Task 4.4 HTML zoom controls scale
// the canvas (`setZoom`, with `maximize`/`minimize` as deprecated
// wrappers), so the game is playable with mouse, touch
// and pen. Task 4.5 restored three v1 interaction behaviors: drag
// preview that only commits on release, the pencil cursor filled
// with the selected color, and middle-button color cycling. In DOM-free environments the recording stub stays,
// keeping the facade usable and testable without a browser.
// Locally originated moves are reported through `emitMove`
// (the preserved `receiveMove` event plus `onMove`); moves applied
// through `makeMove` / `undoMove` are never re-emitted, exactly as
// in v1, so a host page can relay moves between two instances
// without an echo loop.

import { AriaLayer, boardLabel, cellLabel, colorName, progressLabel } from './a11y/aria.js'
import { ClueFallback } from './a11y/fallback.js'
import { applyMove, revertMove } from './core/events.js'
import { toCellIndex } from './core/parse.js'
import type { CellIndex, Move, PuzzleJson, PuzzleState, ValidationReport } from './core/types.js'
import { validateAll } from './core/validate.js'
import { FacadeSession } from './facade-session.js'
import { KeyboardHandler } from './input/keyboard.js'
import { LocalGesture } from './input/local-gesture.js'
import type { InputCommand, PointerGridGeometry } from './input/pointer.js'
import { PointerHandler } from './input/pointer-handler.js'
import { ColorPalette } from './render/color-palette.js'
import type { ContainerSize } from './render/canvas-renderer.js'
import { NonogramRenderer } from './render/nonogram-renderer.js'
import { resolveBoardCursor } from './render/pencil-cursor.js'
import type { BoardCursor } from './render/pencil-cursor.js'
import { ZoomControls, ZOOM_STEP } from './render/zoom-controls.js'

/** Custom board cursor; see `BoardCursor` in `src/render/pencil-cursor.ts`. */
export type NonogramCursor = BoardCursor

export interface NonogramOptions {
  readonly container: HTMLElement
  /** Custom board cursor; defaults to the v1 pencil (see above). */
  readonly cursor?: NonogramCursor
  /** Called when the board transitions into the solved state. Replaces the v1 `alert('Puzzle Finished!')`. */
  readonly onFinish?: () => void
  /** Called with every locally originated move, with the preserved `receiveMove` payload. */
  readonly onMove?: (move: Move) => void
  readonly maxHistory?: number
  /** v1 `showErrorsImmediately`: cross wrongly painted cells at once. */
  readonly showErrorsImmediately?: boolean
}

/** Natural cell size in CSS pixels at zoom 1 (the v1 default size). */
const BASE_CELL_SIZE = 20

/**
 * Smallest legible cell size in CSS pixels at zoom 1 (Task 6.1):
 * when the container is too narrow for the grid at this size, the
 * canvas keeps the minimum and the wrapper scrolls instead of
 * shrinking cells (and clue numbers) into illegibility. Zooming
 * out below it stays possible — that is the user asking.
 */
const MIN_CELL_SIZE = 12

/**
 * A playable nonogram: paints cells against the puzzle solution,
 * validates rows and columns, and reports moves with the preserved
 * `receiveMove` contract.
 */
export class Nonogram {
  private readonly session: FacadeSession
  private readonly onFinish: (() => void) | undefined
  private readonly onMove: ((move: Move) => void) | undefined
  private readonly container: HTMLElement
  private readonly showErrorsImmediately: boolean
  private readonly cursor: NonogramCursor | undefined
  private renderer: NonogramRenderer | null = null
  private pointerHandler: PointerHandler | null = null
  private keyboardHandler: KeyboardHandler | null = null
  private palette: ColorPalette | null = null
  private zoomControls: ZoomControls | null = null
  private ariaLayer: AriaLayer | null = null
  private clueFallback: ClueFallback | null = null
  /**
   * Canvas width in CSS pixels at zoom 1: the container fit width
   * when the host page gives one, else the natural v1 size. The
   * canvas is `baseWidth * zoom` wide (Task 4.4).
   */
  private baseWidth = 0
  private gesture: LocalGesture | null = null
  private puzzle: PuzzleJson | null = null
  private wasValid = false

  constructor(options: NonogramOptions) {
    this.session = new FacadeSession('Nonogram', options)
    this.onFinish = options.onFinish
    this.onMove = options.onMove
    this.container = options.container
    this.showErrorsImmediately = options.showErrorsImmediately ?? false
    this.cursor = options.cursor
  }

  /**
   * Initializes the game from puzzle data. The board starts empty
   * (`points` is the solution); an optional saved state restores a
   * game in progress. Invalid data throws a typed
   * `PuzzleParseError` instead of failing cryptically as in v1.
   */
  init(data: PuzzleJson, saveState?: PuzzleState): void {
    const puzzle = this.session.init(data, saveState, false)
    this.puzzle = puzzle
    this.detachInput()
    this.gesture = null
    this.attachRenderer(puzzle)
    this.wasValid = false
    this.notifyIfFinished()
  }

  /**
   * Creates the Canvas renderer for this puzzle and sizes it: fit
   * the container width when the host page gives one, otherwise the
   * natural v1 cell size scaled by the zoom factor. Skipped in
   * DOM-free environments, where the stub renderer stays.
   */
  private attachRenderer(puzzle: PuzzleJson): void {
    if (typeof document === 'undefined' || typeof this.container.appendChild !== 'function') {
      return
    }
    const renderer = new NonogramRenderer({
      container: this.container,
      model: this.session.requireModel(),
      puzzle,
      showErrorsImmediately: this.showErrorsImmediately,
      // The facade owns sizing (fit width × zoom); the renderer's
      // ResizeObserver only reports that the container changed.
      onContainerResize: (size: ContainerSize): void => this.resizeRenderer(size.width),
    })
    this.renderer = renderer
    this.baseWidth = 0
    this.session.setRenderer(renderer)
    this.resizeRenderer()
    this.refreshCursor()
    this.attachInput(renderer, puzzle)
  }

  /**
   * Wires pointer input and the color palette to the renderer's
   * canvas. Color switching: an HTML palette of buttons for
   * multi-color puzzles — the v1 palette, as real buttons — plus
   * the `C` / `Shift+C` keys and, restored in Task 4.5, the
   * middle button, all handled by `PointerHandler`.
   */
  private attachInput(renderer: NonogramRenderer, puzzle: PuzzleJson): void {
    const canvas = renderer.getCanvas()
    if (canvas === null) {
      return
    }
    const handler = new PointerHandler({
      geometry: (): PointerGridGeometry => {
        const cellSize = renderer.getState().cellSize
        return {
          originX: puzzle.settings.horizontalNumbersLength * cellSize,
          originY: puzzle.settings.verticalNumbersLength * cellSize,
          cellSize,
          columns: puzzle.settings.width,
          rows: puzzle.settings.height,
          trailingColumns: 1,
          trailingRows: 1,
        }
      },
      selectedColor: (): CellIndex => this.session.selectedColor,
      isEnabled: (): boolean => !this.session.requireModel().isFrozen && !this.wasValid,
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
    this.attachA11y(canvas, puzzle)
    this.attachKeyboard(renderer, puzzle)
    this.palette = ColorPalette.create(this.container, canvas, puzzle.colors, (index): void =>
      this.selectColor(index),
    )
    this.palette?.refresh(this.session.selectedColor)
    this.zoomControls = new ZoomControls(this.container, canvas, {
      onZoomIn: (): void => this.setZoom(this.session.zoom * ZOOM_STEP),
      onZoomOut: (): void => this.setZoom(this.session.zoom / ZOOM_STEP),
      onZoomReset: (): void => this.setZoom(1),
    })
    this.zoomControls.refresh(this.session.zoom)
  }

  /**
   * Wires keyboard input (Task 6.2): arrows move the cell focus
   * (highlight, calculated values and focus ring follow), holding
   * Space/Enter paints and holding X marks — preview while held,
   * arrows extend it, release commits through the same gesture
   * path as a pointer drag — C / Shift+C cycles the color,
   * Ctrl+Z undoes
   * and Ctrl+Shift+Z / Ctrl+Y redoes. Keys only act while focus
   * is inside this instance's container.
   */
  private attachKeyboard(renderer: NonogramRenderer, puzzle: PuzzleJson): void {
    const canvas = renderer.getCanvas()
    if (canvas === null) {
      return
    }
    const keyboard = new KeyboardHandler({
      dimensions: (): { columns: number; rows: number } => ({
        columns: puzzle.settings.width,
        rows: puzzle.settings.height,
      }),
      isEnabled: (): boolean => !this.session.requireModel().isFrozen && !this.wasValid,
      onFocusChange: (cell): void => {
        renderer.setHighlight(cell)
        renderer.setKeyboardFocus(cell)
        this.announceCell(cell)
      },
      onGestureStart: (kind, cell): boolean => this.startKeyboardGesture(kind, cell),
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
   * Starts a held keyboard paint/mark gesture: the preview shows
   * exactly as with the mouse button held, and only the key
   * release commits (Task 6.2 usability follow-up). Returns
   * false mid-pointer-drag or on a frozen/solved board, so the
   * key owns no gesture.
   */
  private startKeyboardGesture(kind: 'paint' | 'mark', cell: { i: number; j: number }): boolean {
    if (this.gesture !== null) {
      return false
    }
    this.applyLocalCommand({ kind, cell, color: this.session.selectedColor })
    if (this.gesture === null) {
      return false
    }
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

  /** Detaches pointer/keyboard input and removes palette/zoom controls. */
  private detachInput(): void {
    this.pointerHandler?.detach()
    this.pointerHandler = null
    this.keyboardHandler?.detach()
    this.keyboardHandler = null
    this.palette?.destroy()
    this.palette = null
    this.zoomControls?.destroy()
    this.zoomControls = null
    this.ariaLayer?.destroy()
    this.ariaLayer = null
    this.clueFallback?.destroy()
    this.clueFallback = null
  }

  /**
   * Attaches the ARIA layer (Task 6.3): the canvas is labeled as
   * an application, keyboard focus and progress are announced
   * through live regions, and the clues are mirrored as text
   * lists next to the board. No node per cell — two live regions
   * plus one list item per row/column.
   */
  private attachA11y(canvas: HTMLCanvasElement, puzzle: PuzzleJson): void {
    const layer = new AriaLayer(
      this.container,
      canvas,
      boardLabel('nonogram', puzzle.settings.width, puzzle.settings.height),
    )
    this.ariaLayer = layer
    this.clueFallback = new ClueFallback(this.container, layer.fallbackId)
    this.clueFallback.update(puzzle.horizontalNumbers, puzzle.verticalNumbers, puzzle.colors)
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

  /** Announces solve progress after a committed local gesture. */
  private announceProgress(): void {
    if (this.ariaLayer === null || this.wasValid) {
      return
    }
    const model = this.session.requireModel()
    let correctCells = 0
    let solutionCells = 0
    let completeRows = 0
    let completeColumns = 0
    for (let j = 0; j < model.height; j++) {
      let rowComplete = true
      for (let i = 0; i < model.width; i++) {
        const solution = model.getSolutionCell({ i, j })
        if (solution !== 0) {
          solutionCells += 1
          if (model.getCell({ i, j }) === solution) {
            correctCells += 1
          }
        }
        if (model.getCell({ i, j }) !== solution) {
          rowComplete = false
        }
      }
      if (rowComplete) {
        completeRows += 1
      }
    }
    for (let i = 0; i < model.width; i++) {
      let columnComplete = true
      for (let j = 0; j < model.height; j++) {
        if (model.getCell({ i, j }) !== model.getSolutionCell({ i, j })) {
          columnComplete = false
          break
        }
      }
      if (columnComplete) {
        completeColumns += 1
      }
    }
    this.ariaLayer.announce(
      progressLabel({
        correctCells,
        solutionCells,
        completeRows,
        totalRows: model.height,
        completeColumns,
        totalColumns: model.width,
      }),
    )
  }

  /** Selects a palette color by index (1 is the first paintable color). */
  private selectColor(index: number, announce = false): void {
    const puzzle = this.puzzle
    if (puzzle === null || index < 1 || index >= puzzle.colors.length) {
      return
    }
    this.session.selectedColor = toCellIndex(index, puzzle.colors.length)
    this.session.markMode = false
    this.palette?.refresh(this.session.selectedColor)
    this.refreshCursor()
    if (announce) {
      this.ariaLayer?.announce(`Color ${colorName(puzzle.colors[index] ?? '', index)} selected.`)
    }
  }

  /**
   * Applies the board cursor for the selected color: the host's
   * custom cursor when given, else the v1 pencil filled with the
   * selected color (Task 4.5).
   */
  private refreshCursor(): void {
    const puzzle = this.puzzle
    if (this.renderer === null || puzzle === null) {
      return
    }
    const selected = puzzle.colors[this.session.selectedColor] ?? '#000000'
    this.renderer.setCursor(resolveBoardCursor(this.cursor, selected))
  }

  /** Cycles the selected paint color (`C` / `Shift+C` and middle button). */
  private cycleSelectedColor(direction: 1 | -1): void {
    const puzzle = this.puzzle
    if (puzzle === null || puzzle.colors.length <= 2) {
      return
    }
    const paintable = puzzle.colors.length - 1
    const current = this.session.selectedColor - 1
    const next = (current + direction + paintable) % paintable
    this.selectColor(next + 1, true)
  }

  /**
   * Applies one translated pointer command to the current drag
   * preview (created on the first command of a drag). The model is
   * not changed until release (Task 4.5). Frozen or already-solved
   * boards ignore painting input, as in v1.
   */
  private applyLocalCommand(command: InputCommand): void {
    const model = this.session.requireModel()
    if (model.isFrozen || this.wasValid) {
      return
    }
    this.gesture ??= new LocalGesture()
    this.gesture.apply(command, model)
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

  /** Redraws full row/column bands, clue lines included. */
  private drawBands(rows: readonly number[], columns: readonly number[]): void {
    const puzzle = this.puzzle
    if (puzzle === null) {
      return
    }
    const offsetColumns = puzzle.settings.horizontalNumbersLength
    const offsetRows = puzzle.settings.verticalNumbersLength
    for (const j of rows) {
      this.session.renderer.draw({
        x: -offsetColumns,
        y: j,
        width: offsetColumns + puzzle.settings.width + 1,
        height: 1,
      })
    }
    for (const i of columns) {
      this.session.renderer.draw({
        x: i,
        y: -offsetRows,
        width: 1,
        height: offsetRows + puzzle.settings.height + 1,
      })
    }
  }

  /**
   * Commits a released drag: the final preview lands on the model
   * as one history entry, then move emission and the finish check.
   * A gesture that changed both layers emits one move per layer
   * (see `LocalGesture.commit`).
   */
  private finishLocalGesture(): void {
    const gesture = this.gesture
    if (gesture === null) {
      return
    }
    if (this.session.requireModel().isFrozen || this.wasValid) {
      // Frozen (or solved) mid-gesture: discard the preview
      // instead of committing, like a canceled drag.
      this.cancelLocalGesture()
      return
    }
    this.gesture = null
    const bands = gesture.previewBands()
    const moves = gesture.commit(this.session.requireModel(), this.session.selectedColor)
    this.renderer?.setPreview([])
    if (moves.length === 0) {
      this.drawBands(bands.rows, bands.columns)
      return
    }
    this.session.recordState()
    for (const move of moves) {
      this.emitMove(move)
    }
    // Committed bands repaint so validation fade and error crosses
    // reflect the landed board, not the preview.
    this.drawBands(bands.rows, bands.columns)
    this.notifyIfFinished()
    this.announceProgress()
  }

  /**
   * Discards a canceled drag preview (`pointercancel`, lost
   * capture, detach): the model was never touched, so clearing the
   * overlay and repainting its bands restores the board.
   */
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
   * Sizes the canvas to `baseWidth * zoom` (height by aspect) and
   * redraws exactly once through `renderer.resize`. The base width
   * is the container fit width when the host page gives one, else
   * the natural v1 size; zoom 1 therefore reproduces the Task 4.2
   * fit, and zooming in grows the canvas past the container (the
   * page scrolls) instead of being absorbed by the fit.
   */
  private resizeRenderer(observedWidth?: number): void {
    const renderer = this.renderer
    const puzzle = this.puzzle
    if (renderer === null || puzzle === null) {
      return
    }
    // +1 each way: the trailing margin holding the calculated values.
    const totalColumns = puzzle.settings.horizontalNumbersLength + puzzle.settings.width + 1
    const totalRows = puzzle.settings.verticalNumbersLength + puzzle.settings.height + 1
    // The ResizeObserver reports the content box; clientWidth is
    // the fallback for the initial sizing before it first fires.
    const containerWidth = observedWidth ?? this.container.clientWidth
    if (containerWidth > 0) {
      // Fit the container, but never below the legible minimum:
      // a grid that does not fit keeps MIN_CELL_SIZE cells and
      // the wrapper scrolls (Task 6.1).
      const fitWidth = Math.max(containerWidth, totalColumns * MIN_CELL_SIZE)
      // A shrink-wrapping container reports the zoomed canvas width
      // back through the ResizeObserver; adopting it as the new
      // base would compound the zoom on every notification. The
      // minimum-width canvas echoes the same way.
      const isEcho =
        this.baseWidth > 0 &&
        Math.abs(fitWidth - this.baseWidth * this.session.zoom) < 1 &&
        Math.abs(fitWidth - this.baseWidth) >= 1
      if (!isEcho) {
        this.baseWidth = fitWidth
      }
    } else if (this.baseWidth === 0) {
      this.baseWidth = totalColumns * BASE_CELL_SIZE
    }
    const width = this.baseWidth * this.session.zoom
    const height = (width * totalRows) / totalColumns
    const dpr = typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1
    // The ResizeObserver also fires for height-only changes (the
    // zoomed canvas growing the container); skip no-op resizes so
    // zoom and container changes redraw exactly once.
    const current = renderer.getState()
    if (
      Math.abs(current.cssWidth - width) < 0.01 &&
      Math.abs(current.cssHeight - height) < 0.01 &&
      current.dpr === dpr
    ) {
      return
    }
    renderer.resize(width, height, dpr)
  }

  /** Redraws only the bands a move touches (cells plus clue lines). */
  private drawMove(move: Move): void {
    const puzzle = this.puzzle
    if (puzzle === null || move.squares.length === 0) {
      this.session.renderer.draw(null)
      return
    }
    const offsetColumns = puzzle.settings.horizontalNumbersLength
    const offsetRows = puzzle.settings.verticalNumbersLength
    const rows = new Set<number>()
    const columns = new Set<number>()
    for (const square of move.squares) {
      rows.add(square.j)
      columns.add(square.i)
    }
    for (const j of rows) {
      this.session.renderer.draw({
        x: -offsetColumns,
        y: j,
        width: offsetColumns + puzzle.settings.width + 1,
        height: 1,
      })
    }
    for (const i of columns) {
      this.session.renderer.draw({
        x: i,
        y: -offsetRows,
        width: 1,
        height: offsetRows + puzzle.settings.height + 1,
      })
    }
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
    this.drawMove(move)
    this.notifyIfFinished()
  }

  /** Reverts a move previously applied with `makeMove`. Never re-emits it. */
  undoMove(move: Move): void {
    revertMove(this.session.requireModel(), move)
    this.session.recordState()
    this.drawMove(move)
    this.notifyIfFinished()
  }

  /** Freezes interaction: the input layer ignores pointer input while frozen. */
  freeze(): void {
    this.session.requireModel().freeze()
  }

  unfreeze(): void {
    this.session.requireModel().unfreeze()
  }

  /**
   * Sets the zoom factor and redraws exactly once (Task 4.4).
   * Semantics: 1 is the base size — the container fit width when
   * the host page gives one, else the natural v1 cell size (20px).
   * The canvas CSS size scales by the factor (zooming in grows it
   * past the container; the page scrolls), composing with DPR,
   * hit-testing and pointer painting, which all derive from the
   * renderer's cell size. The factor is clamped to [0.05, 8];
   * non-positive or non-finite factors throw `RangeError`.
   */
  setZoom(factor: number): void {
    this.session.setZoom(factor)
    this.zoomControls?.refresh(this.session.zoom)
    if (this.renderer === null) {
      // DOM-free: keep the stub observable with a single redraw.
      this.session.renderer.draw(null)
      return
    }
    this.resizeRenderer()
  }

  /** Current zoom factor (1 is the base size). */
  getZoom(): number {
    return this.session.zoom
  }

  /**
   * @deprecated Use `setZoom`. Kept as a wrapper until the
   * documented removal (migration guide, Phase 7): v1 grew the
   * cell size (default 20) by `value` pixels — the examples call
   * `maximize(5)` — so the zoom factor grows by `value / 20`,
   * exactly at natural size and proportionally under container
   * fit. One canvas resize and redraw, never the v1 O(grid)
   * attribute rewrite.
   */
  maximize(value: number): void {
    this.setZoom(this.session.zoom + (value || 1) / BASE_CELL_SIZE)
  }

  /**
   * @deprecated Use `setZoom`. Mirror of `maximize`: the zoom
   * factor shrinks by `value / 20`, never below the v1 minimum
   * cell size of 1 (factor 0.05); a step that would cross it is
   * ignored, as in v1.
   */
  minimize(value: number): void {
    const next = this.session.zoom - (value || 1) / BASE_CELL_SIZE
    if (next >= 0.05) {
      this.setZoom(next)
    }
  }

  /**
   * Releases pointer input, the palette, the renderer and the
   * composed core. The instance cannot be reused.
   */
  destroy(): void {
    this.detachInput()
    this.gesture = null
    this.session.destroy()
    this.renderer = null
    this.puzzle = null
  }

  /**
   * Reports a locally originated move: `onMove` callback plus the
   * `receiveMove` CustomEvent on the container, same payload.
   * Called by the pointer input wiring when a local drag ends,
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
      this.ariaLayer?.announce('Puzzle complete. Well done!', 'assertive')
    }
    this.wasValid = valid
  }
}
