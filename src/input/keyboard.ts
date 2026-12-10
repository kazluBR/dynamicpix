// src/input/keyboard.ts — keyboard input (Task 6.2).
//
// Lets the player play and the author edit without a pointer:
// arrow keys move a visible cell focus, holding Space/Enter
// paints and holding X marks — preview while held, commit on
// release, exactly like holding the mouse button (Task 6.2
// usability follow-up) — C / Shift+C cycles the selected color
// (moved here from
// the pointer handler, which owned it since Task 4.3), Ctrl+Z
// undoes and Ctrl+Shift+Z / Ctrl+Y redoes. The keys are documented
// in README.md and AGENTS.md.
//
// The module has the same two halves as pointer input: a pure
// translation (`translateKeyboardInput`, no DOM, unit-testable
// like Task 3.3) and a concrete handler (`KeyboardHandler`) that
// owns the listeners and the focused cell. Handlers attach to the
// instance container and only act when the event target is the
// container or its canvas, so keys never leak to or from the host
// page and buttons inside the container (palette, zoom, editor
// controls) keep their native Space/Enter activation. No global
// shortcuts, ever.
//
// Focus changes are reported through `onFocusChange`; the facade
// forwards them to the renderer (highlight, calculated values and
// the focus ring follow the cell). That callback is also the
// extension point a screen-reader layer could use to announce the
// focused cell; no such layer ships in 2.0.0 (see ADR-001).

import { assertNever } from '../core/assert.js'
import type { CellPosition } from '../core/types.js'

/** A plain, DOM-free snapshot of one keydown event. */
export interface KeyboardInputSnapshot {
  readonly key: string
  readonly ctrlKey: boolean
  readonly metaKey: boolean
  readonly altKey: boolean
  readonly shiftKey: boolean
  /** True for auto-repeat keydowns while a key is held. */
  readonly repeat: boolean
}

/** Move the cell focus by one cell in the given direction. */
export interface KeyboardMoveCommand {
  readonly kind: 'move'
  readonly di: -1 | 0 | 1
  readonly dj: -1 | 0 | 1
}

/** Start a paint (or toggle-erase) gesture at the focused cell. */
export interface KeyboardPaintCommand {
  readonly kind: 'paint'
}

/** Start a mark (or unmark) gesture at the focused cell. */
export interface KeyboardMarkCommand {
  readonly kind: 'mark'
}

/** Cycle the selected paint color. */
export interface KeyboardCycleColorCommand {
  readonly kind: 'cycleColor'
  readonly direction: 1 | -1
}

/** Undo the last committed action. */
export interface KeyboardUndoCommand {
  readonly kind: 'undo'
}

/** Redo the last undone action. */
export interface KeyboardRedoCommand {
  readonly kind: 'redo'
}

/** What one keydown asks the board to do. */
export type KeyboardCommand =
  | KeyboardMoveCommand
  | KeyboardPaintCommand
  | KeyboardMarkCommand
  | KeyboardCycleColorCommand
  | KeyboardUndoCommand
  | KeyboardRedoCommand

/**
 * Translates one keydown snapshot into a keyboard command, or
 * `null` when the key is not ours: unmapped keys, Alt combinations
 * (host/browser shortcuts) and Ctrl/Meta combinations other than
 * undo/redo pass through untouched. Holding Space, Enter or X
 * does not repeat paint/mark — auto-repeat keydowns are ignored,
 * the gesture starts on the first keydown and commits on the
 * matching keyup — while arrows and undo/redo repeat like in
 * any editor.
 */
