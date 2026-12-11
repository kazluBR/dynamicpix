// Tests for the pure pointer translation and the InputHandler contract
// (Task 3.3). No browser is involved: snapshots are plain objects, the
// same shape the Phase 4 Pointer Events handler will build from real
// events.
import { describe, expect, it } from 'vitest'
import { toCellIndex } from '../../src/core/parse.js'
import type { CellIndex } from '../../src/core/types.js'
import { moveActionForInputCommand, translatePointerInput } from '../../src/input/pointer.js'
import type {
  InputCommand,
  InputHandler,
  PointerInputSnapshot,
  PointerTranslationContext,
} from '../../src/input/pointer.js'

const SELECTED_COLOR: CellIndex = toCellIndex(1, 2)

// A 4x3 grid of 10px cells starting after a 30px clue area on the left
// and a 20px clue area on top.
const CONTEXT: PointerTranslationContext = {
  geometry: { originX: 30, originY: 20, cellSize: 10, columns: 4, rows: 3 },
  selectedColor: SELECTED_COLOR,
}

function snapshot(overrides: Partial<PointerInputSnapshot> = {}): PointerInputSnapshot {
  return {
    pointerType: 'mouse',
    phase: 'down',
    // Center of cell (1, 1).
    x: 45,
    y: 35,
    button: 0,
    buttons: 1,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    isPrimary: true,
    ...overrides,
  }
}

describe('translatePointerInput', () => {
  it('paints with the primary mouse button', () => {
    expect(translatePointerInput(snapshot(), CONTEXT)).toEqual({
      kind: 'paint',
      cell: { i: 1, j: 1 },
      color: SELECTED_COLOR,
    })
  })

  it('marks with the secondary mouse button', () => {
    expect(translatePointerInput(snapshot({ button: 2, buttons: 2 }), CONTEXT)).toEqual({
      kind: 'mark',
      cell: { i: 1, j: 1 },
      color: SELECTED_COLOR,
    })
  })

  it('marks with Ctrl or Meta plus the primary button', () => {
    expect(translatePointerInput(snapshot({ ctrlKey: true }), CONTEXT)?.kind).toBe('mark')
    expect(translatePointerInput(snapshot({ metaKey: true }), CONTEXT)?.kind).toBe('mark')
  })

  it('paints on touch contact and marks on touch long-press', () => {
    expect(translatePointerInput(snapshot({ pointerType: 'touch' }), CONTEXT)?.kind).toBe(
      'paint',
    )
    expect(
      translatePointerInput(snapshot({ pointerType: 'touch' }), {
        ...CONTEXT,
        longPress: true,
      })?.kind,
    ).toBe('mark')
  })

  it('paints with the pen tip, marks with the pen barrel button and unmarks with the eraser', () => {
    expect(translatePointerInput(snapshot({ pointerType: 'pen' }), CONTEXT)?.kind).toBe('paint')
    expect(
      translatePointerInput(snapshot({ pointerType: 'pen', button: 2, buttons: 2 }), CONTEXT)
        ?.kind,
    ).toBe('mark')
    expect(
      translatePointerInput(snapshot({ pointerType: 'pen', button: 5, buttons: 32 }), CONTEXT)
        ?.kind,
    ).toBe('unmark')
  })

  it('generates drag commands while dragging with a button held', () => {
    const dragging: PointerTranslationContext = { ...CONTEXT, isDragging: true }
    expect(translatePointerInput(snapshot({ phase: 'move', button: -1 }), dragging)).toEqual({
      kind: 'drag',
      cell: { i: 1, j: 1 },
      color: SELECTED_COLOR,
    })
    expect(
      translatePointerInput(
        snapshot({ pointerType: 'touch', phase: 'move', button: -1 }),
        dragging,
      )?.kind,
    ).toBe('drag')
  })

  it('ignores moves without an active drag or without a button held', () => {
    expect(translatePointerInput(snapshot({ phase: 'move', button: -1 }), CONTEXT)).toBeNull()
    expect(
      translatePointerInput(snapshot({ phase: 'move', button: -1, buttons: 0 }), {
        ...CONTEXT,
        isDragging: true,
      }),
    ).toBeNull()
  })

  it('returns null outside the grid, including the clue areas', () => {
    // In the left clue area.
    expect(translatePointerInput(snapshot({ x: 15 }), CONTEXT)).toBeNull()
    // In the top clue area.
    expect(translatePointerInput(snapshot({ y: 10 }), CONTEXT)).toBeNull()
    // Past the right and bottom edges (grid ends at x=70, y=50).
    expect(translatePointerInput(snapshot({ x: 70 }), CONTEXT)).toBeNull()
    expect(translatePointerInput(snapshot({ y: 50 }), CONTEXT)).toBeNull()
    // The last cell is still inside.
    expect(translatePointerInput(snapshot({ x: 69, y: 49 }), CONTEXT)?.cell).toEqual({
      i: 3,
      j: 2,
    })
  })

  it('ignores gesture ends, unsupported buttons and non-primary pointers', () => {
    expect(translatePointerInput(snapshot({ phase: 'up', buttons: 0 }), CONTEXT)).toBeNull()
    expect(translatePointerInput(snapshot({ phase: 'cancel', buttons: 0 }), CONTEXT)).toBeNull()
    // Middle button: color switching is palette/keyboard driven in v2.
    expect(translatePointerInput(snapshot({ button: 1, buttons: 4 }), CONTEXT)).toBeNull()
    expect(
      translatePointerInput(snapshot({ pointerType: 'touch', isPrimary: false }), CONTEXT),
    ).toBeNull()
  })

  it('rejects invalid grid geometry', () => {
    expect(() =>
      translatePointerInput(snapshot(), {
        ...CONTEXT,
        geometry: { ...CONTEXT.geometry, cellSize: 0 },
      }),
    ).toThrow(RangeError)
    expect(() =>
      translatePointerInput(snapshot(), {
        ...CONTEXT,
        geometry: { ...CONTEXT.geometry, columns: 0 },
      }),
    ).toThrow(RangeError)
  })
})

describe('moveActionForInputCommand', () => {
  it('maps paint, mark and unmark to move actions and drag to null', () => {
    const command = (kind: InputCommand['kind']): InputCommand => ({
      kind,
      cell: { i: 0, j: 0 },
      color: SELECTED_COLOR,
    })
    expect(moveActionForInputCommand(command('paint'))).toBe('PAINT')
    expect(moveActionForInputCommand(command('mark'))).toBe('MARK')
    expect(moveActionForInputCommand(command('unmark'))).toBe('UNMARK')
    expect(moveActionForInputCommand(command('drag'))).toBeNull()
  })
})

describe('InputHandler interface', () => {
  it('accepts a mock handler through the attach/detach contract', () => {
    const calls: string[] = []
    const handler: InputHandler = {
      attach: (): void => {
        calls.push('attach')
      },
      detach: (): void => {
        calls.push('detach')
      },
    }

    // No real canvas exists in this environment; the contract is about
    // the method shape, so an opaque stand-in is enough here. The
    // Phase 4 handler is exercised against a real canvas in E2E tests.
    handler.attach({} as HTMLCanvasElement)
    handler.detach()

    expect(calls).toEqual(['attach', 'detach'])
  })

  it('rejects an incomplete handler at compile time', () => {
    // @ts-expect-error A handler without detach() does not satisfy the contract.
    const incompleteHandler: InputHandler = {
      attach: (): void => undefined,
    }

    expect(incompleteHandler).toBeDefined()
  })
})
