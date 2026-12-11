// bench/canvas-prototype.ts — minimal Canvas prototype (Task 2.3).
//
// DISPOSABLE PROTOTYPE — NOT the v2.0.0 renderer. Do not import this
// file from `src/` and do not build the final renderer on top of it
// without review: the final renderer is Task 2.4's decision first,
// then Phase 4, with the requirements of spec § 2.5 (DPR, Pointer
// Events, ResizeObserver, accessibility). This prototype exists only
// to answer one question with numbers: does Canvas 2D beat the v1
// SVG baseline (Task 2.2) on the same scenarios, through the same
// harness?
//
// Scope (spec Task 2.3): grid + paint + redraw by dirty region only.
// No clues, no accessibility, no Pointer Events, no DPR scaling —
// the canvas is drawn 1:1 in CSS pixels, so the numbers measure the
// draw cost, not the final renderer's feature set.
//
// How it runs: Canvas needs a real browser, so the prototype is
// measured by the browser runner (`bench/browser-bench.ts`,
// `npm run bench:canvas`), in the same Chrome for Testing as the v1
// baseline, with the same scenarios, metric definitions and timing
// constants. The measurement function below (`runCanvasScenarioInPage`)
// is self-contained on purpose — Playwright serializes it into the
// page, so it must not close over anything from Node: every value it
// needs arrives in `args`, and the prototype class is defined inside
// it. It mirrors `runScenario` (`bench/bench.ts`) step by step.
//
// State: the prototype keeps its own cell array — a `Uint8Array`
// indexed `j * width + i`, exactly mirroring the Phase 1 model's
// grid layout (`src/core/model.ts`). That is a deliberate, documented
// simplification for a disposable prototype: the model cost itself is
// already measured by the `model` driver (microseconds per move),
// and what this prototype adds on top of it is the draw cost. The
// Phase 4 renderer will drive the real model; this prototype only
// proves the Canvas side of the comparison.

import type { PuzzleJson } from '../src/core/types.js'
import type { ScenarioMetrics } from './bench.js'

/** Arguments of the page-side measurement (plain JSON, cloned into the page). */
export interface CanvasPageArgs {
  readonly puzzle: PuzzleJson
  readonly scenarioName: string
  readonly width: number
  readonly height: number
  readonly timingRuns: number
  readonly dragFrames: number
  readonly dragCellsPerFrame: number
  readonly dragMinElapsedMs: number
  readonly undoMoves: number
  readonly snapshotBytesPerCell: number
}

/** One scenario measured in the page: the harness metrics plus the zoom-step cost. */
export interface CanvasPageResult extends ScenarioMetrics {
  /** Time of one resize that actually changes the cell size by one step (full redraw). */
  readonly resizeRebuildMs: number
}

/** One scenario's cost of a real zoom step: one cell-size step, which redraws the grid. */
export interface CanvasResizeRebuild {
  readonly scenario: string
  /** Time of one resize to a container one cell-size step larger — a full redraw. */
  readonly ms: number
}

/** The environment a prototype run was measured in (reproducibility). */
export interface CanvasPrototypeEnvironment {
  readonly browser: string
  readonly browserVersion: string
  readonly measuredAt: string
  readonly command: string
}

/** The full Canvas prototype results file: harness metrics plus the zoom step. */
export interface CanvasPrototypeFile {
  readonly driver: 'canvas'
  readonly environment: CanvasPrototypeEnvironment
  readonly scenarios: readonly ScenarioMetrics[]
  readonly resizeRebuild: readonly CanvasResizeRebuild[]
}

/** One cell position, as the page-side driver receives it. */
interface CanvasCellPosition {
  readonly i: number
  readonly j: number
}

/**
 * Measures one scenario with the Canvas prototype, inside the page.
 * Self-contained on purpose: Playwright serializes this function
 * into the page, so it must not close over anything from Node — every
 * value it needs arrives in `args`, and every helper is defined
 * inside it. It mirrors `runScenario` (`bench/bench.ts`) step by
 * step: same mount median, same one-move-per-cell mean, same drag
 * frames, same resize median, same undo history. The only differences
 * are the driver operations (the prototype's grid + paint + dirty
 * redraw) and the extra `resizeRebuildMs`: one resize that actually
 * changes the cell size by one step, which the Canvas redraws fully.
 * (`restore` is not part of the measurement — `runScenario` never
 * calls it either — so the page driver does not implement it.)
 */
