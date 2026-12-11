// Unit tests for the CanvasRenderer base (Task 4.1).
//
// Vitest runs in Node here (no DOM), so the renderer receives a fake
// canvas whose 2D context records every call. That is enough to prove
// the contract points of this task: DPR scaling, dirty-region drawing
// that never paints outside the region, hitTest geometry and an
// idempotent destroy().
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CanvasRenderer } from '../../src/render/canvas-renderer.js'
import type { CanvasRendererOptions } from '../../src/render/canvas-renderer.js'

interface RecordedCall {
  readonly method: string
  readonly args: readonly unknown[]
}

class FakeContext {
  readonly calls: RecordedCall[] = []

  private record(method: string, args: readonly unknown[]): void {
    this.calls.push({ method, args })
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

  callsOf(method: string): RecordedCall[] {
    return this.calls.filter((call) => call.method === method)
  }
}

class FakeCanvas {
  width = 0
  height = 0
  readonly style: Record<string, string> = {}
  parentElement: unknown = null
  removed = false
  readonly context = new FakeContext()

  getContext(kind: string): FakeContext | null {
    return kind === '2d' ? this.context : null
  }

  remove(): void {
    this.removed = true
  }
}

class RecordingRenderer extends CanvasRenderer {
  readonly painted: Array<{ i: number; j: number; x: number; y: number; size: number }> = []

  constructor(options: CanvasRendererOptions) {
    super(options)
  }