export function translateKeyboardInput(input: KeyboardInputSnapshot): KeyboardCommand | null {
  if (input.altKey) {
    return null
  }
  if (input.ctrlKey || input.metaKey) {
    const key = input.key.toLowerCase()
    if (key === 'z') {
      return input.shiftKey ? { kind: 'redo' } : { kind: 'undo' }
    }
    if (key === 'y' && !input.shiftKey) {
      return { kind: 'redo' }
    }
    return null
  }
  switch (input.key) {
    case 'ArrowLeft':
      return { kind: 'move', di: -1, dj: 0 }
    case 'ArrowRight':
      return { kind: 'move', di: 1, dj: 0 }
    case 'ArrowUp':
      return { kind: 'move', di: 0, dj: -1 }
    case 'ArrowDown':
      return { kind: 'move', di: 0, dj: 1 }
    case ' ':
    case 'Enter':
      return input.repeat ? null : { kind: 'paint' }
    case 'x':
    case 'X':
      return input.repeat ? null : { kind: 'mark' }
    case 'c':
    case 'C':
      return input.repeat ? null : { kind: 'cycleColor', direction: input.shiftKey ? -1 : 1 }
    default:
      return null
  }
}

/** Callbacks and live state the handler needs from its facade. */
export interface KeyboardHandlerOptions {
  /** Current board dimensions in cells (the editor can resize). */
  readonly dimensions: () => { readonly columns: number; readonly rows: number }
  /**
   * Whether paint/mark input is currently accepted (not frozen,
   * not already solved). Navigation, color cycling and undo/redo
   * work either way. Defaults to true.
   */
  readonly isEnabled?: () => boolean
  /**
   * Whether the mark key applies. The editor has no mark layer,
   * so it passes false and X is ignored, like the right button.
   * Defaults to true.
   */
  readonly allowMark?: boolean
  /**
   * Reports the keyboard-focused cell, or null when keyboard
   * focus leaves the instance. The facade moves the highlight,
   * the calculated values and the focus ring with it. It is also
   * the extension point a future screen-reader layer could use
   * to announce the cell; none ships in 2.0.0 (see ADR-001).
   */
  readonly onFocusChange: (cell: CellPosition | null) => void
  /**
   * Starts a paint/mark preview gesture at the focused cell
   * through the facade's pointer gesture path. Returns false
   * when the gesture cannot start (a pointer drag is already in
   * progress, the board is frozen or solved); the key then owns
   * no gesture and its release commits nothing.
   */
  readonly onGestureStart: (kind: 'paint' | 'mark', cell: CellPosition) => boolean
  /** Moves the held gesture's preview endpoint to the focused cell. */
  readonly onGestureMove: (cell: CellPosition) => void
  /** Commits the held gesture (the owning key was released). */
  readonly onGestureEnd: () => void
  /**
   * Discards the held gesture without committing (focus left the
   * board mid-gesture, detach) — the keyboard mirror of
   * `pointercancel` / lost pointer capture.
   */
  readonly onGestureCancel: () => void
  readonly onUndo: () => void
  readonly onRedo: () => void
  /** Reports the C color-cycle key: 1 for next, -1 for previous. */
  readonly onCycleColor: (direction: 1 | -1) => void
}

/**
 * Keyboard input for one board instance (spec Phase 6, Task 6.2).
 *
 * One instance belongs to one facade instance. `attach` registers
 * listeners on the instance container (one `AbortController` per
 * attach, mem-6.3) and makes the container focusable; `detach`
 * removes every listener and restores the container properties it
 * changed. The canvas keeps its own tab stop (pointer handler),
 * so Tab reaches the board and the keys act from there.
 */
export class KeyboardHandler {
  private readonly options: KeyboardHandlerOptions
  private container: HTMLElement | null = null
  private canvas: HTMLCanvasElement | null = null
  private controller: AbortController | null = null
  private previousTabIndex: number | null = null
  private previousOutline: string | null = null
  private previousOutlineOffset: string | null = null
  /** The cell keyboard actions apply to; survives focus loss. */
  private focusCell: CellPosition = { i: 0, j: 0 }
  /** Whether the focus ring is currently shown. */
  private focusVisible = false
  /**
   * The key currently holding a paint/mark gesture, normalized
   * (`' '`, `'Enter'` or `'x'`), or null. The first key pressed
   * owns the gesture: pressing the other paint key or X while
   * one is held is ignored, and only releasing the owning key
   * commits — releasing any other key never commits twice.
   */
  private heldKey: string | null = null

