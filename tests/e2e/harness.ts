// E2E harness page (Tasks 4.2-4.5, 5.1-5.3, 6.5): exposes the
// Nonogram and Editor facades and a deterministic puzzle generator on
// `window` so Playwright can drive the real Canvas renderers in a
// real browser. Test-only code; it is never part of the published
// library.
import { computeClues } from '../../src/core/clues.js'
import { toCellIndex } from '../../src/core/parse.js'
import type { CellIndex, Move, PuzzleJson, PuzzleState } from '../../src/core/types.js'
import { Editor } from '../../src/editor.js'
import { Nonogram } from '../../src/nonogram.js'
import marioFixtureText from '../fixtures/mario.json?raw'

interface Harness {
  create(size: number, showLiveErrors?: boolean, lockCorrectCells?: boolean): void
  createWithCursor(cursor: string): void
  cursorStyle(): string
  createSecond(size: number): void
  loadMario(): void
  paint(i: number, j: number): void
  mark(i: number, j: number): void
  undo(): void
  redo(): void
  solve(): void
  checkResult(): string
  getState(): PuzzleState
  loadState(state: PuzzleState): void
  makeMove(move: Move): void
  relayToSecond(move: Move): void
  secondState(): PuzzleState
  secondReceivedMoves(): Move[]
  secondFinishCount(): number
  secondUndo(): void
  secondDestroy(): void
  secondCanvasSize(): { width: number; height: number; cssWidth: number; cssHeight: number }
  secondCellCenter(i: number, j: number): { x: number; y: number }
  secondCellPixel(i: number, j: number): number[]
  receivedMoves(): Move[]
  finishCount(): number
  freeze(): void
  unfreeze(): void
  setZoom(factor: number): void
  getZoom(): number
  maximize(value: number): void
  minimize(value: number): void
  destroy(): void
  canvasSize(): { width: number; height: number; cssWidth: number; cssHeight: number }
  cellCenter(i: number, j: number): { x: number; y: number }
  cellBorder(i: number, j: number): { x: number; y: number }
  pixelAt(x: number, y: number): number[]
  cellPixel(i: number, j: number): number[]
  marginPixels(): { right: number; bottom: number }
  createEditor(size: number): void
  loadEditorJson(json: PuzzleJson): void
  editorSetGridLength(value: number): void
  editorSetGridStep(value: number): void
  editorSetPalette(colors: string[]): void
  editorClear(): void
  editorUndo(): void
  loadPuzzleJson(json: PuzzleJson): void
  editorState(): PuzzleState
  editorJson(): PuzzleJson
  editorChanges(): number
  editorNodeCount(): number
  editorCanvasSize(): { width: number; height: number; cssWidth: number; cssHeight: number }
  editorCellCenter(i: number, j: number): { x: number; y: number }
  editorCellPixel(i: number, j: number): number[]
  editorMarginPixels(): { right: number; bottom: number }
  editorCursorStyle(): string
  editorDestroy(): void
}

