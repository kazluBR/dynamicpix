// Tests for keyboard input (Task 6.2): the pure key translation
// and the concrete handler against fake container/canvas elements
// (focus tracking, clamping, target scoping, lifecycle). Real
// browser behavior — completing a puzzle by keyboard — is covered
// by tests/e2e/a11y.spec.ts.
import { describe, expect, it } from 'vitest'
import type { CellPosition } from '../../src/core/types.js'
import { KeyboardHandler, translateKeyboardInput } from '../../src/input/keyboard.js'
import type { KeyboardInputSnapshot } from '../../src/input/keyboard.js'

function snapshot(overrides: Partial<KeyboardInputSnapshot> = {}): KeyboardInputSnapshot {
  return {
    key: 'ArrowRight',
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    ...overrides,
  }
}

describe('translateKeyboardInput', () => {
  it('moves with the arrow keys', () => {
    expect(translateKeyboardInput(snapshot({ key: 'ArrowLeft' }))).toEqual({
      kind: 'move',
      di: -1,
      dj: 0,
    })
    expect(translateKeyboardInput(snapshot({ key: 'ArrowRight' }))).toEqual({
      kind: 'move',
      di: 1,
      dj: 0,
    })
    expect(translateKeyboardInput(snapshot({ key: 'ArrowUp' }))).toEqual({
      kind: 'move',
      di: 0,
      dj: -1,
    })
    expect(translateKeyboardInput(snapshot({ key: 'ArrowDown' }))).toEqual({
      kind: 'move',
      di: 0,
      dj: 1,
    })
    // Holding an arrow repeats the move.
    expect(translateKeyboardInput(snapshot({ repeat: true }))?.kind).toBe('move')
  })

  it('paints with Space and Enter, marks with X', () => {
    expect(translateKeyboardInput(snapshot({ key: ' ' }))).toEqual({ kind: 'paint' })
    expect(translateKeyboardInput(snapshot({ key: 'Enter' }))).toEqual({ kind: 'paint' })
    expect(translateKeyboardInput(snapshot({ key: 'x' }))).toEqual({ kind: 'mark' })
    expect(translateKeyboardInput(snapshot({ key: 'X', shiftKey: true }))).toEqual({
      kind: 'mark',
    })
    // Holding the key does not toggle repeatedly.
    expect(translateKeyboardInput(snapshot({ key: ' ', repeat: true }))).toBeNull()
    expect(translateKeyboardInput(snapshot({ key: 'x', repeat: true }))).toBeNull()
  })

  it('cycles color with C and Shift+C', () => {
    expect(translateKeyboardInput(snapshot({ key: 'c' }))).toEqual({
      kind: 'cycleColor',
      direction: 1,
    })
    expect(translateKeyboardInput(snapshot({ key: 'C', shiftKey: true }))).toEqual({
      kind: 'cycleColor',
      direction: -1,
    })
  })

  it('undoes with Ctrl+Z and redoes with Ctrl+Shift+Z / Ctrl+Y', () => {
    expect(translateKeyboardInput(snapshot({ key: 'z', ctrlKey: true }))).toEqual({
      kind: 'undo',
    })
    expect(translateKeyboardInput(snapshot({ key: 'z', metaKey: true }))).toEqual({
      kind: 'undo',
    })
    expect(translateKeyboardInput(snapshot({ key: 'Z', ctrlKey: true, shiftKey: true }))).toEqual({
      kind: 'redo',
    })
    expect(translateKeyboardInput(snapshot({ key: 'y', ctrlKey: true }))).toEqual({
      kind: 'redo',
    })
  })

  it('passes through unmapped keys and host shortcuts', () => {
    expect(translateKeyboardInput(snapshot({ key: 'a' }))).toBeNull()
    expect(translateKeyboardInput(snapshot({ key: 'Tab' }))).toBeNull()
    expect(translateKeyboardInput(snapshot({ key: 'ArrowLeft', altKey: true }))).toBeNull()
    expect(translateKeyboardInput(snapshot({ key: 'c', ctrlKey: true }))).toBeNull()
    expect(translateKeyboardInput(snapshot({ key: 'ArrowRight', ctrlKey: true }))).toBeNull()
  })
})

