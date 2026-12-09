// Tests for the concrete Pointer Events handler (Tasks 4.3 and
// 4.5) against a fake canvas: listener lifecycle, animation-frame
// batching, drag preview endpoints (including backtracking), touch
// tap/drag/long-press timing, middle-button and `C`-key color
// cycling, and gesture cancellation. Real-browser behavior is
// covered by E2E tests.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { toCellIndex } from '../../src/core/parse.js'
import type { CellPosition } from '../../src/core/types.js'
import type { InputCommand } from '../../src/input/pointer.js'
import { PointerHandler } from '../../src/input/pointer-handler.js'

// A 4x3 grid of 10px cells after a 30px/20px clue area, matching
// tests/input/pointer.test.ts. Canvas CSS size is 70x50.
const GEOMETRY = { originX: 30, originY: 20, cellSize: 10, columns: 4, rows: 3 }

class FakeCanvas extends EventTarget {
  readonly style = { touchAction: '' }
  tabIndex = -1
  readonly captured: number[] = []
  readonly released: number[] = []
  focused = false
  private readonly capturedIds = new Set<number>()

  getBoundingClientRect(): { left: number; top: number; width: number; height: number } {
    return { left: 0, top: 0, width: 70, height: 50 }
  }

  setPointerCapture(pointerId: number): void {
    this.captured.push(pointerId)
    this.capturedIds.add(pointerId)
  }

  hasPointerCapture(pointerId: number): boolean {
    return this.capturedIds.has(pointerId)
  }

  releasePointerCapture(pointerId: number): void {
    this.released.push(pointerId)
    this.capturedIds.delete(pointerId)
  }

  focus(): void {
    this.focused = true
  }
}

interface PointerInit {
  pointerId?: number
  pointerType?: string
  button?: number
  buttons?: number
  isPrimary?: boolean
  ctrlKey?: boolean
}

function pointerEvent(type: string, x: number, y: number, init: PointerInit = {}): Event {
  const event = new Event(type, { cancelable: true })
  Object.assign(event, {
    clientX: x,
    clientY: y,
    pointerId: init.pointerId ?? 1,
    pointerType: init.pointerType ?? 'mouse',
    button: init.button ?? 0,
    buttons: init.buttons ?? 0,
    isPrimary: init.isPrimary ?? true,
    ctrlKey: init.ctrlKey ?? false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
  })
  return event
}

/** Center of cell (i, j) in canvas coordinates. */
function center(i: number, j: number): { x: number; y: number } {
  return { x: 30 + (i + 0.5) * 10, y: 20 + (j + 0.5) * 10 }
}

interface Harness {
  canvas: FakeCanvas
  handler: PointerHandler
  commands: InputCommand[]
  hovers: (CellPosition | null)[]
  cycles: number[]
  batchEnds: () => number
  gestureEnds: () => number
  gestureCancels: () => number
  runFrame: () => void
  pendingFrames: () => number
}

