// Unit tests for the Canvas nonogram renderer (Task 4.2).
//
// Vitest runs in Node here (no DOM), so the renderer receives a fake
// canvas whose 2D context records every call together with the
// fillStyle/font in effect. That proves the layout contract: clue
// index 0 nearest the grid (reverse order is load-bearing), grid
// lines thicker every gridLength, validated-line clue fade, marks,
// immediate error crosses and the pointer highlight.
import { describe, expect, it } from 'vitest'
import { createModel } from '../../src/core/model.js'
import { toCellIndex } from '../../src/core/parse.js'
import type { PuzzleJson } from '../../src/core/types.js'
import { invertColor, NonogramRenderer } from '../../src/render/nonogram-renderer.js'

interface RecordedCall {
  readonly method: string
  readonly args: readonly unknown[]
  readonly fillStyle: string
  readonly strokeStyle: string
  readonly lineWidth: number
  readonly font: string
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
    this.calls.push({
      method,
      args,
      fillStyle: this.fillStyle,
      strokeStyle: this.strokeStyle,
      lineWidth: this.lineWidth,
      font: this.font,
    })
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
    // Rough serif metrics: enough to exercise the fit-to-cell logic.
    return { width: text.length * 10 }
  }

  callsOf(method: string): RecordedCall[] {
    return this.calls.filter((call) => call.method === method)
  }

  texts(): RecordedCall[] {
    return this.callsOf('fillText')
  }
}

class FakeCanvas {
  width = 0
  height = 0
  readonly style: Record<string, string> = {}
  parentElement: unknown = null
  removed = false
  readonly context = new FakeContext()
  private readonly listeners = new Map<string, Set<(event: never) => void>>()

  getContext(kind: string): FakeContext | null {
    return kind === '2d' ? this.context : null
  }

  remove(): void {
    this.removed = true
  }

  addEventListener(
    type: string,
    listener: (event: never) => void,
    options?: { signal?: AbortSignal },
  ): void {
    const set = this.listeners.get(type) ?? new Set()
    set.add(listener)
    this.listeners.set(type, set)
    options?.signal?.addEventListener('abort', () => set.delete(listener))
  }

  listenerCount(type: string): number {
    return this.listeners.get(type)?.size ?? 0
  }

  getBoundingClientRect(): { left: number; top: number; width: number; height: number } {
    return { left: 0, top: 0, width: this.width, height: this.height }
  }
}

/**
 * 3x2 puzzle, two colors. Row 0 solution: black, black, empty — its
 * horizontal clue list has two runs in reverse order (nearest the
 * grid first), which is exactly the layout under test.
 */
function puzzle(): PuzzleJson {
  const black = toCellIndex(1, 2)
  return {
    colors: ['#ffffff', '#000000'],
    settings: {
      width: 3,
      height: 2,
      gridLength: 2,
      horizontalNumbersLength: 2,
      verticalNumbersLength: 1,
    },
    points: [
      [1, 1, 0],
      [0, 1, 1],
    ],
    horizontalNumbers: [
      [
        { number: 2, color: black },
        { number: 1, color: black },
      ],
      [{ number: 2, color: black }],
    ],
    verticalNumbers: [
      [{ number: 1, color: black }],
      [{ number: 2, color: black }],
      [{ number: 1, color: black }],
    ],
  }
}

function setup(showErrorsImmediately = false): {
  canvas: FakeCanvas
  renderer: NonogramRenderer
  model: ReturnType<typeof createModel>
} {
  const data = puzzle()
  const model = createModel(data)
  const canvas = new FakeCanvas()
  const renderer = new NonogramRenderer({
    canvas: canvas as unknown as HTMLCanvasElement,
    model,
    puzzle: data,
    showErrorsImmediately,
  })
  // Total surface: (2 clues + 3 board + 1 margin) x
  // (1 clue + 2 board + 1 margin) cells at 20px.
  renderer.resize(120, 80, 1)
  return { canvas, renderer, model }
}

