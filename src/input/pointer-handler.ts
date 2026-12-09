// src/input/pointer-handler.ts — concrete Pointer Events handler
// (Task 4.3).
//
// This class owns the browser-facing half of pointer input: listeners
// on one canvas, pointer capture, gesture state (drag path, touch
// long-press), animation-frame batching and hover reporting. It does
// not decide game rules and it does not draw. Every event is first
// converted into the plain snapshot from `pointer.ts` and translated
// by the pure `translatePointerInput` from Task 3.3, so the button
// semantics exist exactly once.
//
// Color switching: the Nonogram facade renders an HTML palette for
// multi-color puzzles (the v1 palette, as buttons), this handler
// reports the `C` key (Shift+C for the previous color) through
// `onCycleColor` while the canvas is focused, and — restored in
// Task 4.5 for v1 parity — a middle-button press on the canvas
// cycles to the next color. The middle button is scoped to this
// canvas, never a global body handler as in v1, and autoscroll is
// suppressed.
//
// Batching: commands produced by pointer events are queued and
// delivered once per animation frame, followed by `onBatchEnd`, so a
// fast drag causes at most one redraw per frame (spec section 2.5).
// Commands only move the drag preview (Task 4.5); `pointerup`
// flushes synchronously before `onGestureEnd` commits it, while
// `pointercancel` discards the preview through `onGestureCancel`.

import type { CellIndex, CellPosition } from '../core/types.js'
import { translatePointerInput } from './pointer.js'
import type {
  InputCommand,
  InputHandler,
  PointerGridGeometry,
  PointerInputSnapshot,
  PointerKind,
} from './pointer.js'

/** Callbacks and live state the handler needs from its facade. */
export interface PointerHandlerOptions {
  /** Current grid geometry in renderer CSS pixels. */
  readonly geometry: () => PointerGridGeometry
  /** Palette color currently selected for painting. */
  readonly selectedColor: () => CellIndex
  /**
   * Whether painting input is currently accepted (not frozen, not
   * already solved). Hover is reported either way. Defaults to true.
   */
  readonly isEnabled?: () => boolean
  /** Receives each translated command, batched per animation frame. */
  readonly onCommand: (command: InputCommand) => void
  /** Called once after each delivered batch (the redraw point). */
  readonly onBatchEnd?: () => void
  /** Called when a painting gesture is released, after flushing. */
  readonly onGestureEnd?: () => void
  /** Called when a gesture is canceled; its preview is discarded. */
  readonly onGestureCancel?: () => void
  /** Reports the cell under the pointer for the row/column highlight. */
  readonly onHover?: (cell: CellPosition | null) => void
  /** Reports the `C` color-cycle key: 1 for next, -1 for previous. */
  readonly onCycleColor?: (direction: 1 | -1) => void
  /**
   * Whether mark/unmark commands start a gesture. The editor has no
   * mark layer (v1 editor painting was primary-button only), so it
   * passes false and right-button / long-press / Ctrl+click input
   * is ignored instead of marking. Defaults to true.
   */
  readonly allowMark?: boolean
  /** Touch long-press threshold in milliseconds. Defaults to 500. */
  readonly longPressMs?: number
  /** Animation-frame scheduler seam for tests. */
  readonly requestFrame?: (callback: FrameRequestCallback) => number
  /** Cancels a frame scheduled through `requestFrame`. */
  readonly cancelFrame?: (id: number) => void
}

const DEFAULT_LONG_PRESS_MS = 500
/** Movement (CSS pixels) that turns a pending touch into a drag. */
const TOUCH_DRAG_THRESHOLD = 10
// Pointer Events `buttons` bitmask values, mirroring pointer.ts.
const PRIMARY_BUTTON_MASK = 1
const SECONDARY_BUTTON_MASK = 2
const ERASER_BUTTON_MASK = 32

interface ActiveGesture {
  readonly pointerId: number
  readonly buttonsMask: number
  lastCell: CellPosition
}

interface PendingTouch {
  readonly pointerId: number
  readonly start: PointerInputSnapshot
  lastX: number
  lastY: number
}

