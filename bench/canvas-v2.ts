// bench/canvas-v2.ts — final Canvas renderer driver (Task 4.6, Phase 4 gate).
//
// Measures the real v2 stack — the `Nonogram` facade with the
// Canvas renderer (Tasks 4.1-4.2), Pointer Events input wiring
// (Task 4.3), zoom (Task 4.4) and the v1 interaction parity of
// Task 4.5 (drag preview, pencil cursor, middle-button cycle) —
// on the same scenarios, with the
// same metric definitions and timing constants as the v1 baseline
// (Task 2.2) and the disposable Canvas prototype (Task 2.3). This
// is the Phase 4 gate measurement: does playing the real v2 beat
// the v1, with clues, validation, history and controls included?
//
// How it runs: the facade needs a real browser, so this file is the
// page entry of `bench/canvas-v2.html`, served by the Vite dev
// server the browser runner (`bench/browser-bench.ts`,
// `npm run bench:v2`) starts in-process — the same way the E2E
// harness loads the library from source. The runner calls
// `window.__dynamicpixBenchV2.runScenario(args)` per scenario; the
// measurement mirrors `runScenario` (`bench/bench.ts`) step by step.
//
// Driver mapping (documented differences from the other drivers):
// - `mount`: `new Nonogram({ container })` + `init(puzzle)`. The
//   container width is set so the cell size equals the scenario
//   `settings.gridLength` (10px), the same cell size the v1 and
//   prototype drivers mount at, clue area included.
// - `paintCell`: the public `makeMove` (PAINT, color index 1), the
//   same public path the v1 driver measures. It includes what a
//   real move costs in v2: model update, history snapshot,
//   row/column band redraw and the finish check.
// - `drag`: real Pointer Events dispatched on the canvas — one
//   gesture per frame: `pointerdown`, moves across
//   `dragCellsPerFrame` cells (the Task 4.5 preview segment), then
//   `pointerup`, which flushes the preview and commits it (model,
//   one history entry, validation, band redraw, finish check).
//   That is the path a player actually drags through, measured
//   synchronously like the v1 drag: throughput without vsync. In
//   real use the handler batches preview redraws per animation
//   frame, so a frame here is one preview redraw plus one commit
//   for `dragCellsPerFrame` painted cells. Segments tile each row
//   (leftover columns at the right edge are skipped when the width
//   is not a multiple of the segment length); revisiting a segment
//   toggles it, exactly as a player's repeated drag would.
// - `resize`: the facade has no container-resize API; resizing is
//   zoom (Task 4.4). The target cell size is the one that fits the
//   harness container, reached with one `setZoom` (one redraw).
//   `resizeRebuildMs` is one cell-size step up from there — the
//   counterpart of the v1 `maximize(1)` zoom step.
// - `domNodes`: every element the instance created in the
//   container — the canvas plus the palette and zoom buttons. The
//   v1 counts its svg plus descendants; the prototype counts its
//   single canvas (it has no controls).
// - `editor-max`: measured as a 125x50 nonogram. The v1 measured
//   its editor class; the v2 editor renderer is Phase 5, so this
//   scenario proves the play renderer at the editor's maximum grid.
// - `snapshot`: the facade `getState()`, retained by the harness
//   history exactly like the other drivers.

import { toCellIndex } from '../src/core/parse.js'
import type { CellIndex, PuzzleJson, PuzzleState } from '../src/core/types.js'
import { Nonogram } from '../src/nonogram.js'
import type { ScenarioMetrics } from './bench.js'