describe('NonogramRenderer layout', () => {
  it('draws clue index 0 nearest the grid, extending away from it', () => {
    const { canvas } = setup()
    const texts = canvas.context.texts()
    // Row 0 clues [2, 1]: "2" sits in the cell right before the grid
    // (x = 1 cell * 20 + center 10 = 30), "1" one cell further left.
    const rowClue2 = texts.find((call) => call.args[0] === '2' && call.args[2] === 30)
    expect(rowClue2?.args[1]).toBe(30)
    const rowClue1 = texts.find((call) => call.args[0] === '1' && call.args[2] === 30)
    expect(rowClue1?.args[1]).toBe(10)
    // Column 1 clue "2" above the grid: x = (2 + 1) * 20 + 10 = 70.
    const columnClue = texts.find((call) => call.args[0] === '2' && call.args[1] === 70)
    expect(columnClue?.args[2]).toBe(10)
  })

  it('colors clue squares by run color with white numbers', () => {
    const { canvas } = setup()
    const clueSquares = canvas.context
      .callsOf('fillRect')
      .filter((call) => call.args[2] === 20 && call.fillStyle === '#000000')
    expect(clueSquares.length).toBeGreaterThanOrEqual(5)
    const number = canvas.context.texts().find((call) => call.args[0] === '2')
    expect(number?.fillStyle).toBe('#ffffff')
  })

  it('draws grid lines thicker every gridLength cells', () => {
    const { canvas } = setup()
    const strokes = canvas.context.callsOf('stroke')
    const widths = new Set(strokes.map((call) => call.lineWidth))
    expect(widths).toEqual(new Set([1, 2]))
    expect(strokes.every((call) => call.strokeStyle === '#808080')).toBe(true)
  })

  it('paints a filled cell inset by 5%, as in v1', () => {
    const { canvas, renderer, model } = setup()
    model.paint({ i: 0, j: 0 }, toCellIndex(1, 2))
    canvas.context.calls.length = 0
    renderer.draw({ x: 0, y: 0, width: 1, height: 1 })
    const inset = canvas.context
      .callsOf('fillRect')
      .find((call) => call.fillStyle === '#000000' && call.args[2] === 18)
    // Board origin is (40, 20); inset is 1px at a 20px cell size.
    expect(inset?.args).toEqual([41, 21, 18, 18])
  })

  it('draws the mark bullet and, when enabled, the error cross', () => {
    const { canvas, renderer, model } = setup(true)
    model.mark({ i: 2, j: 0 })
    // Wrong color: solution at (2, 0) is empty.
    model.paint({ i: 2, j: 0 }, toCellIndex(1, 2))
    canvas.context.calls.length = 0
    renderer.draw(null)
    const bullet = canvas.context.texts().find((call) => call.args[0] === '•')
    expect(bullet?.fillStyle).toBe('#808080')
    const cross = canvas.context.texts().find((call) => call.args[0] === '✕')
    expect(cross?.fillStyle).toBe('#ffffff') // inverted black
  })

  it('does not cross errors when showErrorsImmediately is off', () => {
    const { canvas, renderer, model } = setup(false)
    model.paint({ i: 2, j: 0 }, toCellIndex(1, 2))
    canvas.context.calls.length = 0
    renderer.draw(null)
    expect(canvas.context.texts().some((call) => call.args[0] === '✕')).toBe(false)
  })

  it('fades clue squares and bolds numbers on a validated line', () => {
    const { canvas, renderer, model } = setup()
    model.solve()
    canvas.context.calls.length = 0
    renderer.draw(null)
    const fadedNumber = canvas.context
      .texts()
      .find((call) => call.args[0] === '2' && call.font.startsWith('bold'))
    expect(fadedNumber?.fillStyle).toBe('#000000')
    const clueSquare = canvas.context
      .callsOf('fillRect')
      .find((call) => call.args[0] === 20 && call.args[1] === 20 && call.args[2] === 20)
    expect(clueSquare?.fillStyle).toBe('#ffffff')
  })

  it('draws calculated values right of the row and below the column', () => {
    const { canvas, renderer, model } = setup()
    model.paint({ i: 0, j: 0 }, toCellIndex(1, 2))
    model.paint({ i: 1, j: 0 }, toCellIndex(1, 2))
    model.paint({ i: 1, j: 1 }, toCellIndex(1, 2))
    canvas.context.calls.length = 0
    renderer.setHighlight({ i: 1, j: 0 })
    expect(renderer.getCalculatedValues()).toEqual({
      horizontal: 2,
      vertical: 2,
      color: toCellIndex(1, 2),
    })
    const texts = canvas.context.texts()
    // Horizontal value in the margin right of the board:
    // x = (2 clues + 3 board + 0.5) * 20 = 110, row 0 center y = 30.
    const horizontal = texts.find((call) => call.args[1] === 110 && call.args[2] === 30)
    expect(horizontal?.args[0]).toBe('2')
    expect(horizontal?.fillStyle).toBe('#000000')
    expect(horizontal?.font).toBe('bold 20px serif')
    // Vertical value below the board: column 1 center x = 70,
    // y = (1 clue + 2 board + 0.5) * 20 = 70.
    const vertical = texts.find((call) => call.args[1] === 70 && call.args[2] === 70)
    expect(vertical?.args[0]).toBe('2')
    // Leaving the board clears the values.
    renderer.setHighlight(null)
    expect(renderer.getCalculatedValues()).toBeNull()
  })

  it('calculated values follow the drag preview and turn gray on empty cells', () => {
    const { canvas, renderer } = setup()
    renderer.setPreview([
      { i: 0, j: 1, color: toCellIndex(1, 2), marked: false },
      { i: 1, j: 1, color: toCellIndex(1, 2), marked: false },
      { i: 2, j: 1, color: toCellIndex(1, 2), marked: false },
    ])
    renderer.setHighlight({ i: 2, j: 1 })
    expect(renderer.getCalculatedValues()?.horizontal).toBe(3)
    renderer.setPreview([])
    canvas.context.calls.length = 0
    renderer.setHighlight({ i: 2, j: 0 })
    // Empty cell: gray numbers counting the empty run.
    const horizontal = canvas.context
      .texts()
      .find((call) => call.args[1] === 110 && call.args[2] === 30)
    expect(horizontal?.args[0]).toBe('3')
    expect(horizontal?.fillStyle).toBe('#808080')
  })

  it('highlight draws magenta rule lines and clears on null', () => {
    const { canvas, renderer } = setup()
    canvas.context.calls.length = 0
    renderer.setHighlight({ i: 1, j: 0 })
    expect(renderer.getHighlight()).toEqual({ i: 1, j: 0 })
    const rules = canvas.context.callsOf('stroke').filter((call) => call.strokeStyle === '#ff00ff')
    // The row and column bands each repaint the backdrop (clipped),
    // so the four rule lines are stroked once per band.
    expect(rules.length).toBe(8)
    canvas.context.calls.length = 0
    renderer.setHighlight(null)
    expect(renderer.getHighlight()).toBeNull()
    const cleared = canvas.context
      .callsOf('stroke')
      .filter((call) => call.strokeStyle === '#ff00ff')
    expect(cleared.length).toBe(0)
  })

  it('owns no pointer listeners (input is Task 4.3) and destroy removes the canvas', () => {
    const { canvas, renderer } = setup()
    // Hover/painting listeners belong to PointerHandler; the facade
    // forwards hover cells to setHighlight.
    expect(canvas.listenerCount('pointermove')).toBe(0)
    renderer.destroy()
    renderer.destroy()
    expect(canvas.listenerCount('pointermove')).toBe(0)
    expect(canvas.removed).toBe(true)
  })
})

describe('invertColor', () => {
  it('inverts hex colors like v1 and falls back to black', () => {
    expect(invertColor('#000000')).toBe('#ffffff')
    expect(invertColor('#ca3435')).toBe('#35cbca')
    expect(invertColor('#fff')).toBe('#000000')
    expect(invertColor('red')).toBe('#000000')
  })
})