function setup(enabled = true, allowMark = true): Harness {
  const canvas = new FakeCanvas()
  const commands: InputCommand[] = []
  const hovers: (CellPosition | null)[] = []
  const cycles: number[] = []
  let batchEnds = 0
  let gestureEnds = 0
  let gestureCancels = 0
  let nextFrameId = 1
  const frames = new Map<number, FrameRequestCallback>()
  const handler = new PointerHandler({
    geometry: (): typeof GEOMETRY => GEOMETRY,
    selectedColor: (): ReturnType<typeof toCellIndex> => toCellIndex(1, 2),
    isEnabled: (): boolean => enabled,
    allowMark,
    onCommand: (command): void => {
      commands.push(command)
    },
    onBatchEnd: (): void => {
      batchEnds++
    },
    onGestureEnd: (): void => {
      gestureEnds++
    },
    onGestureCancel: (): void => {
      gestureCancels++
    },
    onHover: (cell): void => {
      hovers.push(cell)
    },
    onCycleColor: (direction): void => {
      cycles.push(direction)
    },
    longPressMs: 500,
    requestFrame: (callback): number => {
      const id = nextFrameId++
      frames.set(id, callback)
      return id
    },
    cancelFrame: (id): void => {
      frames.delete(id)
    },
  })
  handler.attach(canvas as unknown as HTMLCanvasElement)
  return {
    canvas,
    handler,
    commands,
    hovers,
    cycles,
    batchEnds: (): number => batchEnds,
    gestureEnds: (): number => gestureEnds,
    gestureCancels: (): number => gestureCancels,
    runFrame: (): void => {
      const pending = [...frames.values()]
      frames.clear()
      for (const callback of pending) {
        callback(0)
      }
    },
    pendingFrames: (): number => frames.size,
  }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('PointerHandler mouse input', () => {
  it('batches a drag per frame and reports preview endpoints, including backtracking', () => {
    const h = setup()
    const start = center(0, 0)
    const end = center(3, 0)
    h.canvas.dispatchEvent(pointerEvent('pointerdown', start.x, start.y, { buttons: 1 }))
    // Nothing is delivered synchronously: commands wait for the frame.
    expect(h.commands).toEqual([])
    expect(h.pendingFrames()).toBe(1)
    // One fast jump across three cells: only the endpoint is
    // reported; the facade fills the straight preview segment.
    h.canvas.dispatchEvent(pointerEvent('pointermove', end.x, end.y, { button: -1, buttons: 1 }))
    expect(h.commands).toEqual([])
    h.runFrame()
    expect(h.commands.map((command) => [command.kind, command.cell.i, command.cell.j])).toEqual([
      ['paint', 0, 0],
      ['drag', 3, 0],
    ])
    expect(h.batchEnds()).toBe(1)
    expect(h.canvas.captured).toEqual([1])

    // Backtracking is reported too, so the preview can shrink.
    const back = center(1, 0)
    h.canvas.dispatchEvent(pointerEvent('pointermove', back.x, back.y, { button: -1, buttons: 1 }))
    h.runFrame()
    expect(h.commands.at(-1)?.cell).toEqual({ i: 1, j: 0 })

    h.canvas.dispatchEvent(pointerEvent('pointerup', back.x, back.y, { buttons: 0 }))
    expect(h.gestureEnds()).toBe(1)
    expect(h.gestureCancels()).toBe(0)
    expect(h.canvas.released).toEqual([1])
  })

  it('hovering without a button reports highlight but never paints', () => {
    const h = setup()
    const cell = center(2, 1)
    h.canvas.dispatchEvent(pointerEvent('pointermove', cell.x, cell.y, { button: -1 }))
    h.runFrame()
    expect(h.commands).toEqual([])
    expect(h.hovers).toEqual([{ i: 2, j: 1 }])
    h.canvas.dispatchEvent(pointerEvent('pointerleave', 0, 0, { button: -1 }))
    h.runFrame()
    expect(h.hovers).toEqual([{ i: 2, j: 1 }, null])
    expect(h.gestureEnds()).toBe(0)
  })

  it('marks with the secondary button and suppresses the context menu', () => {
    const h = setup()
    const cell = center(1, 1)
    h.canvas.dispatchEvent(pointerEvent('pointerdown', cell.x, cell.y, { button: 2, buttons: 2 }))
    h.canvas.dispatchEvent(pointerEvent('pointerup', cell.x, cell.y, { button: 2, buttons: 0 }))
    expect(h.commands.map((command) => command.kind)).toEqual(['mark'])
    expect(h.gestureEnds()).toBe(1)
    const menu = new Event('contextmenu', { cancelable: true })
    h.canvas.dispatchEvent(menu)
    expect(menu.defaultPrevented).toBe(true)
  })

  it('allowMark false ignores secondary-button marking (editor, Task 5.1)', () => {
    const h = setup(true, false)
    const cell = center(1, 1)
    h.canvas.dispatchEvent(pointerEvent('pointerdown', cell.x, cell.y, { button: 2, buttons: 2 }))
    h.canvas.dispatchEvent(pointerEvent('pointerup', cell.x, cell.y, { button: 2, buttons: 0 }))
    h.runFrame()
    expect(h.commands).toEqual([])
    expect(h.gestureEnds()).toBe(0)
    // Primary painting still works.
    h.canvas.dispatchEvent(pointerEvent('pointerdown', cell.x, cell.y, { buttons: 1 }))
    h.canvas.dispatchEvent(pointerEvent('pointerup', cell.x, cell.y, { buttons: 0 }))
    expect(h.commands.map((command) => command.kind)).toEqual(['paint'])
    expect(h.gestureEnds()).toBe(1)
  })

  it('middle button cycles the color without painting; C key cycles too', () => {
    const h = setup()
    const cell = center(0, 0)
    const down = pointerEvent('pointerdown', cell.x, cell.y, { button: 1, buttons: 4 })
    h.canvas.dispatchEvent(down)
    h.runFrame()
    expect(h.commands).toEqual([])
    expect(h.cycles).toEqual([1])
    expect(down.defaultPrevented).toBe(true)
    // Autoscroll is suppressed on mousedown, scoped to the canvas.
    const mouseDown = new Event('mousedown', { cancelable: true })
    Object.assign(mouseDown, { button: 1 })
    h.canvas.dispatchEvent(mouseDown)
    expect(mouseDown.defaultPrevented).toBe(true)
    const key = (keyName: string, shiftKey: boolean): Event => {
      const event = new Event('keydown', { cancelable: true })
      Object.assign(event, {
        key: keyName,
        shiftKey,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
      })
      return event
    }
    h.canvas.dispatchEvent(key('c', false))
    h.canvas.dispatchEvent(key('C', true))
    h.canvas.dispatchEvent(key('x', false))
    expect(h.cycles).toEqual([1, 1, -1])
    expect(h.canvas.tabIndex).toBe(0)
    expect(h.canvas.style.touchAction).toBe('none')
  })

  it('does not paint while disabled or outside the grid', () => {
    const disabled = setup(false)
    const cell = center(0, 0)
    disabled.canvas.dispatchEvent(pointerEvent('pointerdown', cell.x, cell.y, { buttons: 1 }))
    disabled.runFrame()
    expect(disabled.commands).toEqual([])

    const h = setup()
    // Inside the clue area: no gesture starts, dragging in paints nothing.
    h.canvas.dispatchEvent(pointerEvent('pointerdown', 10, 25, { buttons: 1 }))
    h.canvas.dispatchEvent(pointerEvent('pointermove', cell.x, cell.y, { button: -1, buttons: 1 }))
    h.runFrame()
    expect(h.commands).toEqual([])
  })
})

describe('PointerHandler touch input', () => {
  it('a tap paints on release, not on contact', () => {
    vi.useFakeTimers()
    const h = setup()
    const cell = center(1, 0)
    const touch = { pointerType: 'touch', buttons: 1 }
    h.canvas.dispatchEvent(pointerEvent('pointerdown', cell.x, cell.y, touch))
    h.runFrame()
    expect(h.commands).toEqual([])
    h.canvas.dispatchEvent(
      pointerEvent('pointerup', cell.x, cell.y, { pointerType: 'touch', buttons: 0 }),
    )
    expect(h.commands.map((command) => [command.kind, command.cell.i])).toEqual([['paint', 1]])
    expect(h.gestureEnds()).toBe(1)
    // The long-press timer was canceled by the release (mem-6.4).
    vi.advanceTimersByTime(1000)
    h.runFrame()
    expect(h.commands).toHaveLength(1)
  })

  it('a touch drag paints the path and cancels the long-press', () => {
    vi.useFakeTimers()
    const h = setup()
    const start = center(0, 2)
    const end = center(2, 2)
    h.canvas.dispatchEvent(
      pointerEvent('pointerdown', start.x, start.y, { pointerType: 'touch', buttons: 1 }),
    )
    h.canvas.dispatchEvent(
      pointerEvent('pointermove', end.x, end.y, { pointerType: 'touch', button: -1, buttons: 1 }),
    )
    h.runFrame()
    expect(h.commands.map((command) => [command.kind, command.cell.i, command.cell.j])).toEqual([
      ['paint', 0, 2],
      ['drag', 2, 2],
    ])
    vi.advanceTimersByTime(1000)
    h.runFrame()
    expect(h.commands).toHaveLength(2)
    h.canvas.dispatchEvent(
      pointerEvent('pointerup', end.x, end.y, { pointerType: 'touch', buttons: 0 }),
    )
    expect(h.gestureEnds()).toBe(1)
  })

  it('a stationary long-press marks, then drags the mark', () => {
    vi.useFakeTimers()
    const h = setup()
    const start = center(0, 1)
    const end = center(1, 1)
    h.canvas.dispatchEvent(
      pointerEvent('pointerdown', start.x, start.y, { pointerType: 'touch', buttons: 1 }),
    )
    vi.advanceTimersByTime(499)
    h.runFrame()
    expect(h.commands).toEqual([])
    vi.advanceTimersByTime(1)
    h.runFrame()
    expect(h.commands.map((command) => command.kind)).toEqual(['mark'])
    h.canvas.dispatchEvent(
      pointerEvent('pointermove', end.x, end.y, { pointerType: 'touch', button: -1, buttons: 1 }),
    )
    h.canvas.dispatchEvent(
      pointerEvent('pointerup', end.x, end.y, { pointerType: 'touch', buttons: 0 }),
    )
    expect(h.commands.map((command) => [command.kind, command.cell.i])).toEqual([
      ['mark', 0],
      ['drag', 1],
    ])
    expect(h.gestureEnds()).toBe(1)
  })

  it('detach cancels a pending long-press: no mark after destroy', () => {
    vi.useFakeTimers()
    const h = setup()
    const cell = center(0, 0)
    h.canvas.dispatchEvent(
      pointerEvent('pointerdown', cell.x, cell.y, { pointerType: 'touch', buttons: 1 }),
    )
    h.handler.detach()
    vi.advanceTimersByTime(1000)
    h.runFrame()
    expect(h.commands).toEqual([])
    expect(h.gestureEnds()).toBe(0)
    // Listeners are gone and canvas properties are restored.
    h.canvas.dispatchEvent(pointerEvent('pointerdown', cell.x, cell.y, { buttons: 1 }))
    h.runFrame()
    expect(h.commands).toEqual([])
    expect(h.canvas.style.touchAction).toBe('')
    expect(h.canvas.tabIndex).toBe(-1)
  })

  it('pointerleave and pointercancel cancel the long-press timer', () => {
    vi.useFakeTimers()
    const h = setup()
    const cell = center(0, 0)
    h.canvas.dispatchEvent(
      pointerEvent('pointerdown', cell.x, cell.y, { pointerType: 'touch', buttons: 1 }),
    )
    h.canvas.dispatchEvent(
      pointerEvent('pointerleave', cell.x, cell.y, {
        pointerType: 'touch',
        button: -1,
        buttons: 1,
      }),
    )
    vi.advanceTimersByTime(1000)
    h.runFrame()
    expect(h.commands).toEqual([])

    h.canvas.dispatchEvent(
      pointerEvent('pointerdown', cell.x, cell.y, { pointerType: 'touch', buttons: 1 }),
    )
    h.canvas.dispatchEvent(
      pointerEvent('pointercancel', cell.x, cell.y, { pointerType: 'touch', buttons: 0 }),
    )
    vi.advanceTimersByTime(1000)
    h.runFrame()
    expect(h.commands).toEqual([])
    expect(h.gestureEnds()).toBe(0)
  })
})

describe('PointerHandler lifecycle', () => {
  it('detach drops queued commands and re-attach works with a fresh controller', () => {
    const h = setup()
    const cell = center(0, 0)
    h.canvas.dispatchEvent(pointerEvent('pointerdown', cell.x, cell.y, { buttons: 1 }))
    h.handler.detach()
    h.runFrame()
    expect(h.commands).toEqual([])
    expect(h.pendingFrames()).toBe(0)

    h.handler.attach(h.canvas as unknown as HTMLCanvasElement)
    h.canvas.dispatchEvent(pointerEvent('pointerdown', cell.x, cell.y, { buttons: 1 }))
    h.canvas.dispatchEvent(pointerEvent('pointerup', cell.x, cell.y, { buttons: 0 }))
    expect(h.commands.map((command) => command.kind)).toEqual(['paint'])
    expect(h.gestureEnds()).toBe(1)
    // Detach is idempotent.
    h.handler.detach()
    h.handler.detach()
  })

  it('pointercancel discards an active drag preview instead of committing', () => {
    const h = setup()
    const start = center(0, 0)
    const end = center(1, 0)
    h.canvas.dispatchEvent(pointerEvent('pointerdown', start.x, start.y, { buttons: 1 }))
    h.canvas.dispatchEvent(pointerEvent('pointermove', end.x, end.y, { button: -1, buttons: 1 }))
    h.runFrame()
    expect(h.commands.map((command) => command.cell.i)).toEqual([0, 1])
    h.canvas.dispatchEvent(pointerEvent('pointercancel', end.x, end.y, { buttons: 0 }))
    expect(h.gestureEnds()).toBe(0)
    expect(h.gestureCancels()).toBe(1)
  })

  it('detach mid-drag cancels the preview', () => {
    const h = setup()
    const cell = center(0, 0)
    h.canvas.dispatchEvent(pointerEvent('pointerdown', cell.x, cell.y, { buttons: 1 }))
    h.runFrame()
    h.handler.detach()
    expect(h.gestureEnds()).toBe(0)
    expect(h.gestureCancels()).toBe(1)
  })
})