/**
 * Unified mouse / touch / pen input for one canvas (spec section 2.5).
 *
 * One instance belongs to one facade instance. `detach()` removes
 * every listener (one `AbortController` per attach, mem-6.3), cancels
 * the long-press timer (mem-6.4) and any queued frame, and restores
 * the canvas properties it changed. A later `attach()` starts from a
 * fresh controller.
 */
export class PointerHandler implements InputHandler {
  private readonly options: PointerHandlerOptions
  private readonly longPressMs: number
  private canvas: HTMLCanvasElement | null = null
  private controller: AbortController | null = null
  private previousTouchAction: string | null = null
  private previousTabIndex: number | null = null
  private gesture: ActiveGesture | null = null
  private pendingTouch: PendingTouch | null = null
  private longPressTimer: ReturnType<typeof setTimeout> | null = null
  private frameId: number | null = null
  private readonly queue: InputCommand[] = []
  private hoverQueued = false
  private queuedHover: CellPosition | null = null

  constructor(options: PointerHandlerOptions) {
    this.options = options
    this.longPressMs = options.longPressMs ?? DEFAULT_LONG_PRESS_MS
    if (!Number.isFinite(this.longPressMs) || this.longPressMs <= 0) {
      throw new RangeError(`Long-press threshold must be positive, got ${this.longPressMs}.`)
    }
  }

  attach(canvas: HTMLCanvasElement): void {
    if (this.canvas === canvas) {
      return
    }
    this.detach()
    this.canvas = canvas
    this.controller = new AbortController()
    const { signal } = this.controller
    // Pointer Events must not be reinterpreted as scrolling/zooming
    // by the browser while painting, and the canvas must be focusable
    // for the color-cycle key. Both are restored on detach.
    this.previousTouchAction = canvas.style.touchAction
    canvas.style.touchAction = 'none'
    if (canvas.tabIndex < 0) {
      this.previousTabIndex = canvas.tabIndex
      canvas.tabIndex = 0
    }
    canvas.addEventListener('pointerdown', (event) => this.onPointerDown(event), { signal })
    canvas.addEventListener('pointermove', (event) => this.onPointerMove(event), { signal })
    canvas.addEventListener('pointerup', (event) => this.onPointerUp(event), { signal })
    canvas.addEventListener('pointercancel', (event) => this.onPointerCancel(event), { signal })
    canvas.addEventListener('pointerleave', (event) => this.onPointerLeave(event), { signal })
    canvas.addEventListener('lostpointercapture', (event) => this.onLostPointerCapture(event), {
      signal,
    })
    canvas.addEventListener('contextmenu', (event) => event.preventDefault(), { signal })
    // Suppress middle-button autoscroll; the color cycle itself is
    // reported from pointerdown. Scoped to this canvas only.
    canvas.addEventListener(
      'mousedown',
      (event) => {
        if (event.button === 1) {
          event.preventDefault()
        }
      },
      { signal },
    )
    canvas.addEventListener('keydown', (event) => this.onKeyDown(event), { signal })
  }

  detach(): void {
    const canvas = this.canvas
    if (canvas === null) {
      return
    }
    // One abort removes every listener registered in attach (mem-6.3).
    this.controller?.abort()
    this.controller = null
    this.cancelLongPress()
    if (this.frameId !== null) {
      this.cancelFrame(this.frameId)
      this.frameId = null
    }
    this.queue.length = 0
    this.hoverQueued = false
    this.queuedHover = null
    const hadGesture = this.gesture !== null
    this.gesture = null
    this.pendingTouch = null
    if (this.previousTouchAction !== null) {
      canvas.style.touchAction = this.previousTouchAction
      this.previousTouchAction = null
    }
    if (this.previousTabIndex !== null) {
      canvas.tabIndex = this.previousTabIndex
      this.previousTabIndex = null
    }
    this.canvas = null
    if (hadGesture) {
      // Detaching mid-drag discards the uncommitted preview.
      this.options.onGestureCancel?.()
    }
  }