  protected paintCell(
    ctx: CanvasRenderingContext2D,
    i: number,
    j: number,
    x: number,
    y: number,
    size: number
  ): void {
    this.painted.push({ i, j, x, y, size })
    ctx.fillRect(x, y, size, size)
  }
}

function makeRenderer(
  overrides: Partial<CanvasRendererOptions> = {}
): { renderer: RecordingRenderer; canvas: FakeCanvas } {
  const canvas = new FakeCanvas()
  const renderer = new RecordingRenderer({
    canvas: canvas as unknown as HTMLCanvasElement,
    columns: 10,
    rows: 8,
    ...overrides
  })
  return { renderer, canvas }
}

describe('CanvasRenderer resize and DPR', () => {
  it('sizes the backing store in physical pixels at DPR 1', () => {
    const { renderer, canvas } = makeRenderer()
    renderer.resize(200, 160, 1)
    expect(canvas.width).toBe(200)
    expect(canvas.height).toBe(160)
    expect(canvas.style.width).toBe('200px')
    expect(canvas.style.height).toBe('160px')
    expect(canvas.context.callsOf('setTransform')).toEqual([
      { method: 'setTransform', args: [1, 0, 0, 1, 0, 0] }
    ])
    expect(renderer.getState().cellSize).toBe(20)
  })

  it('scales the backing store and transform at DPR 2, keeping CSS geometry', () => {
    const { renderer, canvas } = makeRenderer()
    renderer.resize(200, 160, 2)
    expect(canvas.width).toBe(400)
    expect(canvas.height).toBe(320)
    expect(canvas.style.width).toBe('200px')
    expect(canvas.context.callsOf('setTransform')).toEqual([
      { method: 'setTransform', args: [2, 0, 0, 2, 0, 0] }
    ])
    // Cell geometry stays in CSS pixels regardless of DPR.
    expect(renderer.getState().cellSize).toBe(20)
    expect(renderer.hitTest(25, 45)).toEqual({ i: 1, j: 2 })
  })

  it('redraws exactly once per resize', () => {
    const { renderer } = makeRenderer()
    renderer.resize(200, 160, 1)
    expect(renderer.painted).toHaveLength(80)
    renderer.resize(100, 80, 1)
    expect(renderer.painted).toHaveLength(160)
    expect(renderer.getState().cellSize).toBe(10)
  })

  it('accounts for the clue offset in the cell size', () => {
    const { renderer } = makeRenderer({ offsetColumns: 2, offsetRows: 2 })
    renderer.resize(240, 200, 1)
    expect(renderer.getState().cellSize).toBe(20)
    // First board cell starts after the 2-cell clue area.
    expect(renderer.painted[0]).toEqual({ i: 0, j: 0, x: 40, y: 40, size: 20 })
  })
})

describe('CanvasRenderer dirty region', () => {
  it('draws only the cells inside the dirty region', () => {
    const { renderer, canvas } = makeRenderer()
    renderer.resize(200, 160, 1)
    renderer.painted.length = 0
    canvas.context.calls.length = 0

    renderer.draw({ x: 2, y: 3, width: 3, height: 2 })

    expect(renderer.painted).toHaveLength(6)
    for (const cell of renderer.painted) {
      expect(cell.i).toBeGreaterThanOrEqual(2)
      expect(cell.i).toBeLessThan(5)
      expect(cell.j).toBeGreaterThanOrEqual(3)
      expect(cell.j).toBeLessThan(5)
    }
    // The clip rectangle is the region converted to pixels once.
    expect(canvas.context.callsOf('rect')).toEqual([
      { method: 'rect', args: [40, 60, 60, 40] }
    ])
    expect(canvas.context.callsOf('fillRect')).toHaveLength(6)
  })

  it('clamps a dirty region that extends past the board', () => {
    const { renderer } = makeRenderer()
    renderer.resize(200, 160, 1)
    renderer.painted.length = 0
    renderer.draw({ x: 8, y: 6, width: 10, height: 10 })
    expect(renderer.painted).toHaveLength(4)
  })

  it('draws nothing for an empty or fully outside region', () => {
    const { renderer } = makeRenderer()
    renderer.resize(200, 160, 1)
    renderer.painted.length = 0
    renderer.draw({ x: 0, y: 0, width: 0, height: 0 })
    renderer.draw({ x: 50, y: 50, width: 2, height: 2 })
    expect(renderer.painted).toHaveLength(0)
  })

  it('draw(null) redraws the whole board', () => {
    const { renderer } = makeRenderer()
    renderer.resize(200, 160, 1)
    renderer.painted.length = 0
    renderer.draw(null)
    expect(renderer.painted).toHaveLength(80)
  })
})

describe('CanvasRenderer hitTest', () => {
  it('maps surface points to cells, including edges', () => {
    const { renderer } = makeRenderer()
    renderer.resize(200, 160, 1)
    expect(renderer.hitTest(0, 0)).toEqual({ i: 0, j: 0 })
    expect(renderer.hitTest(19.9, 19.9)).toEqual({ i: 0, j: 0 })
    expect(renderer.hitTest(20, 20)).toEqual({ i: 1, j: 1 })
    expect(renderer.hitTest(199.9, 159.9)).toEqual({ i: 9, j: 7 })
  })

  it('returns null outside the grid', () => {
    const { renderer } = makeRenderer()
    renderer.resize(200, 160, 1)
    expect(renderer.hitTest(-1, 10)).toBeNull()
    expect(renderer.hitTest(10, -1)).toBeNull()
    expect(renderer.hitTest(200, 10)).toBeNull()
    expect(renderer.hitTest(10, 160)).toBeNull()
  })

  it('returns null in the clue area', () => {
    const { renderer } = makeRenderer({ offsetColumns: 2, offsetRows: 1 })
    renderer.resize(240, 180, 1)
    expect(renderer.hitTest(10, 50)).toBeNull()
    expect(renderer.hitTest(50, 10)).toBeNull()
    expect(renderer.hitTest(40, 20)).toEqual({ i: 0, j: 0 })
  })

  it('returns null before the first resize', () => {
    const { renderer } = makeRenderer()
    expect(renderer.hitTest(10, 10)).toBeNull()
  })
})

describe('CanvasRenderer destroy', () => {
  it('removes the canvas and stops drawing, idempotently', () => {
    const { renderer, canvas } = makeRenderer()
    renderer.resize(200, 160, 1)
    renderer.destroy()
    expect(canvas.removed).toBe(true)
    expect(renderer.getState().destroyed).toBe(true)

    renderer.painted.length = 0
    renderer.draw(null)
    renderer.resize(100, 80, 1)
    expect(renderer.painted).toHaveLength(0)
    expect(renderer.hitTest(10, 10)).toBeNull()

    expect(() => {
      renderer.destroy()
    }).not.toThrow()
  })
})

describe('CanvasRenderer cursor and debug overlay', () => {
  it('applies the cursor to its own canvas only', () => {
    const { renderer, canvas } = makeRenderer()
    renderer.setCursor('crosshair')
    expect(canvas.style.cursor).toBe('crosshair')
  })

  it('draws cell coordinates only in debug mode', () => {
    const plain = makeRenderer()
    plain.renderer.resize(200, 160, 1)
    expect(plain.canvas.context.callsOf('fillText')).toHaveLength(0)

    const debug = makeRenderer({ debug: true })
    debug.renderer.resize(200, 160, 1)
    expect(debug.canvas.context.callsOf('fillText')).toHaveLength(80)
    expect(debug.canvas.context.callsOf('fillText')[0]?.args[0]).toBe('0,0')
  })
})

describe('CanvasRenderer container observation (Task 6.1)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  class FakeResizeObserver {
    static instances: FakeResizeObserver[] = []
    disconnected = false
    observed: unknown = null

    constructor(private readonly callback: (entries: unknown[]) => void) {
      FakeResizeObserver.instances.push(this)
    }

    observe(element: unknown): void {
      this.observed = element
    }

    disconnect(): void {
      this.disconnected = true
    }

    report(width: number, height: number): void {
      this.callback([{ contentRect: { width, height } }])
    }
  }

