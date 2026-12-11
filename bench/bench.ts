// bench/bench.ts — reproducible benchmark harness (Task 2.1).
//
// The harness measures fixed scenarios with fixed metrics, so the v1
// baseline (Task 2.2) and the Canvas prototype (Task 2.3) are compared
// on the same puzzles, with the same definitions, through the same
// code path. What varies between those tasks is only the driver: a
// `BenchmarkDriver` mounts an instance, paints cells, resizes it and
// reports how many DOM nodes it created. This file ships the model
// driver (the Phase 1 core, no rendering). The v1 driver cannot run
// in-process — the legacy code needs a real DOM/SVG implementation —
// so it lives in the browser runner (`bench/browser-bench.ts`,
// Task 2.2), which shares this file's timing constants and metric
// definitions; the Canvas driver (Task 2.3) joins it there.
//
// Metrics, per scenario (see `bench/README.md` for the definitions):
// `mountMs`, `moveMs`, `dragFps`, `resizeMs`, `domNodes`,
// `undoMemoryBytes` (with `undoMoves`).
//
// Usage: `npm run bench -- --scenario 20` (see `--help`). The results
// are printed human-readable and as JSON, so they can be compared
// automatically across runs and drivers.
//
// This file is also imported by the smoke test (`tests/bench/`), so
// the CLI entry point at the bottom only runs when the file is
// executed directly (`tsx bench/bench.ts`), never on import.

import { assertDefined } from '../src/core/assert.js'
import { History } from '../src/core/history.js'
import { createModel } from '../src/core/model.js'
import type { PuzzleModel } from '../src/core/model.js'
import { toCellIndex } from '../src/core/parse.js'
import type { CellPosition, PuzzleJson, PuzzleState } from '../src/core/types.js'
import { SCENARIOS, generatePuzzle, getScenario, listScenarioNames } from './puzzles.js'
import type { ScenarioDefinition } from './puzzles.js'

// Minimal Node.js surface used by this CLI. The repository has no
// `@types/node`, so the members the harness needs are declared here
// instead of adding a dependency for a bench-only tool.
declare const process: {
  readonly argv: readonly string[]
  exit(code?: number): never
}

/**
 * What a benchmarked implementation must provide. The harness only
 * talks to this interface, so a new implementation (v1 SVG in
 * Task 2.2, Canvas prototype in Task 2.3) plugs in without touching
 * any measurement code.
 */
export interface BenchmarkDriver {
  /** Driver name, reported in the results (`model`, `v1`, `canvas`). */
  readonly name: string
  /** Builds the instance for `puzzle` (model, DOM mount, or canvas setup). */
  mount(puzzle: PuzzleJson): void
  /** Paints one cell (one move). Used for `moveMs`, the drag and the undo history. */
  paintCell(position: CellPosition): void
  /** Resizes the instance to a `containerWidth` x `containerHeight` container. */
  resize(containerWidth: number, containerHeight: number): void
  /** DOM nodes the mounted instance created (0 when it creates none). */
  domNodes(): number
  /** Captures the current state, for the undo-history measurement. */
  snapshot(): PuzzleState
  /** Restores a state captured by `snapshot()`. */
  restore(state: PuzzleState): void
  /** Releases the instance (listeners, observers, references). */
  destroy(): void
}

/**
 * The Phase 1 in-memory model as a driver. It creates no DOM nodes
 * and its resize is the O(1) layout math the future renderer derives
 * the cell size from (the model itself has no size to recompute).
 */
export class ModelDriver implements BenchmarkDriver {
  readonly name = 'model'
  private model: PuzzleModel | null = null
  private cellSizePx = 0

  /** Cell size in pixels derived by the last `mount()` / `resize()`. */
  getCellSizePx(): number {
    return this.cellSizePx
  }

  mount(puzzle: PuzzleJson): void {
    this.model = createModel(puzzle)
    this.cellSizePx = puzzle.settings.gridLength
  }

  paintCell(position: CellPosition): void {
    const model = this.requireModel('paintCell')
    model.paint(position, toCellIndex(1, model.colors.length))
  }

  resize(containerWidth: number, containerHeight: number): void {
    const model = this.requireModel('resize')
    this.cellSizePx = Math.max(
      1,
      Math.floor(Math.min(containerWidth / model.width, containerHeight / model.height)),
    )
  }

  domNodes(): number {
    return 0
  }

  snapshot(): PuzzleState {
    return this.requireModel('snapshot').toState()
  }

  restore(state: PuzzleState): void {
    this.requireModel('restore').loadState(state)
  }

  destroy(): void {
    this.model = null
    this.cellSizePx = 0
  }

  /** The mounted model, or a loud failure when a method runs before `mount()`. */
  private requireModel(caller: string): PuzzleModel {
    if (this.model === null) {
      throw new Error(`ModelDriver.${caller} called before mount().`)
    }
    return this.model
  }
}

