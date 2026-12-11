// src/input/pointer.ts — pointer input contract and pure translation
// (Task 3.3).
//
// This module defines how a pointer gesture becomes a domain command
// without registering listeners or touching the DOM. The concrete
// Pointer Events handler arrives in Phase 4 (`pointer-handler.ts`): it
// will own `pointerdown` / `pointermove` / `pointerup`, pointer capture,
// long-press timing and animation-frame batching, convert each browser
// event into the plain snapshot below, and feed it to
// `translatePointerInput`.
//
// Naming decision (divergence from spec section 2.4, recorded in
// CHANGELOG.md): section 2.4 calls the attach/detach contract
// `PointerHandler` in `src/input/pointer-handler.ts`, while Task 3.3
// asks for the interface plus pure translation in `src/input/pointer.ts`.
// The contract is named `InputHandler` here because it is the generic
// attach/detach shape an input source satisfies; `PointerHandler`
// remains available as the name of the concrete Phase 4 listener class.

import { assertNever } from '../core/assert.js'
import type { CellIndex, CellPosition, MoveAction } from '../core/types.js'

/** The kind of pointing device that produced an input snapshot. */
export type PointerKind = 'mouse' | 'touch' | 'pen'

/** The phase of a pointer gesture represented by an input snapshot. */
export type PointerPhase = 'down' | 'move' | 'up' | 'cancel'

/** What the user intends to do to the cell under the pointer. */
export type InputCommandKind = 'paint' | 'mark' | 'unmark' | 'drag'

/**
 * A domain command produced from pointer input.
 *
 * `color` is the palette color selected when the gesture was
 * translated. It is meaningful for `paint`; for `mark`, `unmark` and
 * `drag` it is carried so the command shape stays uniform, mirroring
 * how a v1 mark move carried the then-selected color. A `drag` command
 * only reports the newly entered cell: the handler retains which
 * operation (paint, mark or unmark) the active drag is applying.
 */
export interface InputCommand {
  readonly kind: InputCommandKind
  readonly cell: CellPosition
  readonly color: CellIndex
}

/**
 * The attach/detach contract every input source satisfies.
 *
 * Implementations register their listeners on the given canvas in
 * `attach` and remove every listener, timer and reference they own in
 * `detach`. No implementation may use global body handlers; each
 * instance is isolated to its canvas.
 */
export interface InputHandler {
  attach(canvas: HTMLCanvasElement): void
  detach(): void
}

/**
 * A plain, DOM-free snapshot of one pointer event.
 *
 * Coordinates are CSS pixels relative to the canvas. `button` follows
 * the Pointer Events numbering (0 = primary, 1 = auxiliary/middle,
 * 2 = secondary, 5 = pen eraser) and `buttons` is the bitmask of
 * buttons currently held. Modifier flags are carried in full so the
 * translation rules below stay testable without a browser event.
 */
export interface PointerInputSnapshot {
  readonly pointerType: PointerKind
  readonly phase: PointerPhase
  readonly x: number
  readonly y: number
  readonly button: number
  readonly buttons: number
  readonly altKey: boolean
  readonly ctrlKey: boolean
  readonly metaKey: boolean
  readonly shiftKey: boolean
  readonly isPrimary: boolean
}

/**
 * Where the playable grid sits on the canvas, in CSS pixels.
 *
 * `originX` / `originY` are the top-left corner of cell (0, 0) — that
 * is, after any clue area or margin — and `cellSize` is the square
 * cell edge. The renderer owns the same geometry for drawing and
 * hit-testing; the facade passes one consistent geometry to both.
 */
export interface PointerGridGeometry {
  readonly originX: number
  readonly originY: number
  readonly cellSize: number
  readonly columns: number
  readonly rows: number
  /**
   * Margin cells right of / below the board on the same surface
   * (the calculated-values margin, Task 5.3). They are part of
   * the surface size used to undo CSS scaling, but never map to
   * a board cell. Default 0.
   */
  readonly trailingColumns?: number
  readonly trailingRows?: number
}

/** Everything besides the snapshot that translation depends on. */
export interface PointerTranslationContext {
  readonly geometry: PointerGridGeometry
  readonly selectedColor: CellIndex
  /**
   * Whether a drag started by an earlier `down` is still active.
   * A `move` only becomes a `drag` command while this is true, so
   * hovering with no button held never paints.
   */
  readonly isDragging?: boolean
  /**
   * Whether the handler's long-press timer has fired for this gesture.
   * Long-press is the touch equivalent of the secondary button and
   * translates to `mark`. Timing itself belongs to the Phase 4 handler.
   */
  readonly longPress?: boolean
}

