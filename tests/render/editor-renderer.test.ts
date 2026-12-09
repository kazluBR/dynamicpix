// Unit tests for the Canvas editor renderer (Task 5.1).
//
// Vitest runs in Node here (no DOM), so the renderer receives a
// fake canvas whose 2D context records every call. That proves the
// layout contract: only the current grid is drawn (no fixed
// 125x50 pre-allocation), grid lines are thicker every grid step,
// the drag preview overrides the model, and setModel moves the
// geometry in place for a board resize.
import { describe, expect, it } from 'vitest'
import { createModel } from '../../src/core/model.js'
import { toCellIndex } from '../../src/core/parse.js'
import type { PuzzleJson } from '../../src/core/types.js'
import { EditorRenderer } from '../../src/render/editor-renderer.js'

interface RecordedCall {
  readonly method: string
  readonly args: readonly unknown[]
  readonly fillStyle: string
  readonly lineWidth: number
}

class FakeContext {
  readonly calls: RecordedCall[] = []
  fillStyle = ''
  strokeStyle = ''
  lineWidth = 1
  font = ''
  textAlign = ''
  textBaseline = ''

  private record(method: string, args: readonly unknown[]): void {
    this.calls.push({ method, args, fillStyle: this.fillStyle, lineWidth: this.lineWidth })
  }

  save(): void {
    this.record('save', [])
  }

  restore(): void {
    this.record('restore', [])
  }

  beginPath(): void {
    this.record('beginPath', [])
  }

  rect(x: number, y: number, width: number, height: number): void {
    this.record('rect', [x, y, width, height])
  }

  clip(): void {
    this.record('clip', [])
  }

  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.record('setTransform', [a, b, c, d, e, f])
  }

  fillRect(x: number, y: number, width: number, height: number): void {
    this.record('fillRect', [x, y, width, height])
  }

  fillText(text: string, x: number, y: number): void {
    this.record('fillText', [text, x, y])
  }

  moveTo(x: number, y: number): void {
    this.record('moveTo', [x, y])
  }

  lineTo(x: number, y: number): void {
    this.record('lineTo', [x, y])
  }

  stroke(): void {
    this.record('stroke', [])
  }

  measureText(text: string): { width: number } {
    return { width: text.length * 10 }
  }
}

class FakeCanvas {
  width = 0
  height = 0
  readonly style: Record<string, string> = {}
  parentElement: unknown = null
  readonly ctx = new FakeContext()
  removed = false

  getContext(): FakeContext {
    return this.ctx
  }

  remove(): void {
    this.removed = true
  }
}

function puzzle(size: number, gridLength = 5): PuzzleJson {
  const points = Array.from({ length: size }, () => new Array<number>(size).fill(0))
  return {
    colors: ['#ffffff', '#000000', '#ff0000'],
    settings: {
      width: size,
      height: size,
      gridLength,
      horizontalNumbersLength: 1,
      verticalNumbersLength: 1,
    },
    points,
    horizontalNumbers: Array.from({ length: size }, () => []),
    verticalNumbers: Array.from({ length: size }, () => []),
  }
}

function setup(size: number, gridStep = 5): { canvas: FakeCanvas; renderer: EditorRenderer } {
  const canvas = new FakeCanvas()
  const model = createModel(puzzle(size, gridStep))
  model.paint({ i: 0, j: 0 }, toCellIndex(1, 3))
  const renderer = new EditorRenderer({
    canvas: canvas as unknown as HTMLCanvasElement,
    model,
    gridStep,
  })
  renderer.resize(size * 20, size * 20, 1)
  return { canvas, renderer }
}

describe('EditorRenderer', () => {
  it('draws only the current grid, with no maximum-size pre-allocation', () => {
    const { canvas } = setup(5)
    const fills = canvas.ctx.calls.filter((call) => call.method === 'fillRect')
    // 1 backdrop + 25 cell backgrounds + 1 painted square. The v1
    // editor would have created 12,500 SVG squares for this board.
    expect(fills).toHaveLength(27)
    expect(fills.some((call) => call.fillStyle === '#000000')).toBe(true)
  })

  it('draws grid lines thicker every grid-step cells', () => {
    const { canvas } = setup(20, 5)
    const strokes = canvas.ctx.calls.filter((call) => call.method === 'stroke')
    // 21 vertical + 21 horizontal lines; every 5th (0,5,10,15,20)
    // is thick in each direction.
    expect(strokes).toHaveLength(42)
    expect(strokes.filter((call) => call.lineWidth === 2)).toHaveLength(10)
    expect(strokes.filter((call) => call.lineWidth === 1)).toHaveLength(32)
  })

  it('setGridStep moves the thick lines to the new interval', () => {
    const { canvas, renderer } = setup(20, 5)
    canvas.ctx.calls.length = 0
    renderer.setGridStep(4)
    renderer.draw(null)
    const strokes = canvas.ctx.calls.filter((call) => call.method === 'stroke')
    // 21 + 21 lines; every 4th (0,4,8,12,16,20) is thick.
    expect(strokes).toHaveLength(42)
    expect(strokes.filter((call) => call.lineWidth === 2)).toHaveLength(12)
    expect(strokes.filter((call) => call.lineWidth === 1)).toHaveLength(30)
  })

  it('preview squares override the model without changing it', () => {
    const { canvas, renderer } = setup(5)
    canvas.ctx.calls.length = 0
    renderer.setPreview([{ i: 1, j: 0, color: toCellIndex(2, 3), marked: false }])
    renderer.draw({ x: 1, y: 0, width: 1, height: 1 })
    const fills = canvas.ctx.calls.filter((call) => call.method === 'fillRect')
    expect(fills.some((call) => call.fillStyle === '#ff0000')).toBe(true)
    renderer.setPreview([])
    canvas.ctx.calls.length = 0
    renderer.draw({ x: 1, y: 0, width: 1, height: 1 })
    const cleared = canvas.ctx.calls.filter((call) => call.method === 'fillRect')
    expect(cleared.some((call) => call.fillStyle === '#ff0000')).toBe(false)
  })

  it('setModel moves the geometry in place for a board resize', () => {
    const { canvas, renderer } = setup(5)
    expect(renderer.getState().columns).toBe(5)
    expect(renderer.hitTest(110, 10)).toBeNull()
    const bigger = createModel(puzzle(20, 20))
    renderer.setModel(bigger, 20)
    renderer.resize(400, 400, 1)
    expect(renderer.getState().columns).toBe(20)
    expect(renderer.getState().rows).toBe(20)
    expect(renderer.hitTest(390, 390)).toEqual({ i: 19, j: 19 })
    // Same canvas throughout: resize never recreates the node.
    expect(renderer.getCanvas()).toBe(canvas as unknown as HTMLCanvasElement)
    expect(canvas.removed).toBe(false)
  })

  it('highlight repaints bands and destroy is idempotent', () => {
    const { canvas, renderer } = setup(5)
    renderer.setHighlight({ i: 2, j: 2 })
    expect(renderer.getHighlight()).toEqual({ i: 2, j: 2 })
    const strokes = canvas.ctx.calls.filter((call) => call.method === 'stroke')
    expect(strokes.length).toBeGreaterThan(0)
    renderer.destroy()
    renderer.destroy()
    expect(canvas.removed).toBe(true)
    expect(renderer.getCanvas()).toBeNull()
  })
})