/** Arguments of the page-side measurement (plain JSON, cloned into the page). */
export interface CanvasV2PageArgs {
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
export interface CanvasV2PageResult extends ScenarioMetrics {
  /** Time of one zoom step that grows the cell size by 1px (full redraw). */
  readonly resizeRebuildMs: number
}

/** One scenario's cost of a real zoom step: one cell-size step, one full redraw. */
export interface CanvasV2ResizeRebuild {
  readonly scenario: string
  /** Time of one `setZoom` step growing the cell size by 1px. */
  readonly ms: number
}

/** The environment a gate run was measured in (reproducibility). */
export interface CanvasV2Environment {
  readonly browser: string
  readonly browserVersion: string
  readonly measuredAt: string
  readonly command: string
}

/** The full final-renderer results file: harness metrics plus the zoom step. */
export interface CanvasV2File {
  readonly driver: 'canvas-v2'
  readonly environment: CanvasV2Environment
  readonly scenarios: readonly ScenarioMetrics[]
  readonly resizeRebuild: readonly CanvasV2ResizeRebuild[]
}

/** What the page exposes to the browser runner. */
export interface CanvasV2BenchGlobal {
  runScenario(args: CanvasV2PageArgs): CanvasV2PageResult
}

/** Median of a non-empty list of numbers (mirrors `median` in bench.ts). */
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

/**
 * Measures one scenario with the real `Nonogram` facade, in the
 * page. Mirrors `runScenario` (`bench/bench.ts`) step by step:
 * same mount median, same one-move-per-cell mean, same drag
 * frames, same resize median, same undo history. The only
 * differences are the driver operations (see the file header) and
 * the extra `resizeRebuildMs` zoom step, recorded like the v1 and
 * prototype drivers record theirs.
 */
function runCanvasV2Scenario(args: CanvasV2PageArgs): CanvasV2PageResult {
  const puzzle = args.puzzle
  const width = args.width
  const height = args.height
  const cellCount = width * height
  const baseCellPx = puzzle.settings.gridLength
  const paintColor: CellIndex = toCellIndex(1, puzzle.colors.length)

  const containerElement = document.getElementById('canvas-v2')
  if (containerElement === null) {
    throw new Error('CanvasV2: container #canvas-v2 missing.')
  }
  const container: HTMLElement = containerElement
  // Fit width for the scenario cell size, clue columns included, so
  // the facade mounts at the same 10px cells as the other drivers.
  const totalColumns = puzzle.settings.horizontalNumbersLength + width + 1
  container.style.width = `${totalColumns * baseCellPx}px`

  let game: Nonogram | null = null
  // Local mirror of the painted layer, only to report each move's
  // `previousColor` without a `getState()` read per move (the v1
  // driver reads the fill attribute back; the cost being measured
  // is the move itself, not the bookkeeping around it).
  let painted = new Uint8Array(cellCount)
  let zoomFactor = 1

  function mount(): void {
    destroy()
    painted = new Uint8Array(cellCount)
    zoomFactor = 1
    const instance = new Nonogram({ container })
    instance.init(puzzle)
    game = instance
  }

  function requireGame(caller: string): Nonogram {
    if (game === null) {
      throw new Error(`CanvasV2.${caller} called before mount().`)
    }
    return game
  }

  function paintCell(i: number, j: number): void {
    const index = j * width + i
    const previousColor = toCellIndex(painted[index] ?? 0, puzzle.colors.length)
    requireGame('paintCell').makeMove({
      action: 'PAINT',
      color: paintColor,
      squares: [{ i, j, previousColor }],
    })
    painted[index] = 1
  }

  function resize(containerWidth: number, containerHeight: number): void {
    // Zoom is the v2 resize (Task 4.4): one `setZoom` to the cell
    // size that fits the harness container, one redraw.
    const targetCellPx = Math.max(
      1,
      Math.floor(Math.min(containerWidth / width, containerHeight / height)),
    )
    zoomFactor = targetCellPx / baseCellPx
    requireGame('resize').setZoom(zoomFactor)
  }

  function domNodes(): number {
    return container.querySelectorAll('*').length
  }

  function snapshot(): PuzzleState {
    return requireGame('snapshot').getState()
  }

  function destroy(): void {
    if (game !== null) {
      game.destroy()
      game = null
    }
    container.replaceChildren()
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
      paintCell(i, j)
    }
  }
  const moveMs = (performance.now() - moveStart) / cellCount
  destroy()