  function fakeContainer(): {
    container: HTMLElement
    children: unknown[]
  } {
    const children: unknown[] = []
    const container = {
      clientWidth: 300,
      clientHeight: 200,
      appendChild(child: unknown): void {
        children.push(child)
      },
    }
    return { container: container as unknown as HTMLElement, children }
  }

  it('reports container sizes once per distinct size, never looping on echoes', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    FakeResizeObserver.instances = []
    const sizes: Array<{ width: number; height: number }> = []
    const { container } = fakeContainer()
    const { renderer } = makeRenderer({
      container,
      onContainerResize: (size) => sizes.push(size),
    })
    const observer = FakeResizeObserver.instances[0]
    expect(observer?.observed).toBe(container)
    observer?.report(300, 200)
    // The canvas resize changing the container box re-fires the
    // observer with the same size: dropped, no loop.
    observer?.report(300, 200)
    observer?.report(360, 240)
    expect(sizes).toEqual([
      { width: 300, height: 200 },
      { width: 360, height: 240 },
    ])
    renderer.destroy()
    expect(observer?.disconnected).toBe(true)
    observer?.report(400, 300)
    expect(sizes).toHaveLength(2)
  })

  it('resizes itself to the container box without a facade callback', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    FakeResizeObserver.instances = []
    const { container } = fakeContainer()
    const { renderer, canvas } = makeRenderer({ container })
    FakeResizeObserver.instances[0]?.report(200, 160)
    expect(canvas.style.width).toBe('200px')
    expect(renderer.getState().cellSize).toBe(20)
    renderer.destroy()
  })

  it('notifies on device pixel ratio change and re-arms the watch', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    let ratio = 1
    const queries: Array<{
      media: string
      listener: (() => void) | null
      removed: boolean
    }> = []
    vi.stubGlobal('devicePixelRatio', ratio)
    vi.stubGlobal('matchMedia', (media: string) => {
      const query = {
        media,
        listener: null as (() => void) | null,
        removed: false,
        addEventListener(_type: string, listener: () => void): void {
          query.listener = listener
        },
        removeEventListener(): void {
          query.removed = true
        },
      }
      queries.push(query)
      return query
    })
    const sizes: Array<{ width: number; height: number }> = []
    const { container } = fakeContainer()
    const { renderer } = makeRenderer({
      container,
      onContainerResize: (size) => sizes.push(size),
    })
    expect(queries[0]?.media).toBe('(resolution: 1dppx)')
    // Window dragged to a retina monitor: ratio doubles, the
    // pinned query stops matching and fires.
    ratio = 2
    vi.stubGlobal('devicePixelRatio', ratio)
    queries[0]?.listener?.()
    expect(sizes).toEqual([{ width: 300, height: 200 }])
    // The watch re-armed at the new ratio.
    expect(queries[1]?.media).toBe('(resolution: 2dppx)')
    renderer.destroy()
    expect(queries[1]?.removed).toBe(true)
  })

  it('skips an identical resize instead of redrawing', () => {
    const { renderer } = makeRenderer()
    renderer.resize(200, 160, 1)
    expect(renderer.painted).toHaveLength(80)
    renderer.resize(200, 160, 1)
    expect(renderer.painted).toHaveLength(80)
    // A DPR change at the same CSS size still redraws.
    renderer.resize(200, 160, 2)
    expect(renderer.painted).toHaveLength(160)
  })
})