/** The available driver names, for `--help` and for error messages. */
export function listDriverNames(): readonly string[] {
  return ['model']
}

/** Builds a driver by name. Throws `RangeError` on an unknown name. */
export function createDriver(name: string): BenchmarkDriver {
  if (name === 'model') {
    return new ModelDriver()
  }
  throw new RangeError(
    `Unknown driver "${name}". Available drivers: ${listDriverNames().join(', ')}.`,
  )
}

/** One scenario measured with one driver. Every value is a finite number. */
export interface ScenarioMetrics {
  readonly scenario: string
  readonly driver: string
  readonly width: number
  readonly height: number
  /** Median time to build the instance, in milliseconds. */
  readonly mountMs: number
  /** Mean time to paint one cell, in milliseconds. */
  readonly moveMs: number
  /** Frames per second while drag-painting (120+ frames, 4 cells each). */
  readonly dragFps: number
  /** Median time of a resize/zoom, in milliseconds. */
  readonly resizeMs: number
  /** DOM nodes the mounted instance created. */
  readonly domNodes: number
  /** Undo-history payload bytes after `undoMoves` moves (see README). */
  readonly undoMemoryBytes: number
  /** Moves recorded in the undo history (always 100). */
  readonly undoMoves: number
}

/** The full result of a benchmark run: one driver, all its scenarios. */
export interface BenchmarkResult {
  readonly driver: string
  readonly scenarios: readonly ScenarioMetrics[]
}

// How many times each timed operation repeats (median for mount and
// resize, mean over all cells for a move). Exported: the browser
// runner (`bench/browser-bench.ts`, Task 2.2) measures the same way,
// so these constants are the single source of truth for both runners
// and the v1 baseline stays comparable with the model driver.
export const TIMING_RUNS: number = 5
// The drag simulation: at least this many frames, 4 cells painted per
// frame, extended until 5 ms have elapsed so the timer resolution can
// never produce an infinite FPS.
export const DRAG_FRAMES: number = 120
export const DRAG_CELLS_PER_FRAME: number = 4
export const DRAG_MIN_ELAPSED_MS: number = 5
// Moves recorded in the undo history (the `History` default, Task 1.6).
export const UNDO_MOVES: number = 100
// One snapshot byte per cell (color) plus one per mark, per stored state.
export const SNAPSHOT_BYTES_PER_CELL: number = 2

/** Median of a non-empty list of numbers. */
export function median(values: readonly number[]): number {
  if (values.length === 0) {
    throw new RangeError('median requires at least one value.')
  }
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  const upper = sorted[middle]
  assertDefined(upper, 'median upper value')
  if (sorted.length % 2 === 1) {
    return upper
  }
  const lower = sorted[middle - 1]
  assertDefined(lower, 'median lower value')
  return (lower + upper) / 2
}

/** Runs one scenario with one driver and returns its fixed metrics. */
export function runScenario(
  driver: BenchmarkDriver,
  definition: ScenarioDefinition,
): ScenarioMetrics {
  const puzzle = generatePuzzle(definition.width, definition.height, definition.seed)
  const cellCount = definition.width * definition.height

  // Mount: median of TIMING_RUNS builds.
  const mountTimes: number[] = []
  for (let run = 0; run < TIMING_RUNS; run++) {
    const start = performance.now()
    driver.mount(puzzle)
    mountTimes.push(performance.now() - start)
    driver.destroy()
  }
  const mountMs = median(mountTimes)

  // One move: paint every cell once, mean per cell.
  driver.mount(puzzle)
  const moveStart = performance.now()
  for (let j = 0; j < definition.height; j++) {
    for (let i = 0; i < definition.width; i++) {
      driver.paintCell({ i, j })
    }
  }
  const moveMs = (performance.now() - moveStart) / cellCount
  driver.destroy()

  // Drag: frames of DRAG_CELLS_PER_FRAME paints along a row-major
  // path (wrapping around the grid), at least DRAG_FRAMES frames.
  driver.mount(puzzle)
  let frames = 0
  let painted = 0
  const dragStart = performance.now()
  while (frames < DRAG_FRAMES || performance.now() - dragStart < DRAG_MIN_ELAPSED_MS) {
    for (let k = 0; k < DRAG_CELLS_PER_FRAME; k++) {
      const index = painted % cellCount
      driver.paintCell({
        i: index % definition.width,
        j: Math.floor(index / definition.width),
      })
      painted++
    }
    frames++
  }
  const dragElapsedMs = performance.now() - dragStart
  const dragFps = (frames / dragElapsedMs) * 1000
  driver.destroy()

  // Resize: median of TIMING_RUNS resizes to slightly different sizes.
  driver.mount(puzzle)
  const resizeTimes: number[] = []
  for (let run = 0; run < TIMING_RUNS; run++) {
    const start = performance.now()
    driver.resize(800 + run * 10, 600 + run * 10)
    resizeTimes.push(performance.now() - start)
  }
  const resizeMs = median(resizeTimes)
  const domNodes = driver.domNodes()
  driver.destroy()

  // Undo memory: a History of UNDO_MOVES states, initial state first,
  // then one move + one snapshot per move. The payload is the snapshot
  // bytes the history retains (1 byte per cell color + 1 byte per mark,
  // per stored state) — deterministic, so runs are comparable.
  driver.mount(puzzle)
  const history = new History(UNDO_MOVES)
  history.push(driver.snapshot())
  for (let move = 0; move < UNDO_MOVES; move++) {
    const index = move % cellCount
    driver.paintCell({ i: index % definition.width, j: Math.floor(index / definition.width) })
    history.push(driver.snapshot())
  }
  const undoMemoryBytes = history.length * cellCount * SNAPSHOT_BYTES_PER_CELL
  driver.destroy()

  return {
    scenario: definition.name,
    driver: driver.name,
    width: definition.width,
    height: definition.height,
    mountMs,
    moveMs,
    dragFps,
    resizeMs,
    domNodes,
    undoMemoryBytes,
    undoMoves: UNDO_MOVES,
  }
}