/** Deterministic two-color pattern with varied run lengths. */
function generatedPuzzle(size: number): PuzzleJson {
  const points: number[][] = []
  const pointsAsIndex: CellIndex[][] = []
  for (let j = 0; j < size; j++) {
    const row: number[] = []
    const rowAsIndex: CellIndex[] = []
    for (let i = 0; i < size; i++) {
      const value = (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0 ? 1 : 0
      row.push(value)
      rowAsIndex.push(toCellIndex(value, 2))
    }
    points.push(row)
    pointsAsIndex.push(rowAsIndex)
  }
  const clues = computeClues(pointsAsIndex)
  const maxClues = (rows: readonly (readonly unknown[])[]): number =>
    Math.max(1, ...rows.map((row) => row.length))
  return {
    colors: ['#ffffff', '#000000'],
    settings: {
      width: size,
      height: size,
      gridLength: 5,
      horizontalNumbersLength: maxClues(clues.horizontal),
      verticalNumbersLength: maxClues(clues.vertical),
    },
    points,
    horizontalNumbers: clues.horizontal.map((row) => [...row]),
    verticalNumbers: clues.vertical.map((row) => [...row]),
  }
}

function requireElement(id: string): HTMLElement {
  const element = document.getElementById(id)
  if (element === null) {
    throw new Error(`harness container #${id} missing`)
  }
  return element
}

const container = requireElement('board')
const container2 = requireElement('board2')
const editorContainer = requireElement('editor')

let editor: Editor | null = null
let editorChangeCount = 0
let game: Nonogram | null = null
let second: Nonogram | null = null
let puzzle: PuzzleJson | null = null
let secondPuzzle: PuzzleJson | null = null
const received: Move[] = []
const secondReceived: Move[] = []
let finishes = 0
let secondFinishes = 0
container.addEventListener('receiveMove', (event) => {
  received.push((event as CustomEvent<Move>).detail)
})
container2.addEventListener('receiveMove', (event) => {
  secondReceived.push((event as CustomEvent<Move>).detail)
})

function requireGame(): Nonogram {
  if (game === null) {
    throw new Error('harness game not created')
  }
  return game
}

function canvas(): HTMLCanvasElement {
  const element = container.querySelector('canvas')
  if (element === null) {
    throw new Error('renderer canvas missing')
  }
  return element
}

function secondCanvas(): HTMLCanvasElement {
  const element = container2.querySelector('canvas')
  if (element === null) {
    throw new Error('second renderer canvas missing')
  }
  return element
}

function geometryFor(
  element: HTMLCanvasElement,
  board: PuzzleJson | null,
): { cell: number; offsetX: number; offsetY: number } {
  if (board === null) {
    throw new Error('harness puzzle not created')
  }
  const totalColumns = board.settings.horizontalNumbersLength + board.settings.width + 1
  const cell = element.clientWidth / totalColumns
  return {
    cell,
    offsetX: board.settings.horizontalNumbersLength * cell,
    offsetY: board.settings.verticalNumbersLength * cell,
  }
}

function geometry(): { cell: number; offsetX: number; offsetY: number } {
  return geometryFor(canvas(), puzzle)
}

function pixelAt(element: HTMLCanvasElement, x: number, y: number): number[] {
  const ctx = element.getContext('2d')
  if (ctx === null) {
    throw new Error('canvas context missing')
  }
  const scaleX = element.width / element.clientWidth
  const scaleY = element.height / element.clientHeight
  const data = ctx.getImageData(Math.floor(x * scaleX), Math.floor(y * scaleY), 1, 1).data
  return [data[0] ?? -1, data[1] ?? -1, data[2] ?? -1, data[3] ?? -1]
}

function requireEditor(): Editor {
  if (editor === null) {
    throw new Error('harness editor not created')
  }
  return editor
}

function editorCanvas(): HTMLCanvasElement {
  const element = editorContainer.querySelector('canvas')
  if (element === null) {
    throw new Error('editor renderer canvas missing')
  }
  return element
}

/** Blank editor puzzle: white background, black and red paint. */
function blankEditorPuzzle(size: number): PuzzleJson {
  return {
    colors: ['#ffffff', '#000000', '#ff0000'],
    settings: {
      width: size,
      height: size,
      gridLength: 5,
      horizontalNumbersLength: 1,
      verticalNumbersLength: 1,
    },
    points: Array.from({ length: size }, () => new Array<number>(size).fill(0)),
    horizontalNumbers: Array.from({ length: size }, () => []),
    verticalNumbers: Array.from({ length: size }, () => []),
  }
}

/**
 * Counts non-white pixels in the calculated-values margin: the
 * trailing column right of the board and the trailing row below
 * it. `cell` is the cell size in CSS pixels, `boardRight` /
 * `boardBottom` the board's right/bottom edge in CSS pixels.
 */
function marginPixelCounts(
  element: HTMLCanvasElement,
  cell: number,
  boardRight: number,
  boardBottom: number,
): { right: number; bottom: number } {
  const ctx = element.getContext('2d')
  if (ctx === null) {
    throw new Error('canvas context missing')
  }
  const scaleX = element.width / element.clientWidth
  const scaleY = element.height / element.clientHeight
  const count = (x: number, y: number, width: number, height: number): number => {
    const data = ctx.getImageData(
      Math.floor(x * scaleX),
      Math.floor(y * scaleY),
      Math.max(1, Math.floor(width * scaleX)),
      Math.max(1, Math.floor(height * scaleY)),
    ).data
    let found = 0
    for (let k = 0; k < data.length; k += 4) {
      if ((data[k] ?? 255) < 180 || (data[k + 1] ?? 255) < 180 || (data[k + 2] ?? 255) < 180) {
        found++
      }
    }
    return found
  }
  // Inset past the board-edge grid line, whose antialiasing
  // bleeds a gray column/row into the margin.
  return {
    right: count(boardRight + 3, 0, cell - 3, boardBottom),
    bottom: count(0, boardBottom + 3, boardRight, cell - 3),
  }
}

const harness: Harness = {
  create(size, showLiveErrors = false, lockCorrectCells = false) {
    game?.destroy()
    received.length = 0
    finishes = 0
    puzzle = generatedPuzzle(size)
    game = new Nonogram({
      container,
      showLiveErrors,
      lockCorrectCells,
      onFinish: (): void => {
        finishes++
      },
    })
    game.init(puzzle)
  },
  createWithCursor(cursor) {
    game?.destroy()
    received.length = 0
    finishes = 0
    puzzle = generatedPuzzle(20)
    game = new Nonogram({ container, cursor })
    game.init(puzzle)
  },
  cursorStyle() {
    return canvas().style.cursor
  },
  createSecond(size) {
    second?.destroy()
    secondReceived.length = 0
    secondFinishes = 0
    secondPuzzle = generatedPuzzle(size)
    second = new Nonogram({
      container: container2,
      onFinish: (): void => {
        secondFinishes++
      },
    })
    second.init(secondPuzzle)
  },
  loadMario() {
    game?.destroy()
    received.length = 0
    finishes = 0
    puzzle = JSON.parse(marioFixtureText) as PuzzleJson
    game = new Nonogram({
      container,
      showLiveErrors: true,
      onFinish: (): void => {
        finishes++
      },
    })
    game.init(puzzle)
  },
  paint(i, j) {
    requireGame().makeMove({
      action: 'PAINT',
      color: toCellIndex(1, 2),
      squares: [{ i, j, previousColor: toCellIndex(0, 2) }],
    })
  },
  mark(i, j) {
    requireGame().makeMove({
      action: 'MARK',
      color: toCellIndex(0, 2),
      squares: [{ i, j, previousColor: toCellIndex(0, 2) }],
    })
  },
  undo() {
    requireGame().undo()
  },
  redo() {
    requireGame().redo()
  },
  solve() {
    requireGame().solve()
  },
  checkResult() {
    return requireGame().check().result
  },
  getState() {
    return requireGame().getState()
  },
  loadState(state) {
    requireGame().loadState(state)
  },
  makeMove(move) {
    requireGame().makeMove(move)
  },
  relayToSecond(move) {
    if (second === null) {
      throw new Error('second harness game not created')
    }
    second.makeMove(move)
  },
  secondState() {
    if (second === null) {
      throw new Error('second harness game not created')
    }
    return second.getState()
  },
  secondReceivedMoves() {
    return secondReceived
  },
  secondFinishCount() {
    return secondFinishes
  },
  secondUndo() {
    if (second === null) {
      throw new Error('second harness game not created')
    }
    second.undo()
  },
  secondDestroy() {
    second?.destroy()
    second = null
  },
  secondCanvasSize() {
    const element = secondCanvas()
    return {
      width: element.width,
      height: element.height,
      cssWidth: element.clientWidth,
      cssHeight: element.clientHeight,
    }
  },
  secondCellCenter(i, j) {
    const { cell, offsetX, offsetY } = geometryFor(secondCanvas(), secondPuzzle)
    return { x: offsetX + (i + 0.5) * cell, y: offsetY + (j + 0.5) * cell }
  },
  secondCellPixel(i, j) {
    const center = harness.secondCellCenter(i, j)
    return pixelAt(secondCanvas(), center.x, center.y)
  },
  receivedMoves() {
    return received
  },
  finishCount() {
    return finishes
  },
  freeze() {
    requireGame().freeze()
  },
  unfreeze() {
    requireGame().unfreeze()
  },
  setZoom(factor) {
    requireGame().setZoom(factor)
  },
  getZoom() {
    return requireGame().getZoom()
  },
  maximize(value) {
    requireGame().maximize(value)
  },
  minimize(value) {
    requireGame().minimize(value)
  },
  destroy() {
    game?.destroy()
    game = null
  },
  canvasSize() {
    const element = canvas()
    return {
      width: element.width,
      height: element.height,
      cssWidth: element.clientWidth,
      cssHeight: element.clientHeight,
    }
  },
  cellCenter(i, j) {
    const { cell, offsetX, offsetY } = geometry()
    return { x: offsetX + (i + 0.5) * cell, y: offsetY + (j + 0.5) * cell }
  },
  cellBorder(i, j) {
    const { cell, offsetX, offsetY } = geometry()
    return { x: offsetX + i * cell, y: offsetY + (j + 0.5) * cell }
  },
  pixelAt(x, y) {
    return pixelAt(canvas(), x, y)
  },
  cellPixel(i, j) {
    const center = harness.cellCenter(i, j)
    return harness.pixelAt(center.x, center.y)
  },
  marginPixels() {
    if (puzzle === null) {
      throw new Error('harness puzzle not created')
    }
    const { cell, offsetX, offsetY } = geometry()
    return marginPixelCounts(
      canvas(),
      cell,
      offsetX + puzzle.settings.width * cell,
      offsetY + puzzle.settings.height * cell,
    )
  },
  createEditor(size) {
    editor?.destroy()
    editorChangeCount = 0
    editor = new Editor({
      container: editorContainer,
      onChange: (): void => {
        editorChangeCount++
      },
    })
    editor.init(blankEditorPuzzle(size))
  },
  loadEditorJson(json) {
    editor?.destroy()
    editorChangeCount = 0
    editor = new Editor({
      container: editorContainer,
      onChange: (): void => {
        editorChangeCount++
      },
    })
    editor.init(json)
  },
  editorSetGridLength(value) {
    requireEditor().setGridLength(value)
  },
  editorSetGridStep(value) {
    requireEditor().setGridStep(value)
  },
  editorSetPalette(colors) {
    requireEditor().setPalette(colors)
  },
  editorClear() {
    requireEditor().clear()
  },
  editorUndo() {
    requireEditor().undo()
  },
  loadPuzzleJson(json) {
    game?.destroy()
    received.length = 0
    finishes = 0
    puzzle = json
    game = new Nonogram({
      container,
      onFinish: (): void => {
        finishes++
      },
    })
    game.init(json)
  },
  editorState() {
    return requireEditor().getState()
  },
  editorJson() {
    return requireEditor().generateJson()
  },
  editorChanges() {
    return editorChangeCount
  },
  editorNodeCount() {
    // Every element inside the editor container, canvas included.
    return editorContainer.querySelectorAll('*').length
  },
  editorCanvasSize() {
    const element = editorCanvas()
    return {
      width: element.width,
      height: element.height,
      cssWidth: element.clientWidth,
      cssHeight: element.clientHeight,
    }
  },
  editorCellCenter(i, j) {
    const cell = editorCanvas().clientWidth / (requireEditor().getState().width + 1)
    return { x: (i + 0.5) * cell, y: (j + 0.5) * cell }
  },
  editorCellPixel(i, j) {
    const element = editorCanvas()
    const ctx = element.getContext('2d')
    if (ctx === null) {
      throw new Error('editor canvas context missing')
    }
    const center = harness.editorCellCenter(i, j)
    const scaleX = element.width / element.clientWidth
    const scaleY = element.height / element.clientHeight
    const data = ctx.getImageData(
      Math.floor(center.x * scaleX),
      Math.floor(center.y * scaleY),
      1,
      1,
    ).data
    return [data[0] ?? -1, data[1] ?? -1, data[2] ?? -1, data[3] ?? -1]
  },
  editorMarginPixels() {
    const state = requireEditor().getState()
    const cell = editorCanvas().clientWidth / (state.width + 1)
    return marginPixelCounts(editorCanvas(), cell, state.width * cell, state.height * cell)
  },
  editorCursorStyle() {
    return editorCanvas().style.cursor
  },
  editorDestroy() {
    editor?.destroy()
    editor = null
  },
}

declare global {
  interface Window {
    harness: Harness
  }
}

window.harness = harness
