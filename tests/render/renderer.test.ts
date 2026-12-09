// Type and contract tests for the Renderer interface (Task 3.2).
//
// The real check is partly compilation: a mock that implements
// `Renderer` must be accepted wherever the contract is consumed, and
// the `CellPosition` returned by `hitTest` must be directly usable by
// the core model. The mock is consumed here, outside `src/core/`,
// because the dependency direction is one-way: renderers import core
// types, while the core never imports `src/render/`.
import { describe, expect, it } from 'vitest'
import { createModel } from '../../src/core/model.js'
import type { PuzzleModel } from '../../src/core/model.js'
import { toCellIndex } from '../../src/core/parse.js'
import type { CellPosition, PuzzleJson } from '../../src/core/types.js'
import type { DirtyRegion, Renderer } from '../../src/render/renderer.js'

class RecordingRenderer implements Renderer {
  readonly draws: Array<DirtyRegion | null> = []
  readonly resizes: Array<{ width: number; height: number; dpr: number }> = []
  readonly cursors: string[] = []
  destroyed = false
  private readonly columns: number
  private readonly rows: number
  private readonly cellSize: number

  constructor(columns: number, rows: number, cellSize: number) {
    this.columns = columns
    this.rows = rows
    this.cellSize = cellSize
  }

  draw(dirty: DirtyRegion | null): void {
    this.draws.push(dirty)
  }

  resize(width: number, height: number, dpr: number): void {
    this.resizes.push({ width, height, dpr })
  }

  hitTest(x: number, y: number): CellPosition | null {
    const i = Math.floor(x / this.cellSize)
    const j = Math.floor(y / this.cellSize)
    if (i < 0 || j < 0 || i >= this.columns || j >= this.rows) {
      return null
    }
    return { i, j }
  }

  setCursor(cursor: string): void {
    this.cursors.push(cursor)
  }

  destroy(): void {
    this.destroyed = true
  }
}

function acceptRenderer(renderer: Renderer): Renderer {
  return renderer
}

function createTestModel(): PuzzleModel {
  const puzzle: PuzzleJson = {
    colors: ['#ffffff', '#000000'],
    settings: {
      width: 2,
      height: 2,
      gridLength: 10,
      horizontalNumbersLength: 1,
      verticalNumbersLength: 1,
    },
    points: [
      [0, 1],
      [1, 0],
    ],
    horizontalNumbers: [[], [{ number: 1, color: toCellIndex(1, 2) }]],
    verticalNumbers: [[], [{ number: 1, color: toCellIndex(1, 2) }]],
  }
  return createModel(puzzle)
}

describe('Renderer interface', () => {
  it('accepts a mock renderer through the Renderer contract', () => {
    const mock = new RecordingRenderer(2, 2, 10)
    const renderer = acceptRenderer(mock)
    const dirty: DirtyRegion = { x: 1, y: 0, width: 1, height: 2 }

    renderer.resize(200, 100, 2)
    renderer.draw(null)
    renderer.draw(dirty)
    renderer.setCursor('pointer')
    renderer.destroy()

    expect(mock.resizes).toEqual([{ width: 200, height: 100, dpr: 2 }])
    expect(mock.draws).toEqual([null, dirty])
    expect(mock.cursors).toEqual(['pointer'])
    expect(mock.destroyed).toBe(true)
  })

  it('returns hit-test positions the core model accepts, and null outside the grid', () => {
    const model = createTestModel()
    const renderer: Renderer = new RecordingRenderer(model.width, model.height, 10)

    const position = renderer.hitTest(15, 5)
    expect(position).toEqual({ i: 1, j: 0 })
    if (position !== null) {
      model.paint(position, toCellIndex(1, model.colors.length))
    }
    expect(model.getCell({ i: 1, j: 0 })).toBe(1)
    expect(renderer.hitTest(20, 5)).toBeNull()
    expect(renderer.hitTest(-1, 5)).toBeNull()
  })

  it('rejects an incomplete renderer at compile time', () => {
    // @ts-expect-error A renderer without destroy() does not satisfy the contract.
    const incompleteRenderer: Renderer = {
      draw: (): void => undefined,
      resize: (): void => undefined,
      hitTest: (): CellPosition | null => null,
      setCursor: (): void => undefined,
    }

    expect(incompleteRenderer).toBeDefined()
  })
})