class FakeElement extends EventTarget {
  readonly style = { outline: '', outlineOffset: '' }
  tabIndex = -1
  focusVisible = false
  private readonly children = new Set<object>()

  addChild(child: object): void {
    this.children.add(child)
  }

  contains(node: object): boolean {
    return node === this || this.children.has(node)
  }

  matches(selector: string): boolean {
    return selector === ':focus-visible' && this.focusVisible
  }
}

interface Harness {
  container: FakeElement
  canvas: FakeElement
  handler: KeyboardHandler
  focusChanges: (CellPosition | null)[]
  paints: CellPosition[]
  marks: CellPosition[]
  gestureMoves: CellPosition[]
  gestureEnds: () => number
  gestureCancels: () => number
  cycles: number[]
  undos: () => number
  redos: () => number
  key: (keyName: string, init?: Partial<KeyboardInputSnapshot>, target?: FakeElement) => Event
  keyUp: (keyName: string, init?: Partial<KeyboardInputSnapshot>, target?: FakeElement) => Event
}

function setup(options: { enabled?: boolean; allowMark?: boolean } = {}): Harness {
  const container = new FakeElement()
  const canvas = new FakeElement()
  container.addChild(canvas)
  const focusChanges: (CellPosition | null)[] = []
  const paints: CellPosition[] = []
  const marks: CellPosition[] = []
  const gestureMoves: CellPosition[] = []
  let gestureEnds = 0
  let gestureCancels = 0
  const cycles: number[] = []
  let undos = 0
  let redos = 0
  const handler = new KeyboardHandler({
    dimensions: (): { columns: number; rows: number } => ({ columns: 5, rows: 5 }),
    isEnabled: (): boolean => options.enabled ?? true,
    allowMark: options.allowMark ?? true,
    onFocusChange: (cell): void => {
      focusChanges.push(cell)
    },
    onGestureStart: (kind, cell): boolean => {
      if (kind === 'paint') {
        paints.push(cell)
      } else {
        marks.push(cell)
      }
      return true
    },
    onGestureMove: (cell): void => {
      gestureMoves.push(cell)
    },
    onGestureEnd: (): void => {
      gestureEnds++
    },
    onGestureCancel: (): void => {
      gestureCancels++
    },
    onUndo: (): void => {
      undos++
    },
    onRedo: (): void => {
      redos++
    },
    onCycleColor: (direction): void => {
      cycles.push(direction)
    },
  })
  handler.attach(container as unknown as HTMLElement, canvas as unknown as HTMLCanvasElement)
  const dispatchKey = (
    type: 'keydown' | 'keyup',
    keyName: string,
    init: Partial<KeyboardInputSnapshot>,
    target: FakeElement,
  ): Event => {
    const event = new Event(type, { cancelable: true })
    Object.assign(event, {
      key: keyName,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      repeat: false,
      ...init,
    })
    Object.defineProperty(event, 'target', { value: target })
    container.dispatchEvent(event)
    return event
  }
  const key = (
    keyName: string,
    init: Partial<KeyboardInputSnapshot> = {},
    target: FakeElement = canvas,
  ): Event => dispatchKey('keydown', keyName, init, target)
  const keyUp = (
    keyName: string,
    init: Partial<KeyboardInputSnapshot> = {},
    target: FakeElement = canvas,
  ): Event => dispatchKey('keyup', keyName, init, target)
  return {
    container,
    canvas,
    handler,
    focusChanges,
    paints,
    marks,
    gestureMoves,
    gestureEnds: (): number => gestureEnds,
    gestureCancels: (): number => gestureCancels,
    cycles,
    undos: (): number => undos,
    redos: (): number => redos,
    key,
    keyUp,
  }
}