  private onPointerDown(event: PointerEvent): void {
    const snapshot = this.snapshot(event, 'down')
    this.queueHover(snapshot)
    if (!event.isPrimary || this.gesture !== null || this.pendingTouch !== null) {
      return
    }
    if (event.button === 1) {
      // v1 parity (Task 4.5): middle press cycles the selected
      // color, anywhere on the canvas, without painting or marking.
      event.preventDefault()
      this.canvas?.focus({ preventScroll: true })
      this.options.onCycleColor?.(1)
      return
    }
    if (this.options.isEnabled?.() === false) {
      return
    }
    const geometry = this.options.geometry()
    if (geometry.cellSize <= 0 || this.cellAt(snapshot, geometry) === null) {
      return
    }
    if (event.button !== 0 && event.button !== 2 && event.button !== 5) {
      // Back/forward buttons never paint.
      return
    }
    event.preventDefault()
    this.canvas?.focus({ preventScroll: true })
    this.capturePointer(event.pointerId)
    if (snapshot.pointerType === 'touch') {
      // A touch is ambiguous until it lifts, moves or stays: delay
      // the command so a stationary long-press can become a mark
      // instead of painting first and converting afterwards.
      this.pendingTouch = {
        pointerId: event.pointerId,
        start: snapshot,
        lastX: snapshot.x,
        lastY: snapshot.y,
      }
      this.startLongPressTimer()
      return
    }
    this.startGesture(event.pointerId, snapshot, false)
  }

  private onPointerMove(event: PointerEvent): void {
    const snapshot = this.snapshot(event, 'move')
    this.queueHover(snapshot)
    const pending = this.pendingTouch
    if (pending !== null && event.pointerId === pending.pointerId) {
      pending.lastX = snapshot.x
      pending.lastY = snapshot.y
      const moved = Math.hypot(snapshot.x - pending.start.x, snapshot.y - pending.start.y)
      const geometry = this.options.geometry()
      const startCell = this.cellAt(pending.start, geometry)
      const currentCell = this.cellAt(snapshot, geometry)
      const crossedCell =
        startCell !== null &&
        (currentCell === null || currentCell.i !== startCell.i || currentCell.j !== startCell.j)
      if (moved >= TOUCH_DRAG_THRESHOLD || crossedCell) {
        // It is a drag, not a long-press: paint from the start cell
        // along the path to here.
        this.cancelLongPress()
        this.pendingTouch = null
        if (this.startGesture(event.pointerId, pending.start, false)) {
          this.queueDragPosition(snapshot)
        }
      }
      return
    }
    const gesture = this.gesture
    if (gesture === null || event.pointerId !== gesture.pointerId) {
      // Hover only: moving without an active drag never paints.
      return
    }
    if ((event.buttons & gesture.buttonsMask) === 0) {
      // The button was released without an up reaching us; end here
      // instead of painting with a stale gesture.
      this.finishGesture(event.pointerId)
      return
    }
    this.queueDragPosition(snapshot)
  }

  private onPointerUp(event: PointerEvent): void {
    const snapshot = this.snapshot(event, 'up')
    this.queueHover(snapshot)
    const pending = this.pendingTouch
    if (pending !== null && event.pointerId === pending.pointerId) {
      // A tap: the delayed paint command lands now.
      this.cancelLongPress()
      this.pendingTouch = null
      const moved = Math.hypot(snapshot.x - pending.start.x, snapshot.y - pending.start.y)
      if (
        this.startGesture(event.pointerId, pending.start, false) &&
        moved >= TOUCH_DRAG_THRESHOLD
      ) {
        this.queueDragPosition(snapshot)
      }
      this.finishGesture(event.pointerId)
      return
    }
    if (this.gesture !== null && event.pointerId === this.gesture.pointerId) {
      // Include the release point in the path before ending.
      this.queueDragPosition(snapshot)
      this.finishGesture(event.pointerId)
    }
  }

  private onPointerCancel(event: PointerEvent): void {
    this.cancelLongPress()
    if (this.pendingTouch?.pointerId === event.pointerId) {
      // A canceled touch never painted; nothing to commit.
      this.pendingTouch = null
      this.releasePointer(event.pointerId)
      return
    }
    if (this.gesture !== null && event.pointerId === this.gesture.pointerId) {
      // Canceled gestures discard their preview; nothing commits.
      this.cancelGesture(event.pointerId)
    }
  }

  private onPointerLeave(event: PointerEvent): void {
    // mem-6.4: leaving cancels a pending long-press. An active drag
    // keeps pointer capture and continues; only the highlight clears.
    this.cancelLongPress()
    if (this.pendingTouch?.pointerId === event.pointerId) {
      this.pendingTouch = null
    }
    this.queueHover(null)
  }

