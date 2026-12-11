// bench/browser-bench.ts — browser benchmark runner (Task 2.2).
//
// Runs the same scenarios with the same metric definitions as
// `bench/bench.ts`, but inside a real Chrome (Playwright), because
// the v1 legacy code needs a real DOM/SVG implementation: it builds
// thousands of SVG nodes, reads them back by id and serializes the
// whole SVG for undo. Measuring it under a DOM stub would measure
// the stub, not the v1.
//
// The two runners share the timing constants and the metric
// definitions of `bench/bench.ts` by construction: this file imports
// `TIMING_RUNS`, `DRAG_FRAMES`, `DRAG_CELLS_PER_FRAME`,
// `DRAG_MIN_ELAPSED_MS`, `UNDO_MOVES` and `SNAPSHOT_BYTES_PER_CELL`
// from there, and the page-side measurement (`runV1ScenarioInPage`)
// mirrors `runScenario` step by step (mount median, one move per
// cell, drag frames, resize median, undo history). What differs is
// only the driver: here the v1 legacy classes, driven through their
// public API (`makeMove` for the nonogram, synthetic mouse events
// for the editor — it has no public move API — and
// `maximize`/`minimize` for resize).
//
// Browser: Chrome for Testing, launched by Playwright through the
// binary installed by `npx @puppeteer/browsers install chrome@stable`
// (Playwright's own CDN is blocked in this sandbox, so the browser
// is resolved from `~/.cache/puppeteer`, with `DYNAMICPIX_CHROME_PATH`
// as an override). The same browser serves the Canvas driver
// (Task 2.3), so both sides of the Checkpoint 2 comparison are
// measured in the same environment.
//
// Usage: `npm run bench:v1 -- [--scenario <name|all>] [--json]` for
// the v1 driver, `npm run bench:canvas` (or
// `npm run bench:v1 -- --driver canvas`) for the Canvas prototype,
// and `npm run bench:v2` for the final Canvas renderer (Task 4.6
// gate), which drives the real `Nonogram` facade from source
// through a Vite dev server started in-process, like the E2E
// harness. The results are written to
// `bench/results/v1-baseline.json`,
// `bench/results/canvas-prototype.json` and
// `bench/results/canvas-v2.json` respectively, and printed
// human-readable and as JSON (like `npm run bench`).

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'
import type { Browser, Page } from '@playwright/test'
import { assertDefined } from '../src/core/assert.js'
import type { PuzzleJson } from '../src/core/types.js'
import {
  DRAG_CELLS_PER_FRAME,
  DRAG_FRAMES,
  DRAG_MIN_ELAPSED_MS,
  SNAPSHOT_BYTES_PER_CELL,
  TIMING_RUNS,
  UNDO_MOVES,
  formatHuman,
} from './bench.js'
import type { BenchmarkResult, ScenarioMetrics } from './bench.js'
import { runCanvasScenarioInPage } from './canvas-prototype.js'
import type { CanvasPrototypeFile, CanvasResizeRebuild } from './canvas-prototype.js'
import type {
  CanvasV2BenchGlobal,
  CanvasV2File,
  CanvasV2PageArgs,
  CanvasV2PageResult,
  CanvasV2ResizeRebuild,
} from './canvas-v2.js'
import { SCENARIOS, generatePuzzle, getScenario, listScenarioNames } from './puzzles.js'
import type { ScenarioDefinition } from './puzzles.js'

// Minimal Node.js surface used by this CLI. The repository has no
// `@types/node`, so the members the runner needs are declared here
// instead of adding a dependency for a bench-only tool.
declare const process: {
  readonly argv: readonly string[]
  readonly env: Readonly<Record<string, string | undefined>>
  cwd(): string
  exit(code?: number): never
}

// Minimal public surface of the v1 legacy classes (tag `v1.2.3`).
// These are browser globals once the legacy scripts are loaded in
// the page; they are declared here only so the page-side measurement
// function typechecks. They are never called from Node.
interface LegacyMoveSquare {
  readonly i: number
  readonly j: number
  readonly previousColor: string
}