  constructor(options: KeyboardHandlerOptions) {
    this.options = options
  }

  /** The cell keyboard actions currently apply to. For tests/debug. */
  getFocusCell(): CellPosition {
    return this.clampedFocusCell()
  }

  attach(container: HTMLElement, canvas: HTMLCanvasElement): void {
    if (this.container === container && this.canvas === canvas) {
      return
    }
    this.detach()
    this.container = container
    this.canvas = canvas
    this.controller = new AbortController()
    const { signal } = this.controller
    if (container.tabIndex < 0) {
      // Focusable programmatically without adding a second tab
      // stop next to the canvas; restored on detach.
      this.previousTabIndex = container.tabIndex
      container.tabIndex = -1
    }
    container.addEventListener('keydown', (event) => this.onKeyDown(event), { signal })
    container.addEventListener('keyup', (event) => this.onKeyUp(event), { signal })
    container.addEventListener('focusin', (event) => this.onFocusIn(event), { signal })
    container.addEventListener('focusout', (event) => this.onFocusOut(event), { signal })
  }

  detach(): void {
    const container = this.container
    if (container === null) {
      return
    }
    this.controller?.abort()
    this.controller = null
    this.cancelGesture()
    this.hideFocus()
    if (this.previousTabIndex !== null) {
      container.tabIndex = this.previousTabIndex
      this.previousTabIndex = null
    }
    this.container = null
    this.canvas = null
  }

  /**
   * Keeps the keyboard focus in sync with the pointer hover, so
   * the next arrow key continues from the cell under the mouse
   * instead of jumping back to a stale position. Hovering also
   * takes over the highlight, so the focus ring hides until the
   * keyboard is used again.
   */
  syncFocus(cell: CellPosition | null): void {
    if (this.heldKey !== null) {
      // A keyboard gesture is being held: hover must not move the
      // focus (and with it the next arrow) away from the preview.
      return
    }
    if (cell !== null) {
      this.focusCell = cell
    }
    if (this.focusVisible) {
      this.focusVisible = false
      this.clearContainerOutline()
    }
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (!this.isBoardTarget(event.target)) {
      // Buttons and fields inside the container keep their native
      // keyboard behavior (Space/Enter activation, typing).
      return
    }
    const command = translateKeyboardInput({
      key: event.key,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      altKey: event.altKey,
      shiftKey: event.shiftKey,
      repeat: event.repeat,
    })
    if (command === null) {
      return
    }
    // Ours: keep arrows/Space from scrolling the host page and
    // Ctrl+Z from reaching any host-page undo stack.
    event.preventDefault()
    switch (command.kind) {
      case 'move': {
        const cell = this.clampedFocusCell()
        const { columns, rows } = this.options.dimensions()
        this.focusCell = {
          i: Math.min(Math.max(cell.i + command.di, 0), Math.max(columns - 1, 0)),
          j: Math.min(Math.max(cell.j + command.dj, 0), Math.max(rows - 1, 0)),
        }
        this.showFocus()
        if (this.heldKey !== null) {
          // Arrows while holding Space/Enter/X extend the preview
          // segment from its origin, like dragging the mouse.
          this.options.onGestureMove(this.clampedFocusCell())
        }
        return
      }
      case 'paint':
      case 'mark': {
        this.showFocus()
        if (this.heldKey !== null) {
          // A gesture is already held by another key (Space held,
          // Enter or X pressed): the first key owns it.
          return
        }
        if (command.kind === 'mark' && this.options.allowMark === false) {
          return
        }
        if (this.options.isEnabled?.() === false) {
          return
        }
        if (this.options.onGestureStart(command.kind, this.clampedFocusCell())) {
          this.heldKey = normalizeGestureKey(event.key)
        }
        return
      }
      case 'cycleColor':
        if (this.heldKey === null) {
          this.options.onCycleColor(command.direction)
        }
        return
      case 'undo':
        if (this.heldKey === null) {
          this.options.onUndo()
        }
        return
      case 'redo':
        if (this.heldKey === null) {
          this.options.onRedo()
        }
        return
      default:
        assertNever(command)
    }
  }