  // Drag: one real pointer gesture per frame — pointerdown, moves
  // across dragCellsPerFrame cells (Task 4.5 preview), pointerup
  // committing the segment — at least dragFrames frames, segments
  // tiling each row and wrapping around the grid. Synchronous
  // throughput without vsync, measured the same way as the v1 drag
  // (which painted dragCellsPerFrame cells per frame through its
  // own input path); see the file header for the exact mapping.
  mount()
  const canvasElement = container.querySelector('canvas')
  if (canvasElement === null) {
    throw new Error('CanvasV2: renderer canvas missing for drag.')
  }
  const canvas: HTMLCanvasElement = canvasElement
  const rect = canvas.getBoundingClientRect()
  const cellPx = canvas.clientWidth / totalColumns
  const offsetX = puzzle.settings.horizontalNumbersLength * cellPx
  const offsetY = puzzle.settings.verticalNumbersLength * cellPx
  const segmentsPerRow = Math.max(1, Math.floor(width / args.dragCellsPerFrame))
  const segmentCount = segmentsPerRow * height
  function dispatchPointer(type: string, i: number, j: number, buttons: number): void {
    canvas.dispatchEvent(
      new PointerEvent(type, {
        pointerId: 1,
        pointerType: 'mouse',
        isPrimary: true,
        button: 0,
        buttons,
        bubbles: true,
        clientX: rect.left + offsetX + (i + 0.5) * cellPx,
        clientY: rect.top + offsetY + (j + 0.5) * cellPx,
      }),
    )
  }
  let frames = 0
  const dragStart = performance.now()
  while (frames < args.dragFrames || performance.now() - dragStart < args.dragMinElapsedMs) {
    const segment = frames % segmentCount
    const originI = (segment % segmentsPerRow) * args.dragCellsPerFrame
    const originJ = Math.floor(segment / segmentsPerRow)
    dispatchPointer('pointerdown', originI, originJ, 1)
    for (let k = 1; k < args.dragCellsPerFrame; k++) {
      dispatchPointer('pointermove', originI + k, originJ, 1)
    }
    dispatchPointer('pointerup', originI + args.dragCellsPerFrame - 1, originJ, 0)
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
  // A real zoom step, mirroring the v1 `maximize(1)`: grow the cell
  // size by 1px, which redraws the whole board once.
  const rebuildStart = performance.now()
  requireGame('resizeRebuild').setZoom(zoomFactor + 1 / baseCellPx)
  const resizeRebuildMs = performance.now() - rebuildStart
  const nodes = domNodes()
  destroy()

  // Undo memory: a history of undoMoves states, initial state first,
  // then one move + one snapshot per move, capped at undoMoves
  // retained states (mirrors `History`, Task 1.6). The harness metric
  // is the snapshot payload (states x cells x 2 bytes); the facade
  // retains exactly that — model snapshots, never serialized DOM.
  mount()
  const retained: PuzzleState[] = []
  retained.push(snapshot())
  for (let move = 0; move < args.undoMoves; move++) {
    const index = move % cellCount
    paintCell(index % width, Math.floor(index / width))
    retained.push(snapshot())
    if (retained.length > args.undoMoves) {
      retained.shift()
    }
  }
  const undoMemoryBytes = retained.length * cellCount * args.snapshotBytesPerCell
  destroy()

  return {
    scenario: args.scenarioName,
    driver: 'canvas-v2',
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

const benchGlobal: CanvasV2BenchGlobal = { runScenario: runCanvasV2Scenario }
const benchWindow = window as unknown as { __dynamicpixBenchV2?: CanvasV2BenchGlobal }
benchWindow.__dynamicpixBenchV2 = benchGlobal