interface LegacyMove {
  readonly action: 'PAINT' | 'MARK' | 'UNMARK'
  readonly color: string
  readonly squares: readonly LegacyMoveSquare[]
}

interface LegacyNonogram {
  init(data: PuzzleJson, saveState?: string | null): void
  makeMove(move: LegacyMove): void
  getState(): string
  loadState(state: string): void
  maximize(value?: number): void
  minimize(value?: number): void
}

interface LegacyEditor {
  init(data: PuzzleJson): void
  maximize(value?: number): void
  minimize(value?: number): void
}

declare const nonogram: new (config?: { size?: number }) => LegacyNonogram
declare const editor: new (config?: { size?: number }) => LegacyEditor

/** The browser drivers: `v1` (2.2), `canvas` prototype (2.3), `canvas-v2` final renderer (4.6). */
export function listBrowserDriverNames(): readonly string[] {
  return ['v1', 'canvas', 'canvas-v2']
}

/** Whether `name` is a driver this runner knows. */
export function isBrowserDriverName(name: string): boolean {
  return listBrowserDriverNames().includes(name)
}

/** Arguments of the page-side measurement (plain JSON, cloned into the page). */
interface V1PageArgs {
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

/** One scenario measured in the page: the harness metrics plus the v1 undo cost. */
interface V1PageResult extends ScenarioMetrics {
  /** Total bytes of the serialized SVG states the v1 retains after the measured moves. */
  readonly undoSerializedBytesTotal: number
  /** Mean serialized bytes per retained v1 state. */
  readonly undoSerializedMeanBytesPerState: number
  /** Time of one zoom step that actually rebuilds every node's geometry (see below). */
  readonly resizeRebuildMs: number
}

/** One cell position, as the page-side driver receives it. */
interface V1CellPosition {
  readonly i: number
  readonly j: number
}

/** A v1 board snapshot, in the shape the undo-history measurement retains. */
interface V1State {
  readonly cells: readonly number[]
  readonly marks: readonly boolean[]
}

/**
 * Measures one scenario with the v1 legacy code, inside the page.
 * Self-contained on purpose: Playwright serializes this function
 * into the page, so it must not close over anything from Node — every
 * value it needs arrives in `args`, and every helper is defined
 * inside it. It mirrors `runScenario` (`bench/bench.ts`) step by
 * step: same mount median, same one-move-per-cell mean, same drag
 * frames, same resize median, same undo history. The only differences
 * are the driver operations (v1 public API) and the extra
 * `undoSerialized*` numbers: the v1 keeps one serialized SVG string
 * per undo state, and this measures what it actually retains.
 * (`restore` is not part of the measurement — `runScenario` never
 * calls it either — so the page driver does not implement it.)
 */
function runV1ScenarioInPage(args: V1PageArgs): V1PageResult {
  const puzzle = args.puzzle
  const width = args.width
  const height = args.height
  const isEditor = args.scenarioName === 'editor-max'
  const cellCount = width * height
  const emptyColor = puzzle.colors[0] ?? '#ffffff'
  const paintColor = puzzle.colors[1] ?? '#000000'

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

  // ---- v1 driver (page-side) ----
  let game: LegacyNonogram | null = null
  let ed: LegacyEditor | null = null
  let currentSizePx = 0

  function cleanContainers(): void {
    document.querySelectorAll('#nonogram svg, #editor svg').forEach((svg) => svg.remove())
  }

  function mount(): void {
    cleanContainers()
    currentSizePx = puzzle.settings.gridLength
    if (isEditor) {
      const instance = new editor({ size: currentSizePx })
      instance.init(puzzle)
      ed = instance
      game = null
    } else {
      const instance = new nonogram({ size: currentSizePx })
      instance.init(puzzle)
      game = instance
      ed = null
    }
  }

  function requireGame(caller: string): LegacyNonogram {
    if (game === null) {
      throw new Error(`V1Driver.${caller} called before mount().`)
    }
    return game
  }

  function resizer(): {
    maximize(value?: number): void
    minimize(value?: number): void
  } {
    if (game !== null) return game
    if (ed !== null) return ed
    throw new Error('V1Driver called before mount().')
  }

  function paintCell(position: V1CellPosition): void {
    if (isEditor) {
      // The editor has no public move API: painting goes through the
      // same mouse path a user takes — mousedown on the cell's aux
      // rect, mouseup on the body (which ends the drag and saves the
      // state, i.e. serializes the SVG once per move).
      const aux = document.getElementById(`square_aux_${position.i}.${position.j}`)
      if (aux === null) {
        throw new Error(`V1Driver.paintCell: no square_aux_${position.i}.${position.j}.`)
      }
      aux.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }))
      document.body.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
      return
    }
    // The nonogram paints through its public `makeMove`, which
    // validates the whole grid and serializes the SVG once per move
    // (`#validate` + `#addState`) — that is the v1 cost being measured.
    const square = document.getElementById(`square_${position.i}.${position.j}`)
    const previousColor = square?.getAttribute('fill') ?? emptyColor
    requireGame('paintCell').makeMove({
      action: 'PAINT',
      color: paintColor,
      squares: [{ i: position.i, j: position.j, previousColor }],
    })
  }

  function resize(containerWidth: number, containerHeight: number): void {
    // The v1 has no container-based resize: its zoom is the cell size
    // (`maximize`/`minimize`), which rebuilds every node's geometry
    // (`#changeAreaSize`, O(nodes)). The target cell size is the one
    // that fits the container, as the model driver derives it.
    const target = Math.max(
      1,
      Math.floor(Math.min(containerWidth / width, containerHeight / height)),
    )
    const delta = target - currentSizePx
    if (delta > 0) {
      resizer().maximize(delta)
    } else if (delta < 0) {
      resizer().minimize(-delta)
    }
    currentSizePx = target
  }

  function domNodes(): number {
    const svg = document.querySelector(isEditor ? '#editor svg' : '#nonogram svg')
    // The svg element itself plus every node it created.
    return svg === null ? 0 : svg.getElementsByTagName('*').length + 1
  }

  /** Length of the serialized `#main` group — what the v1 stores per undo state. */
  function serializedMainLength(): number {
    const main = document.getElementById('main')
    if (main === null) return 0
    return new XMLSerializer().serializeToString(main).length
  }

  function snapshot(): V1State {
    const cells: number[] = []
    const marks: boolean[] = []
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) {
        const square = document.getElementById(`square_${i}.${j}`)
        const fill = square?.getAttribute('fill') ?? emptyColor
        const colorIndex = puzzle.colors.indexOf(fill)
        cells.push(colorIndex < 0 ? 0 : colorIndex)
        if (isEditor) {
          // The editor has no marks.
          marks.push(false)
        } else {
          const mark = document.getElementById(`mark_${i}.${j}`)
          marks.push(mark?.getAttribute('opacity') === '1')
        }
      }
    }
    return { cells, marks }
  }

  function destroy(): void {
    cleanContainers()
    game = null
    ed = null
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
  // A real zoom step, as a v1-specific extra: the harness's five
  // containers barely move the integer cell size, so most of the
  // resizes above are no-ops for the v1 (the cell size does not
  // change). A zoom the user actually feels — one cell-size step —
  // rebuilds every node's geometry, and this measures that cost.
  const rebuildStart = performance.now()
  resizer().maximize(1)
  const resizeRebuildMs = performance.now() - rebuildStart
  const nodes = domNodes()
  destroy()

  // Undo memory: a history of undoMoves states, initial state first,
  // then one move + one snapshot per move, capped at undoMoves
  // retained states (mirrors `History`, Task 1.6). The harness metric
  // is the model-snapshot-equivalent payload (states x cells x 2
  // bytes); the v1 driver also sums the serialized SVG strings the
  // v1 actually retains — one per state, with no cap in the v1, so
  // the initial state plus one per move (undoMoves + 1 in total).
  mount()
  const retained: V1State[] = []
  retained.push(snapshot())
  let serializedTotal = serializedMainLength()
  for (let move = 0; move < args.undoMoves; move++) {
    const index = move % cellCount
    paintCell({ i: index % width, j: Math.floor(index / width) })
    retained.push(snapshot())
    if (retained.length > args.undoMoves) {
      retained.shift()
    }
    serializedTotal += serializedMainLength()
  }
  const undoMemoryBytes = retained.length * cellCount * args.snapshotBytesPerCell
  destroy()

  return {
    scenario: args.scenarioName,
    driver: 'v1',
    width,
    height,
    mountMs,
    moveMs,
    dragFps,
    resizeMs,
    domNodes: nodes,
    undoMemoryBytes,
    undoMoves: args.undoMoves,
    undoSerializedBytesTotal: serializedTotal,
    undoSerializedMeanBytesPerState: serializedTotal / (args.undoMoves + 1),
    resizeRebuildMs,
  }
}