/** Runs every given scenario with one driver, in order. */
export function runBenchmark(
  driver: BenchmarkDriver,
  definitions: readonly ScenarioDefinition[],
): BenchmarkResult {
  return {
    driver: driver.name,
    scenarios: definitions.map((definition) => runScenario(driver, definition)),
  }
}

interface CliOptions {
  readonly scenario: string
  readonly json: boolean
  readonly driver: string
}

function printUsage(): void {
  console.log(
    [
      'Usage: npm run bench -- [--scenario <name|all>] [--driver <name>] [--json]',
      '',
      `Scenarios: ${listScenarioNames().join(', ')}, all (default: all)`,
      `Drivers: ${listDriverNames().join(', ')} (default: model)`,
      '',
      'Examples:',
      '  npm run bench -- --scenario 20',
      '  npm run bench -- --scenario editor-max --json',
    ].join('\n'),
  )
}

/** Parses the CLI flags. Throws `RangeError` on a missing value or an unknown flag. */
function parseArgs(argv: readonly string[]): CliOptions {
  let scenario = 'all'
  let json = false
  let driver = 'model'
  for (let k = 0; k < argv.length; k++) {
    const arg = argv[k]
    assertDefined(arg, `argv[${k}]`)
    if (arg === '--json') {
      json = true
      continue
    }
    if (arg === '--help' || arg === '-h') {
      printUsage()
      process.exit(0)
    }
    if (arg === '--scenario' || arg === '--driver') {
      const value = argv[k + 1]
      if (value === undefined) {
        throw new RangeError(`Flag ${arg} requires a value.`)
      }
      if (arg === '--scenario') {
        scenario = value
      } else {
        driver = value
      }
      k++
      continue
    }
    throw new RangeError(`Unknown argument: ${arg}.`)
  }
  return { scenario, json, driver }
}

/** One human-readable line per scenario. Shared with the browser runner. */
export function formatHuman(result: BenchmarkResult): string {
  const lines: string[] = [`dynamicpix benchmark — driver: ${result.driver}`]
  for (const metrics of result.scenarios) {
    lines.push(
      `${metrics.scenario} (${metrics.width}x${metrics.height}): ` +
        `mount ${metrics.mountMs.toFixed(3)} ms, ` +
        `move ${metrics.moveMs.toFixed(4)} ms, ` +
        `drag ${Math.round(metrics.dragFps)} fps, ` +
        `resize ${metrics.resizeMs.toFixed(4)} ms, ` +
        `domNodes ${metrics.domNodes}, ` +
        `undoMemory ${metrics.undoMemoryBytes} B (${metrics.undoMoves} moves)`,
    )
  }
  return lines.join('\n')
}

/** Runs the CLI. Returns the process exit code (0 on success). */
function main(argv: readonly string[]): number {
  let options: CliOptions
  try {
    options = parseArgs(argv)
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    printUsage()
    return 1
  }
  try {
    const driver = createDriver(options.driver)
    const definitions = options.scenario === 'all' ? SCENARIOS : [getScenario(options.scenario)]
    const result = runBenchmark(driver, definitions)
    if (options.json) {
      console.log(JSON.stringify(result, null, 2))
    } else {
      console.log(formatHuman(result))
      console.log('--- JSON ---')
      console.log(JSON.stringify(result, null, 2))
    }
    return 0
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    return 1
  }
}

// CLI entry point: only when this file is executed directly
// (`npm run bench`, i.e. `tsx bench/bench.ts`). Importing it from a
// test must not run the CLI.
const invokedFile = process.argv[1] ?? ''
if (invokedFile.endsWith('/bench/bench.ts') || invokedFile.endsWith('\\bench\\bench.ts')) {
  process.exit(main(process.argv.slice(2)))
}