  private onKeyUp(event: KeyboardEvent): void {
    if (!this.isBoardTarget(event.target)) {
      return
    }
    const key = normalizeGestureKey(event.key)
    if (key === null) {
      return
    }
    // Ours: keep Space release from scrolling or activating.
    event.preventDefault()
    if (key !== this.heldKey) {
      // Releasing a key that does not own the gesture (Enter
      // released while Space is held, say) commits nothing.
      return
    }
    this.heldKey = null
    this.options.onGestureEnd()
  }

  /** Discards a held gesture without committing, if any. */
  private cancelGesture(): void {
    if (this.heldKey === null) {
      return
    }
    this.heldKey = null
    this.options.onGestureCancel()
  }

  private onFocusIn(event: FocusEvent): void {
    if (!this.isBoardTarget(event.target)) {
      return
    }
    // Only keyboard focus shows the ring: a mouse click also
    // focuses the canvas, and the hover highlight already marks
    // the cell there.
    const target = event.target as HTMLElement
    if (typeof target.matches === 'function' && target.matches(':focus-visible')) {
      this.showFocus()
    }
  }

  private onFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget
    if (next !== null && this.container?.contains(next as Node) === true) {
      // Focus moved inside the instance (a palette button, say):
      // the board focus stays where it was. A held gesture still
      // cancels — its keyup would land on the button, not here,
      // so the preview could never commit.
      if (!this.isBoardTarget(next)) {
        this.cancelGesture()
      }
      return
    }
    this.cancelGesture()
    this.hideFocus()
  }

  /** Shows the focus ring and reports the focused cell. */
  private showFocus(): void {
    this.focusVisible = true
    this.showContainerOutline()
    this.options.onFocusChange(this.clampedFocusCell())
  }

  /** Hides the focus ring and clears the reported cell. */
  private hideFocus(): void {
    if (!this.focusVisible) {
      return
    }
    this.focusVisible = false
    this.clearContainerOutline()
    this.options.onFocusChange(null)
  }

  /**
   * Container-level focus indication next to the cell ring, only
   * while keyboard focus is active. Inline styles, restored on
   * hide/detach: the library imposes no global CSS (Task 6.1).
   */
  private showContainerOutline(): void {
    const container = this.container
    if (container === null || this.previousOutline !== null) {
      return
    }
    this.previousOutline = container.style.outline
    this.previousOutlineOffset = container.style.outlineOffset
    container.style.outline = '2px solid #ff00ff'
    container.style.outlineOffset = '2px'
  }

  private clearContainerOutline(): void {
    const container = this.container
    if (container === null || this.previousOutline === null) {
      return
    }
    container.style.outline = this.previousOutline
    container.style.outlineOffset = this.previousOutlineOffset ?? ''
    this.previousOutline = null
    this.previousOutlineOffset = null
  }

  /** Keys act only from the container itself or its canvas. */
  private isBoardTarget(target: EventTarget | null): boolean {
    return target === this.container || target === this.canvas
  }

  /** Focus cell clamped to the current board (editor resizes). */
  private clampedFocusCell(): CellPosition {
    const { columns, rows } = this.options.dimensions()
    return {
      i: Math.min(Math.max(this.focusCell.i, 0), Math.max(columns - 1, 0)),
      j: Math.min(Math.max(this.focusCell.j, 0), Math.max(rows - 1, 0)),
    }
  }
}

/**
 * Normalizes a gesture key for hold/release matching: Space and
 * Enter stay distinct (each owns its own gesture), X folds case
 * so releasing Shift before X still matches the press. Other
 * keys return null.
 */
function normalizeGestureKey(key: string): string | null {
  if (key === ' ' || key === 'Enter') {
    return key
  }
  if (key === 'x' || key === 'X') {
    return 'x'
  }
  return null
}