  private onLostPointerCapture(event: PointerEvent): void {
    if (this.gesture !== null && event.pointerId === this.gesture.pointerId) {
      // Capture lost without a release: discard the preview rather
      // than leaving it hanging. (After a normal up/cancel the
      // gesture is already gone, so this does not fire twice.)
      this.cancelGesture(event.pointerId)
    }
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return
    }
    if (event.key === 'c' || event.key === 'C') {
      event.preventDefault()
      this.options.onCycleColor?.(event.shiftKey ? -1 : 1)
    }
  }

  /**
   * Starts a painting gesture from a down snapshot. Returns false when
   * translation produces no command (outside the grid, unsupported
   * button), in which case no gesture is retained.
   */
  private startGesture(
    pointerId: number,
    snapshot: PointerInputSnapshot,
    longPress: boolean,
  ): boolean {
    const geometry = this.options.geometry()
    if (geometry.cellSize <= 0) {
      return false
    }
    const command = translatePointerInput(snapshot, {
      geometry,
      selectedColor: this.options.selectedColor(),
      longPress,
    })
    if (command === null) {
      return false
    }
    if (this.options.allowMark === false && command.kind !== 'paint') {
      // Editor (Task 5.1): no mark layer, so mark/unmark input
      // never starts a gesture.
      return false
    }
    this.gesture = {
      pointerId,
      buttonsMask:
        snapshot.button === 2
          ? SECONDARY_BUTTON_MASK
          : snapshot.button === 5
            ? ERASER_BUTTON_MASK
            : PRIMARY_BUTTON_MASK,
      lastCell: command.cell,
    }
    this.queueCommand(command)
    return true
  }

  /**
   * Queues a drag command for the cell currently under the pointer.
   * The facade turns origin + endpoint into the straight preview
   * segment, so revisiting cells is reported (backtracking shrinks
   * the preview) and no path interpolation is needed here: a fast
   * drag still previews every cell on the segment. Positions
   * outside the grid clamp to the nearest edge cell, so dragging
   * past the border previews to the edge and returning shrinks it.
   */
  private queueDragPosition(snapshot: PointerInputSnapshot): void {
    const gesture = this.gesture
    if (gesture === null) {
      return
    }
    const geometry = this.options.geometry()
    if (geometry.cellSize <= 0) {
      return
    }
    const maxX = geometry.originX + geometry.cellSize * geometry.columns
    const maxY = geometry.originY + geometry.cellSize * geometry.rows
    const clamped: PointerInputSnapshot = {
      ...snapshot,
      phase: 'move',
      x: Math.min(Math.max(snapshot.x, geometry.originX), maxX - 0.001),
      y: Math.min(Math.max(snapshot.y, geometry.originY), maxY - 0.001),
      button: -1,
      buttons: gesture.buttonsMask,
    }
    const command = translatePointerInput(clamped, {
      geometry,
      selectedColor: this.options.selectedColor(),
      isDragging: true,
    })
    if (command === null) {
      return
    }
    if (command.cell.i === gesture.lastCell.i && command.cell.j === gesture.lastCell.j) {
      return
    }
    gesture.lastCell = command.cell
    this.queueCommand(command)
  }

  private finishGesture(pointerId: number): void {
    if (this.gesture === null) {
      this.releasePointer(pointerId)
      return
    }
    this.gesture = null
    this.flush()
    this.releasePointer(pointerId)
    this.options.onGestureEnd?.()
  }

  private cancelGesture(pointerId: number): void {
    if (this.gesture === null) {
      this.releasePointer(pointerId)
      return
    }
    this.gesture = null
    // Queued-but-undelivered commands belong to the canceled
    // preview; dropping them keeps a canceled gesture from
    // painting after the fact.
    this.queue.length = 0
    this.releasePointer(pointerId)
    this.options.onGestureCancel?.()
  }

  private startLongPressTimer(): void {
    this.cancelLongPress()
    this.longPressTimer = setTimeout(() => {
      this.longPressTimer = null
      const pending = this.pendingTouch
      if (pending === null) {
        return
      }
      this.pendingTouch = null
      // Stationary touch held past the threshold: mark, then let the
      // same gesture drag the mark across cells.
      this.startGesture(pending.pointerId, pending.start, true)
    }, this.longPressMs)
  }

  private cancelLongPress(): void {
    if (this.longPressTimer !== null) {
      clearTimeout(this.longPressTimer)
      this.longPressTimer = null
    }
  }

  private queueCommand(command: InputCommand): void {
    this.queue.push(command)
    this.scheduleFrame()
  }

  private queueHover(snapshot: PointerInputSnapshot | null): void {
    this.hoverQueued = true
    this.queuedHover = snapshot === null ? null : this.cellAt(snapshot, this.options.geometry())
    this.scheduleFrame()
  }

  private scheduleFrame(): void {
    if (this.frameId !== null || this.canvas === null) {
      return
    }
    this.frameId = this.requestFrame(() => {
      this.frameId = null
      this.flush()
    })
  }

  /** Delivers the queued batch: hover, commands, then one batch end. */
  private flush(): void {
    if (this.frameId !== null) {
      this.cancelFrame(this.frameId)
      this.frameId = null
    }
    const hadHover = this.hoverQueued
    const hover = this.queuedHover
    this.hoverQueued = false
    this.queuedHover = null
    const commands = this.queue.splice(0, this.queue.length)
    if (hadHover) {
      this.options.onHover?.(hover)
    }
    for (const command of commands) {
      this.options.onCommand(command)
    }
    if (hadHover || commands.length > 0) {
      this.options.onBatchEnd?.()
    }
  }

  private requestFrame(callback: FrameRequestCallback): number {
    return this.options.requestFrame?.(callback) ?? requestAnimationFrame(callback)
  }

  private cancelFrame(id: number): void {
    if (this.options.cancelFrame !== undefined) {
      this.options.cancelFrame(id)
    } else {
      cancelAnimationFrame(id)
    }
  }

  private capturePointer(pointerId: number): void {
    try {
      this.canvas?.setPointerCapture(pointerId)
    } catch {
      // Capture is best-effort: an already-released pointer must not
      // break the gesture (the up/cancel handlers still end it).
    }
  }

  private releasePointer(pointerId: number): void {
    try {
      if (this.canvas?.hasPointerCapture(pointerId) === true) {
        this.canvas.releasePointerCapture(pointerId)
      }
    } catch {
      // Same best-effort reasoning as capturePointer.
    }
  }

  /** Converts a browser event into the plain snapshot pointer.ts eats. */
  private snapshot(
    event: PointerEvent,
    phase: PointerInputSnapshot['phase'],
  ): PointerInputSnapshot {
    const geometry = this.options.geometry()
    const rect = this.canvas?.getBoundingClientRect()
    // Map client coordinates into renderer CSS pixels, undoing any
    // CSS scaling the host page applied to the canvas.
    const totalWidth =
      geometry.originX + geometry.cellSize * (geometry.columns + (geometry.trailingColumns ?? 0))
    const totalHeight =
      geometry.originY + geometry.cellSize * (geometry.rows + (geometry.trailingRows ?? 0))
    const scaleX = rect !== undefined && rect.width > 0 ? totalWidth / rect.width : 1
    const scaleY = rect !== undefined && rect.height > 0 ? totalHeight / rect.height : 1
    return {
      pointerType: pointerKind(event.pointerType),
      phase,
      x: rect === undefined ? event.clientX : (event.clientX - rect.left) * scaleX,
      y: rect === undefined ? event.clientY : (event.clientY - rect.top) * scaleY,
      button: event.button,
      buttons: event.buttons,
      altKey: event.altKey,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      shiftKey: event.shiftKey,
      isPrimary: event.isPrimary,
    }
  }

  private cellAt(
    snapshot: PointerInputSnapshot,
    geometry: PointerGridGeometry,
  ): CellPosition | null {
    if (geometry.cellSize <= 0) {
      return null
    }
    const i = Math.floor((snapshot.x - geometry.originX) / geometry.cellSize)
    const j = Math.floor((snapshot.y - geometry.originY) / geometry.cellSize)
    if (i < 0 || j < 0 || i >= geometry.columns || j >= geometry.rows) {
      return null
    }
    return { i, j }
  }
}

function pointerKind(pointerType: string): PointerKind {
  return pointerType === 'touch' || pointerType === 'pen' ? pointerType : 'mouse'
}