// Pointer Events `buttons` bitmask values for the buttons this
// translation reacts to: primary, secondary and pen eraser.
const PRIMARY_BUTTON_MASK = 1
const SECONDARY_BUTTON_MASK = 2
const ERASER_BUTTON_MASK = 32
const ACTIVE_BUTTON_MASK = PRIMARY_BUTTON_MASK | SECONDARY_BUTTON_MASK | ERASER_BUTTON_MASK

function assertValidGeometry(geometry: PointerGridGeometry): void {
  const { originX, originY, cellSize, columns, rows } = geometry
  if (!Number.isFinite(originX) || !Number.isFinite(originY)) {
    throw new RangeError(`Grid origin must be finite, got (${originX}, ${originY}).`)
  }
  if (!Number.isFinite(cellSize) || cellSize <= 0) {
    throw new RangeError(`Cell size must be a positive number, got ${cellSize}.`)
  }
  if (!Number.isInteger(columns) || columns <= 0 || !Number.isInteger(rows) || rows <= 0) {
    throw new RangeError(`Grid dimensions must be positive integers, got ${columns}x${rows}.`)
  }
}

function cellAt(input: PointerInputSnapshot, geometry: PointerGridGeometry): CellPosition | null {
  if (!Number.isFinite(input.x) || !Number.isFinite(input.y)) {
    return null
  }
  const i = Math.floor((input.x - geometry.originX) / geometry.cellSize)
  const j = Math.floor((input.y - geometry.originY) / geometry.cellSize)
  if (i < 0 || j < 0 || i >= geometry.columns || j >= geometry.rows) {
    return null
  }
  return { i, j }
}

function commandKindForDown(
  input: PointerInputSnapshot,
  context: PointerTranslationContext,
): InputCommandKind | null {
  if (context.longPress === true && input.pointerType !== 'mouse') {
    return 'mark'
  }
  switch (input.button) {
    case 0:
      // Ctrl/Meta + primary is the conventional secondary-click
      // alternative on platforms without a secondary button.
      return input.ctrlKey || input.metaKey ? 'mark' : 'paint'
    case 2:
      return 'mark'
    case 5:
      return 'unmark'
    default:
      // Middle (1), back (3), forward (4) and anything else produce
      // no painting command. The middle button cycles the selected
      // color in the concrete handler (Task 4.5), never here.
      return null
  }
}

/**
 * Translates one pointer snapshot into a domain command, or `null`
 * when the snapshot should not change the board: outside the grid,
 * a non-primary pointer, an unsupported button, a hover move with no
 * active drag, or the end of a gesture (`up` / `cancel`).
 *
 * This function is pure: it reads no DOM state, keeps no state between
 * calls and always returns the same command for the same inputs.
 * Gesture state (whether a drag is active, whether long-press fired)
 * is supplied explicitly through the context by the handler.
 */
export function translatePointerInput(
  input: PointerInputSnapshot,
  context: PointerTranslationContext,
): InputCommand | null {
  assertValidGeometry(context.geometry)
  if (!input.isPrimary) {
    return null
  }

  const cell = cellAt(input, context.geometry)
  if (cell === null) {
    return null
  }

  switch (input.phase) {
    case 'down': {
      const kind = commandKindForDown(input, context)
      return kind === null ? null : { kind, cell, color: context.selectedColor }
    }
    case 'move':
      if (context.isDragging !== true || (input.buttons & ACTIVE_BUTTON_MASK) === 0) {
        return null
      }
      return { kind: 'drag', cell, color: context.selectedColor }
    case 'up':
    case 'cancel':
      return null
    default:
      return assertNever(input.phase)
  }
}

/**
 * Maps an input command to the preserved `receiveMove` action it
 * performs. A `drag` has no action of its own — it continues whichever
 * operation started the drag — so it maps to `null`.
 */
export function moveActionForInputCommand(command: InputCommand): MoveAction | null {
  switch (command.kind) {
    case 'paint':
      return 'PAINT'
    case 'mark':
      return 'MARK'
    case 'unmark':
      return 'UNMARK'
    case 'drag':
      return null
    default:
      return assertNever(command.kind)
  }
}