/** One scenario's v1 undo cost: what the v1 actually retains, serialized SVG strings. */
export interface V1UndoSerialized {
  readonly scenario: string
  /** States retained after the measured moves (initial state + one per move). */
  readonly statesRetained: number
  /** Mean serialized bytes per retained state. */
  readonly meanBytesPerState: number
  /** Total serialized bytes retained (sum over all retained states). */
  readonly totalBytes: number
}

/** The environment a baseline was measured in (reproducibility). */
export interface V1BaselineEnvironment {
  readonly browser: string
  readonly browserVersion: string
  readonly measuredAt: string
  readonly command: string
}

/** One scenario's cost of a real zoom step: one cell-size step, which rebuilds every node. */
export interface V1ResizeRebuild {
  readonly scenario: string
  /** Time of one `maximize(1)` — a zoom step that actually changes the cell size. */
  readonly ms: number
}

/** The full v1 baseline file: harness metrics plus the v1 undo cost. */
export interface V1BaselineFile {
  readonly driver: 'v1'
  readonly environment: V1BaselineEnvironment
  readonly scenarios: readonly ScenarioMetrics[]
  readonly undoSerialized: readonly V1UndoSerialized[]
  readonly resizeRebuild: readonly V1ResizeRebuild[]
}

interface BrowserCliOptions {
  readonly scenario: string
  readonly json: boolean
  readonly driver: string
}