describe('KeyboardHandler', () => {
  it('navigates with arrows, clamping at the board edges', () => {
    const h = setup()
    expect(h.handler.getFocusCell()).toEqual({ i: 0, j: 0 })
    const event = h.key('ArrowRight')
    expect(event.defaultPrevented).toBe(true)
    h.key('ArrowDown')
    h.key('ArrowDown')
    expect(h.handler.getFocusCell()).toEqual({ i: 1, j: 2 })
    expect(h.focusChanges).toEqual([
      { i: 1, j: 0 },
      { i: 1, j: 1 },
      { i: 1, j: 2 },
    ])
    for (let n = 0; n < 10; n++) {
      h.key('ArrowRight')
      h.key('ArrowDown')
    }
    expect(h.handler.getFocusCell()).toEqual({ i: 4, j: 4 })
    for (let n = 0; n < 10; n++) {
      h.key('ArrowLeft')
      h.key('ArrowUp')
    }
    expect(h.handler.getFocusCell()).toEqual({ i: 0, j: 0 })
  })

  it('paints, marks, cycles, undoes and redoes from the keyboard', () => {
    const h = setup()
    h.key('ArrowRight')
    h.key(' ')
    h.keyUp(' ')
    h.key('x')
    h.keyUp('x')
    h.key('c')
    h.key('C', { shiftKey: true })
    h.key('z', { ctrlKey: true })
    h.key('Z', { ctrlKey: true, shiftKey: true })
    h.key('y', { ctrlKey: true })
    expect(h.paints).toEqual([{ i: 1, j: 0 }])
    expect(h.marks).toEqual([{ i: 1, j: 0 }])
    expect(h.gestureEnds()).toBe(2)
    expect(h.cycles).toEqual([1, -1])
    expect(h.undos()).toBe(1)
    expect(h.redos()).toBe(2)
  })

  it('ignores keys from other elements inside the container', () => {
    const h = setup()
    const button = new FakeElement()
    h.container.addChild(button)
    const event = h.key(' ', {}, button)
    expect(event.defaultPrevented).toBe(false)
    h.key('ArrowRight', {}, button)
    expect(h.paints).toEqual([])
    expect(h.handler.getFocusCell()).toEqual({ i: 0, j: 0 })
  })

  it('does not paint or mark while disabled, but still navigates and undoes', () => {
    const h = setup({ enabled: false })
    h.key('ArrowRight')
    h.key(' ')
    h.key('x')
    h.key('z', { ctrlKey: true })
    expect(h.handler.getFocusCell()).toEqual({ i: 1, j: 0 })
    h.keyUp(' ')
    h.keyUp('x')
    expect(h.paints).toEqual([])
    expect(h.marks).toEqual([])
    expect(h.gestureEnds()).toBe(0)
    expect(h.undos()).toBe(1)
  })

  it('ignores the mark key when marks are not allowed (editor)', () => {
    const h = setup({ allowMark: false })
    h.key('x')
    h.keyUp('x')
    h.key(' ')
    h.keyUp(' ')
    expect(h.marks).toEqual([])
    expect(h.paints).toEqual([{ i: 0, j: 0 }])
    expect(h.gestureEnds()).toBe(1)
  })

  it('shows focus on keyboard focus-in and clears it when focus leaves', () => {
    const h = setup()
    h.key('ArrowRight')
    h.focusChanges.length = 0
    // Mouse focus (not :focus-visible) shows no ring.
    const mouseFocus = new Event('focusin')
    Object.defineProperty(mouseFocus, 'target', { value: h.canvas })
    h.container.dispatchEvent(mouseFocus)
    expect(h.focusChanges).toEqual([])
    // Keyboard focus shows the ring at the stored cell.
    h.canvas.focusVisible = true
    const keyboardFocus = new Event('focusin')
    Object.defineProperty(keyboardFocus, 'target', { value: h.canvas })
    h.container.dispatchEvent(keyboardFocus)
    expect(h.focusChanges).toEqual([{ i: 1, j: 0 }])
    expect(h.container.style.outline).toContain('solid')
    // Focus moving to a button inside the container keeps it.
    const button = new FakeElement()
    h.container.addChild(button)
    const toButton = new Event('focusout')
    Object.assign(toButton, { relatedTarget: button })
    h.container.dispatchEvent(toButton)
    expect(h.focusChanges).toEqual([{ i: 1, j: 0 }])
    // Focus leaving the instance clears it.
    const outside = new Event('focusout')
    Object.assign(outside, { relatedTarget: null })
    h.container.dispatchEvent(outside)
    expect(h.focusChanges).toEqual([{ i: 1, j: 0 }, null])
    expect(h.container.style.outline).toBe('')
  })

  it('syncs the focus cell with pointer hover without showing the ring', () => {
    const h = setup()
    h.key('ArrowRight')
    h.handler.syncFocus({ i: 3, j: 2 })
    expect(h.container.style.outline).toBe('')
    h.key('ArrowLeft')
    expect(h.handler.getFocusCell()).toEqual({ i: 2, j: 2 })
  })

  it('detach removes listeners and restores the container', () => {
    const h = setup()
    expect(h.container.tabIndex).toBe(-1)
    h.key('ArrowRight')
    h.handler.detach()
    h.key('ArrowRight')
    h.key(' ')
    expect(h.handler.getFocusCell()).toEqual({ i: 1, j: 0 })
    expect(h.paints).toEqual([])
    expect(h.container.style.outline).toBe('')
  })

  it('holds Space like the mouse button: preview extends, release commits once', () => {
    const h = setup()
    h.key(' ')
    // Auto-repeat and the other gesture keys are ignored while held.
    h.key(' ', { repeat: true })
    h.key('Enter')
    h.key('x')
    // Undo and color cycling do not fire mid-gesture either.
    h.key('z', { ctrlKey: true })
    h.key('c')
    h.key('ArrowRight')
    h.key('ArrowRight')
    h.key('ArrowLeft')
    expect(h.paints).toEqual([{ i: 0, j: 0 }])
    expect(h.marks).toEqual([])
    expect(h.gestureMoves).toEqual([
      { i: 1, j: 0 },
      { i: 2, j: 0 },
      { i: 1, j: 0 },
    ])
    expect(h.gestureEnds()).toBe(0)
    expect(h.undos()).toBe(0)
    expect(h.cycles).toEqual([])
    // Releasing a non-owning key commits nothing.
    h.keyUp('Enter')
    h.keyUp('x')
    expect(h.gestureEnds()).toBe(0)
    h.keyUp(' ')
    expect(h.gestureEnds()).toBe(1)
    // A second release does not commit twice.
    h.keyUp(' ')
    expect(h.gestureEnds()).toBe(1)
  })

  it('holds X for marking, matching release even after Shift is let go', () => {
    const h = setup()
    h.key('X', { shiftKey: true })
    h.key('ArrowDown')
    h.key(' ')
    expect(h.marks).toEqual([{ i: 0, j: 0 }])
    expect(h.paints).toEqual([])
    expect(h.gestureMoves).toEqual([{ i: 0, j: 1 }])
    h.keyUp('x')
    expect(h.gestureEnds()).toBe(1)
  })

  it('cancels a held gesture when focus leaves the board', () => {
    const h = setup()
    h.key(' ')
    h.key('ArrowRight')
    const outside = new Event('focusout')
    Object.assign(outside, { relatedTarget: null })
    h.container.dispatchEvent(outside)
    expect(h.gestureCancels()).toBe(1)
    expect(h.gestureEnds()).toBe(0)
    // The later release lands nowhere and commits nothing.
    h.keyUp(' ')
    expect(h.gestureEnds()).toBe(0)
  })

  it('cancels a held gesture on detach', () => {
    const h = setup()
    h.key('x')
    h.handler.detach()
    expect(h.gestureCancels()).toBe(1)
    expect(h.gestureEnds()).toBe(0)
  })
})