export function runCanvasScenarioInPage(args: CanvasPageArgs): CanvasPageResult {
  const puzzle = args.puzzle
  const width = args.width
  const height = args.height
  const cellCount = width * height
  const emptyColor = puzzle.colors[0] ?? '#ffffff'
  const paintColor = puzzle.colors[1] ?? '#000000'
  const gridColor = '#cccccc'

  // Median of a non-empty list of numbers (mirrors `median` in bench.ts).
  function pageMedian(values: readonly number[]): number {
    if (values.length === 0) {
      throw new RangeError('median requires at least one value.')
    }
    const sorted = [...values].sort((a, b) => a - b)
    const middle = Math.floor(sorted.length / 2)
    if (sorted.length % 2 === 1) {
      return sorted[middle] ?? 0
    }
    return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
  }

  // ---- prototype (page-side) ----
  // Grid + paint + dirty-region redraw, nothing else. The cell array
  // mirrors the Phase 1 model's grid (`Uint8Array`, `j * width + i`);
  // see the file header for why the prototype keeps its own array
  // instead of importing the model into the page.
  class CanvasPrototype {
    private readonly canvas: HTMLCanvasElement
    private readonly ctx: CanvasRenderingContext2D
    private readonly cells: Uint8Array
    private cellSize: number

    constructor(container: HTMLElement) {
      this.cellSize = puzzle.settings.gridLength
      this.cells = new Uint8Array(cellCount)
      const canvas = document.createElement('canvas')
      canvas.width = width * this.cellSize
      canvas.height = height * this.cellSize
      container.appendChild(canvas)
      const ctx = canvas.getContext('2d')
      if (ctx === null) {
        throw new Error('CanvasPrototype: 2d context unavailable.')
      }
      this.canvas = canvas
      this.ctx = ctx
      this.drawAll()
    }

    /** Cell size in pixels derived by the last mount / resize. */
    getCellSize(): number {
      return this.cellSize
    }

    /** Paints one cell and redraws only that cell (dirty region). */
    paint(i: number, j: number): void {
      this.cells[j * width + i] = 1
      this.drawCell(i, j)
    }

    /** Recomputes the cell size for the container and redraws the grid. */
    resize(containerWidth: number, containerHeight: number): void {
      const target = Math.max(
        1,
        Math.floor(Math.min(containerWidth / width, containerHeight / height)),
      )
      if (target === this.cellSize) {
        return
      }
      this.cellSize = target
      this.canvas.width = width * this.cellSize
      this.canvas.height = height * this.cellSize
      this.drawAll()
    }

    /** DOM nodes the prototype created: the canvas element itself. */
    domNodes(): number {
      return 1
    }

    /** A defensive copy of the cell array, for the undo-history measurement. */
    snapshot(): Uint8Array {
      return this.cells.slice()
    }

    /** Releases the instance (removes the canvas). */
    destroy(): void {
      this.canvas.remove()
    }

    /** Redraws one cell: its fill plus its grid border. */
    private drawCell(i: number, j: number): void {
      const x = i * this.cellSize
      const y = j * this.cellSize
      this.ctx.fillStyle = this.cells[j * width + i] === 1 ? paintColor : emptyColor
      this.ctx.fillRect(x, y, this.cellSize, this.cellSize)
      this.ctx.strokeStyle = gridColor
      this.ctx.strokeRect(x + 0.5, y + 0.5, this.cellSize - 1, this.cellSize - 1)
    }

    /** Full redraw: background, every painted cell, then the grid lines. */
    private drawAll(): void {
      this.ctx.fillStyle = emptyColor
      this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)
      for (let j = 0; j < height; j++) {
        for (let i = 0; i < width; i++) {
          if (this.cells[j * width + i] === 1) {
            this.ctx.fillStyle = paintColor
            this.ctx.fillRect(i * this.cellSize, j * this.cellSize, this.cellSize, this.cellSize)
          }
        }
      }
      this.ctx.strokeStyle = gridColor
      this.ctx.beginPath()
      for (let i = 0; i <= width; i++) {
        const x = i * this.cellSize + 0.5
        this.ctx.moveTo(x, 0)
        this.ctx.lineTo(x, this.canvas.height)
      }
      for (let j = 0; j <= height; j++) {
        const y = j * this.cellSize + 0.5
        this.ctx.moveTo(0, y)
        this.ctx.lineTo(this.canvas.width, y)
      }
      this.ctx.stroke()
    }
  }

  // ---- page-side driver ----
  const containerElement = document.getElementById('canvas-prototype')
  if (containerElement === null) {
    throw new Error('CanvasPrototype: container #canvas-prototype missing.')
  }
  // Explicitly typed: the null-narrowing above does not carry into
  // the nested driver functions below.
  const container: HTMLElement = containerElement
  let prototype: CanvasPrototype | null = null

  function mount(): void {
    destroy()
    prototype = new CanvasPrototype(container)
  }

  function requirePrototype(caller: string): CanvasPrototype {
    if (prototype === null) {
      throw new Error(`CanvasPrototype.${caller} called before mount().`)
    }
    return prototype
  }

  function paintCell(position: CanvasCellPosition): void {
    requirePrototype('paintCell').paint(position.i, position.j)
  }

  function resize(containerWidth: number, containerHeight: number): void {
    requirePrototype('resize').resize(containerWidth, containerHeight)
  }

  function domNodes(): number {
    return requirePrototype('domNodes').domNodes()
  }

  function snapshot(): Uint8Array {
    return requirePrototype('snapshot').snapshot()
  }

  function destroy(): void {
    if (prototype !== null) {
      prototype.destroy()
      prototype = null
    }
  }

  // ---- measurement (mirrors `runScenario` in bench.ts) ----

  // Mount: median of timingRuns builds.
  const mountTimes: number[] = []
  for (let run = 0; run < args.timingRuns; run++) {
    const start = performance.now()
    mount()
    mountTimes.push(performance.now() - start)
    destroy()
  }
  const mountMs = pageMedian(mountTimes)

  // One move: paint every cell once, mean per cell.
  mount()
  const moveStart = performance.now()
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      paintCell({ i, j })
    }
  }
  const moveMs = (performance.now() - moveStart) / cellCount
  destroy()

  // Drag: frames of dragCellsPerFrame paints along a row-major path
  // (wrapping around the grid), at least dragFrames frames.
  mount()
  let frames = 0
  let painted = 0
  const dragStart = performance.now()
  while (frames < args.dragFrames || performance.now() - dragStart < args.dragMinElapsedMs) {
    for (let k = 0; k < args.dragCellsPerFrame; k++) {
      const index = painted % cellCount
      paintCell({ i: index % width, j: Math.floor(index / width) })
      painted++
    }
    frames++
  }
  const dragElapsedMs = performance.now() - dragStart
  const dragFps = (frames / dragElapsedMs) * 1000
  destroy()

  // Resize: median of timingRuns resizes to slightly different sizes.
  mount()
  const resizeTimes: number[] = []
  for (let run = 0; run < args.timingRuns; run++) {
    const start = performance.now()
    resize(800 + run * 10, 600 + run * 10)
    resizeTimes.push(performance.now() - start)
  }
  const resizeMs = pageMedian(resizeTimes)
  // A real zoom step, as a Canvas extra mirroring the v1's
  // `resizeRebuildMs`: one resize that actually changes the cell size
  // by one step, which redraws the whole grid — the cost a user
  // actually feels when zooming.
  const rebuildTarget = requirePrototype('resizeRebuild').getCellSize() + 1
  const rebuildStart = performance.now()
  resize(rebuildTarget * width, rebuildTarget * height)
  const resizeRebuildMs = performance.now() - rebuildStart
  const nodes = domNodes()
  destroy()

  // Undo memory: a history of undoMoves states, initial state first,
  // then one move + one snapshot per move, capped at undoMoves
  // retained states (mirrors `History`, Task 1.6). The harness metric
  // is the model-snapshot-equivalent payload (states x cells x 2
  // bytes); the Canvas driver keeps model snapshots only — unlike the
  // v1, it never serializes anything for undo.
  mount()
  const retained: Uint8Array[] = []
  retained.push(snapshot())
  for (let move = 0; move < args.undoMoves; move++) {
    const index = move % cellCount
    paintCell({ i: index % width, j: Math.floor(index / width) })
    retained.push(snapshot())
    if (retained.length > args.undoMoves) {
      retained.shift()
    }
  }
  const undoMemoryBytes = retained.length * cellCount * args.snapshotBytesPerCell
  destroy()

  return {
    scenario: args.scenarioName,
    driver: 'canvas',
    width,
    height,
    mountMs,
    moveMs,
    dragFps,
    resizeMs,
    domNodes: nodes,
    undoMemoryBytes,
    undoMoves: args.undoMoves,
    resizeRebuildMs,
  }
}