function printBrowserUsage(): void {
  console.log(
    [
      'Usage: npm run bench:v1 -- [--scenario <name|all>] [--driver <name>] [--json]',
      '   or: npm run bench:canvas -- [--scenario <name|all>] [--json]',
      '   or: npm run bench:v2 -- [--scenario <name|all>] [--json]',
      '',
      `Scenarios: ${listScenarioNames().join(', ')}, all (default: all)`,
      `Drivers: ${listBrowserDriverNames().join(', ')} (default: v1)`,
      '',
      'Requires Chrome for Testing: npx @puppeteer/browsers install chrome@stable',
      '  (or set DYNAMICPIX_CHROME_PATH to the chrome binary).',
      '',
      'The v1 driver writes bench/results/v1-baseline.json,',
      'the canvas driver writes bench/results/canvas-prototype.json,',
      'the canvas-v2 driver writes bench/results/canvas-v2.json.',
      '',
      'Examples:',
      '  npm run bench:v1 -- --scenario 20',
      '  npm run bench:canvas -- --scenario editor-max --json',
      '  npm run bench:v2 -- --scenario 50',
    ].join('\n'),
  )
}

/** Parses the CLI flags. Throws `RangeError` on a missing value or an unknown flag. */
export function parseBrowserArgs(argv: readonly string[]): BrowserCliOptions {
  let scenario = 'all'
  let json = false
  let driver = 'v1'
  for (let k = 0; k < argv.length; k++) {
    const arg = argv[k]
    assertDefined(arg, `argv[${k}]`)
    if (arg === '--json') {
      json = true
      continue
    }
    if (arg === '--help' || arg === '-h') {
      printBrowserUsage()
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

/** Clear error when no Chrome for Testing is installed. */
function chromeNotFoundError(): Error {
  return new Error(
    'Chrome for Testing not found. Install it with `npx @puppeteer/browsers install chrome@stable` ' +
      'or set DYNAMICPIX_CHROME_PATH to the chrome binary.',
  )
}

/** Compares `linux-<major>.<minor>.<build>.<patch>` directory names by version, newest first. */
function compareChromeVersions(a: string, b: string): number {
  const partsA = a
    .replace(/^linux-/, '')
    .split('.')
    .map(Number)
  const partsB = b
    .replace(/^linux-/, '')
    .split('.')
    .map(Number)
  const length = Math.max(partsA.length, partsB.length)
  for (let k = 0; k < length; k++) {
    const diff = (partsB[k] ?? 0) - (partsA[k] ?? 0)
    if (diff !== 0) {
      return diff
    }
  }
  return 0
}

/**
 * Resolves the Chrome for Testing binary: `DYNAMICPIX_CHROME_PATH`
 * first, otherwise the latest version installed by
 * `npx @puppeteer/browsers install chrome@stable` under
 * `~/.cache/puppeteer/chrome`. Throws a clear error when missing.
 */
export function resolveChromePath(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const override = env.DYNAMICPIX_CHROME_PATH
  if (override !== undefined && override !== '') {
    return override
  }
  const home = env.HOME ?? ''
  if (home === '') {
    throw chromeNotFoundError()
  }
  let versions: string[]
  try {
    versions = readdirSync(`${home}/.cache/puppeteer/chrome`)
  } catch {
    throw chromeNotFoundError()
  }
  const candidates = versions
    .filter((name) => name.startsWith('linux-'))
    .sort(compareChromeVersions)
  for (const version of candidates) {
    const candidate = `${home}/.cache/puppeteer/chrome/${version}/chrome-linux64/chrome`
    if (existsSync(candidate)) {
      return candidate
    }
  }
  throw chromeNotFoundError()
}

/** Throws `RangeError` when any reported metric is not a finite, non-negative number. */
export function assertFiniteResult(result: BenchmarkResult): void {
  for (const metrics of result.scenarios) {
    const values: readonly (readonly [string, number])[] = [
      ['mountMs', metrics.mountMs],
      ['moveMs', metrics.moveMs],
      ['dragFps', metrics.dragFps],
      ['resizeMs', metrics.resizeMs],
      ['domNodes', metrics.domNodes],
      ['undoMemoryBytes', metrics.undoMemoryBytes],
    ]
    for (const [name, value] of values) {
      if (!Number.isFinite(value) || value < 0) {
        throw new RangeError(
          `Non-finite metric ${name}=${value} in scenario ${metrics.scenario} (driver ${metrics.driver}).`,
        )
      }
    }
  }
}

/**
 * Reads one v1 script from the `v1.2.3` tag. The working copy that
 * used to live in `src/legacy/` was removed in Task 7.5, after
 * verifying the tag holds both files byte-for-byte; the tag is now
 * the single source for re-running the v1 baseline.
 */
function readLegacyScript(name: 'nonogram' | 'editor'): string {
  return execFileSync('git', ['show', `v1.2.3:dist/${name}.js`], { encoding: 'utf8' })
}

/** Creates a page with the containers and one legacy script loaded. */
async function createLegacyPage(browser: Browser, scriptContent: string): Promise<Page> {
  const page: Page = await browser.newPage()
  // The `__name` shim: tsx transpiles nested functions with an
  // esbuild `__name(fn, "name")` call, whose helper lives at the
  // top of the Node module — but Playwright serializes only the
  // page function, so the helper would be missing in the page
  // (`ReferenceError: __name is not defined`). This no-op global
  // makes those calls harmless; it does nothing when the transform
  // does not inject them.
  await page.setContent(
    '<div id="nonogram"></div><div id="editor"></div>' +
      '<script>function __name(fn) { return fn }</script>',
  )
  await page.addScriptTag({ content: scriptContent })
  return page
}

/** Creates a page with the prototype container. The prototype appends its own canvas. */
async function createCanvasPage(browser: Browser): Promise<Page> {
  const page: Page = await browser.newPage()
  // The `__name` shim, as in `createLegacyPage`: tsx transpiles
  // nested functions with an esbuild `__name(fn, "name")` call, whose
  // helper lives at the top of the Node module — but Playwright
  // serializes only the page function, so the helper would be missing
  // in the page. This no-op global makes those calls harmless.
  await page.setContent(
    '<div id="canvas-prototype"></div>' + '<script>function __name(fn) { return fn }</script>',
  )
  return page
}

/** Measures every given scenario with the Canvas prototype (one page, one canvas). */
async function runCanvasBenchmark(
  chromePath: string,
  definitions: readonly ScenarioDefinition[],
): Promise<CanvasPrototypeFile> {
  const browser: Browser = await chromium.launch({
    executablePath: chromePath,
    args: ['--no-sandbox'],
  })
  try {
    const page = await createCanvasPage(browser)
    const scenarios: ScenarioMetrics[] = []
    const resizeRebuild: CanvasResizeRebuild[] = []
    for (const definition of definitions) {
      const puzzle = generatePuzzle(definition.width, definition.height, definition.seed)
      const result = await page.evaluate(runCanvasScenarioInPage, {
        puzzle,
        scenarioName: definition.name,
        width: definition.width,
        height: definition.height,
        timingRuns: TIMING_RUNS,
        dragFrames: DRAG_FRAMES,
        dragCellsPerFrame: DRAG_CELLS_PER_FRAME,
        dragMinElapsedMs: DRAG_MIN_ELAPSED_MS,
        undoMoves: UNDO_MOVES,
        snapshotBytesPerCell: SNAPSHOT_BYTES_PER_CELL,
      })
      scenarios.push({
        scenario: result.scenario,
        driver: result.driver,
        width: result.width,
        height: result.height,
        mountMs: result.mountMs,
        moveMs: result.moveMs,
        dragFps: result.dragFps,
        resizeMs: result.resizeMs,
        domNodes: result.domNodes,
        undoMemoryBytes: result.undoMemoryBytes,
        undoMoves: result.undoMoves,
      })
      resizeRebuild.push({
        scenario: result.scenario,
        ms: result.resizeRebuildMs,
      })
    }
    return {
      driver: 'canvas',
      environment: {
        browser: 'Google Chrome for Testing',
        browserVersion: browser.version(),
        measuredAt: new Date().toISOString(),
        command: 'npm run bench:canvas',
      },
      scenarios,
      resizeRebuild,
    }
  } finally {
    await browser.close()
  }
}

/**
 * Measures every given scenario with the final Canvas renderer
 * (Task 4.6 gate): the real `Nonogram` facade, loaded from source
 * through a Vite dev server started in-process (the E2E harness
 * loads the library the same way), in the same Chrome and with the
 * same timing constants as the v1 and prototype drivers.
 */
async function runCanvasV2Benchmark(
  chromePath: string,
  definitions: readonly ScenarioDefinition[],
): Promise<CanvasV2File> {
  const server = await createServer({
    root: process.cwd(),
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, strictPort: false },
  })
  await server.listen()
  const address = server.httpServer?.address()
  if (address === null || address === undefined || typeof address === 'string') {
    await server.close()
    throw new Error('CanvasV2: Vite dev server did not report a port.')
  }
  const browser: Browser = await chromium.launch({
    executablePath: chromePath,
    args: ['--no-sandbox'],
  })
  try {
    const page: Page = await browser.newPage()
    await page.goto(`http://127.0.0.1:${address.port}/bench/canvas-v2.html`)
    await page.waitForFunction(
      () =>
        (window as unknown as { __dynamicpixBenchV2?: CanvasV2BenchGlobal }).__dynamicpixBenchV2 !==
        undefined,
    )
    const scenarios: ScenarioMetrics[] = []
    const resizeRebuild: CanvasV2ResizeRebuild[] = []
    for (const definition of definitions) {
      const puzzle = generatePuzzle(definition.width, definition.height, definition.seed)
      const pageArgs: CanvasV2PageArgs = {
        puzzle,
        scenarioName: definition.name,
        width: definition.width,
        height: definition.height,
        timingRuns: TIMING_RUNS,
        dragFrames: DRAG_FRAMES,
        dragCellsPerFrame: DRAG_CELLS_PER_FRAME,
        dragMinElapsedMs: DRAG_MIN_ELAPSED_MS,
        undoMoves: UNDO_MOVES,
        snapshotBytesPerCell: SNAPSHOT_BYTES_PER_CELL,
      }
      const result: CanvasV2PageResult = await page.evaluate(
        (args: CanvasV2PageArgs): CanvasV2PageResult => {
          const bench = (window as unknown as { __dynamicpixBenchV2?: CanvasV2BenchGlobal })
            .__dynamicpixBenchV2
          if (bench === undefined) {
            throw new Error('CanvasV2: bench global missing in page.')
          }
          return bench.runScenario(args)
        },
        pageArgs,
      )
      scenarios.push({
        scenario: result.scenario,
        driver: result.driver,
        width: result.width,
        height: result.height,
        mountMs: result.mountMs,
        moveMs: result.moveMs,
        dragFps: result.dragFps,
        resizeMs: result.resizeMs,
        domNodes: result.domNodes,
        undoMemoryBytes: result.undoMemoryBytes,
        undoMoves: result.undoMoves,
      })
      resizeRebuild.push({ scenario: result.scenario, ms: result.resizeRebuildMs })
    }
    return {
      driver: 'canvas-v2',
      environment: {
        browser: 'Google Chrome for Testing',
        browserVersion: browser.version(),
        measuredAt: new Date().toISOString(),
        command: 'npm run bench:v2',
      },
      scenarios,
      resizeRebuild,
    }
  } finally {
    await browser.close()
    await server.close()
  }
}

/** Measures every given scenario with the v1 driver (one page per legacy script). */
async function runBrowserBenchmark(
  chromePath: string,
  definitions: readonly ScenarioDefinition[],
): Promise<V1BaselineFile> {
  const browser: Browser = await chromium.launch({
    executablePath: chromePath,
    args: ['--no-sandbox'],
  })
  try {
    // One page per legacy script: both files declare the same
    // top-level `const`s (`SVG_LIB`, `SQUARE_COLOR_SIZE`, ...), so
    // loading both into one page throws a redeclaration SyntaxError
    // and the second class never exists. The v1 itself never hit
    // this — `nonogram.html` and `editor.html` are separate pages,
    // each loading one script — and the runner mirrors that: the
    // play scenarios run on the nonogram page, `editor-max` on the
    // editor page.
    const nonogramPage = await createLegacyPage(browser, readLegacyScript('nonogram'))
    const editorPage = await createLegacyPage(browser, readLegacyScript('editor'))
    const scenarios: ScenarioMetrics[] = []
    const undoSerialized: V1UndoSerialized[] = []
    const resizeRebuild: V1ResizeRebuild[] = []
    for (const definition of definitions) {
      const page = definition.name === 'editor-max' ? editorPage : nonogramPage
      const puzzle = generatePuzzle(definition.width, definition.height, definition.seed)
      const result = await page.evaluate(runV1ScenarioInPage, {
        puzzle,
        scenarioName: definition.name,
        width: definition.width,
        height: definition.height,
        timingRuns: TIMING_RUNS,
        dragFrames: DRAG_FRAMES,
        dragCellsPerFrame: DRAG_CELLS_PER_FRAME,
        dragMinElapsedMs: DRAG_MIN_ELAPSED_MS,
        undoMoves: UNDO_MOVES,
        snapshotBytesPerCell: SNAPSHOT_BYTES_PER_CELL,
      })
      scenarios.push({
        scenario: result.scenario,
        driver: result.driver,
        width: result.width,
        height: result.height,
        mountMs: result.mountMs,
        moveMs: result.moveMs,
        dragFps: result.dragFps,
        resizeMs: result.resizeMs,
        domNodes: result.domNodes,
        undoMemoryBytes: result.undoMemoryBytes,
        undoMoves: result.undoMoves,
      })
      undoSerialized.push({
        scenario: result.scenario,
        statesRetained: UNDO_MOVES + 1,
        meanBytesPerState: result.undoSerializedMeanBytesPerState,
        totalBytes: result.undoSerializedBytesTotal,
      })
      resizeRebuild.push({
        scenario: result.scenario,
        ms: result.resizeRebuildMs,
      })
    }
    return {
      driver: 'v1',
      environment: {
        browser: 'Google Chrome for Testing',
        browserVersion: browser.version(),
        measuredAt: new Date().toISOString(),
        command: 'npm run bench:v1',
      },
      scenarios,
      undoSerialized,
      resizeRebuild,
    }
  } finally {
    await browser.close()
  }
}

/** Runs the CLI. Returns the process exit code (0 on success). */
async function main(argv: readonly string[]): Promise<number> {
  let options: BrowserCliOptions
  try {
    options = parseBrowserArgs(argv)
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    printBrowserUsage()
    return 1
  }
  if (!isBrowserDriverName(options.driver)) {
    console.error(
      `Unknown driver "${options.driver}". Available drivers: ${listBrowserDriverNames().join(', ')}.`,
    )
    printBrowserUsage()
    return 1
  }
  try {
    const definitions = options.scenario === 'all' ? SCENARIOS : [getScenario(options.scenario)]
    const chromePath = resolveChromePath()
    const resultsDir = `${process.cwd()}/bench/results`
    mkdirSync(resultsDir, { recursive: true })
    if (options.driver === 'canvas') {
      const prototype = await runCanvasBenchmark(chromePath, definitions)
      assertFiniteResult({ driver: prototype.driver, scenarios: prototype.scenarios })
      writeFileSync(
        `${resultsDir}/canvas-prototype.json`,
        `${JSON.stringify(prototype, null, 2)}\n`,
      )
      const result: BenchmarkResult = {
        driver: prototype.driver,
        scenarios: prototype.scenarios,
      }
      if (options.json) {
        console.log(JSON.stringify(prototype, null, 2))
      } else {
        console.log(formatHuman(result))
        console.log('--- JSON ---')
        console.log(JSON.stringify(prototype, null, 2))
        console.log('Results written to bench/results/canvas-prototype.json')
      }
      return 0
    }
    if (options.driver === 'canvas-v2') {
      const gate = await runCanvasV2Benchmark(chromePath, definitions)
      assertFiniteResult({ driver: gate.driver, scenarios: gate.scenarios })
      writeFileSync(`${resultsDir}/canvas-v2.json`, `${JSON.stringify(gate, null, 2)}\n`)
      const result: BenchmarkResult = { driver: gate.driver, scenarios: gate.scenarios }
      if (options.json) {
        console.log(JSON.stringify(gate, null, 2))
      } else {
        console.log(formatHuman(result))
        console.log('--- JSON ---')
        console.log(JSON.stringify(gate, null, 2))
        console.log('Results written to bench/results/canvas-v2.json')
      }
      return 0
    }
    const baseline = await runBrowserBenchmark(chromePath, definitions)
    assertFiniteResult(baseline)
    writeFileSync(`${resultsDir}/v1-baseline.json`, `${JSON.stringify(baseline, null, 2)}\n`)
    const result: BenchmarkResult = { driver: baseline.driver, scenarios: baseline.scenarios }
    if (options.json) {
      console.log(JSON.stringify(baseline, null, 2))
    } else {
      console.log(formatHuman(result))
      console.log('--- JSON ---')
      console.log(JSON.stringify(baseline, null, 2))
      console.log('Results written to bench/results/v1-baseline.json')
    }
    return 0
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    return 1
  }
}

// CLI entry point: only when this file is executed directly
// (`npm run bench:v1`, i.e. `tsx bench/browser-bench.ts`). Importing
// it from a test must not run the CLI.
const invokedFile = process.argv[1] ?? ''
if (
  invokedFile.endsWith('/bench/browser-bench.ts') ||
  invokedFile.endsWith('\\bench\\browser-bench.ts')
) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : String(error))
      process.exit(1)
    },
  )
}
