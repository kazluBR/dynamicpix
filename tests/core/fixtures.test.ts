// tests/core/fixtures.test.ts — Task 1.7 tests.
//
// The fixtures in `tests/fixtures/` are the real v1 puzzles, copied
// byte-for-byte from `generated jsons/`, plus a v1 saved state
// generated from the legacy `getState` format (see `state-v1.json`).
// This integration test proves the v2 model solves and validates the
// real puzzles without touching the DOM: parse the fixture, build the
// model, play the solution, validate, undo/redo through `History`,
// and round-trip `getState` / `loadState` — including loading a state
// saved in the v1 string format.
//
// The fixtures are imported with Vite's `?raw` suffix (the file as a
// string) instead of `node:fs`: the project has no `@types/node`, so
// `node:fs` has no type declarations under `tsc`. The suffix is typed
// by `src/vite-env.d.ts` (`vite/client`).
import { describe, expect, it } from 'vitest'
import marioOriginalText from '../../generated jsons/mario.json?raw'
import pikachuOriginalText from '../../generated jsons/pikachu.json?raw'
import { computeClues } from '../../src/core/clues.js'
import { History } from '../../src/core/history.js'
import { createModel } from '../../src/core/model.js'
import { parsePuzzle, toCellIndex } from '../../src/core/parse.js'
import type { CellIndex, CellPosition, PuzzleJson, PuzzleState } from '../../src/core/types.js'
import { validateAll } from '../../src/core/validate.js'
import marioFixtureText from '../fixtures/mario.json?raw'
import pikachuFixtureText from '../fixtures/pikachu.json?raw'
import stateV1Text from '../fixtures/state-v1.json?raw'

/** The two real v1 puzzles, as copied into `tests/fixtures/`. */
const puzzles = [
  { name: 'mario', text: marioFixtureText },
  { name: 'pikachu', text: pikachuFixtureText },
]

/** A cell position together with the color to paint there. */
interface PaintedCell extends CellPosition {
  readonly color: CellIndex
}

/** Finds the first cell whose solution color is not empty (0). */
function firstPaintedCell(puzzle: PuzzleJson): PaintedCell {
  for (let j = 0; j < puzzle.settings.height; j++) {
    for (let i = 0; i < puzzle.settings.width; i++) {
      const point = puzzle.points[j]?.[i] ?? 0
      if (point !== 0) {
        return { i, j, color: toCellIndex(point, puzzle.colors.length) }
      }
    }
  }
  throw new Error('puzzle has no painted cell in its solution')
}

/** Finds the first cell whose solution color is empty (0). */
function firstEmptyCell(puzzle: PuzzleJson): CellPosition {
  for (let j = 0; j < puzzle.settings.height; j++) {
    for (let i = 0; i < puzzle.settings.width; i++) {
      const point = puzzle.points[j]?.[i] ?? 0
      if (point === 0) {
        return { i, j }
      }
    }
  }
  throw new Error('puzzle has no empty cell in its solution')
}

/** Paints every cell with its solution color. */
function solve(model: ReturnType<typeof createModel>, puzzle: PuzzleJson): void {
  for (let j = 0; j < puzzle.settings.height; j++) {
    for (let i = 0; i < puzzle.settings.width; i++) {
      const point = puzzle.points[j]?.[i] ?? 0
      model.paint({ i, j }, toCellIndex(point, puzzle.colors.length))
    }
  }
}

describe('fixtures are byte-for-byte copies of the v1 examples', () => {
  it('mario.json matches generated jsons/mario.json', () => {
    expect(marioFixtureText).toBe(marioOriginalText)
  })

  it('pikachu.json matches generated jsons/pikachu.json', () => {
    expect(pikachuFixtureText).toBe(pikachuOriginalText)
  })
})

describe.each(puzzles)('model integration — $name', ({ text }) => {
  const raw: unknown = JSON.parse(text)
  const puzzle = parsePuzzle(raw)

  it('parses and reproduces the stored clues', () => {
    expect(puzzle).toEqual(raw)
    const points = puzzle.points.map((row) =>
      row.map((point) => toCellIndex(point, puzzle.colors.length)),
    )
    const clues = computeClues(points)
    expect(clues.horizontal).toEqual(puzzle.horizontalNumbers)
    expect(clues.vertical).toEqual(puzzle.verticalNumbers)
  })

  it('solves the puzzle by painting every cell and validates it', () => {
    const model = createModel(puzzle)
    solve(model, puzzle)
    expect(validateAll(model)).toEqual({ result: 'valid', invalidRows: [], invalidColumns: [] })
  })

  it('undoes and redoes moves through History and the model', () => {
    const model = createModel(puzzle)
    const history = new History()
    history.push(model.toState())
    const cell = firstPaintedCell(puzzle)
    model.paint(cell, cell.color)
    history.push(model.toState())
    expect(model.getCell(cell)).toBe(cell.color)

    const undone = history.undo()
    expect(undone).not.toBeNull()
    if (undone !== null) {
      model.loadState(undone)
    }
    expect(model.getCell(cell)).toBe(toCellIndex(0, puzzle.colors.length))

    const redone = history.redo()
    expect(redone).not.toBeNull()
    if (redone !== null) {
      model.loadState(redone)
    }
    expect(model.getCell(cell)).toBe(cell.color)
  })

  it('round-trips getState/loadState, including marks', () => {
    const model = createModel(puzzle)
    solve(model, puzzle)
    // Marks are an independent layer: marking an empty cell must
    // survive the round-trip and must not affect validation.
    const empty = firstEmptyCell(puzzle)
    model.mark(empty)
    const state = model.toState()

    const restored = createModel(puzzle)
    restored.loadState(state)
    expect(restored.toState()).toEqual(state)
    expect(validateAll(restored)).toEqual({ result: 'valid', invalidRows: [], invalidColumns: [] })
  })
})

/**
 * Reads the fields out of the parsed `state-v1.json` object, with
 * runtime narrowing instead of a cast.
 */
function readV1Fixture(text: string): { origin: string; puzzle: string; state: string } {
  const saved: unknown = JSON.parse(text)
  if (
    typeof saved !== 'object' ||
    saved === null ||
    !('origin' in saved) ||
    !('puzzle' in saved) ||
    !('state' in saved)
  ) {
    throw new Error('state-v1.json must be an object with origin, puzzle and state')
  }
  const { origin, puzzle, state } = saved
  if (typeof origin !== 'string' || typeof puzzle !== 'string' || typeof state !== 'string') {
    throw new Error('state-v1.json fields must be strings')
  }
  return { origin, puzzle, state }
}

/**
 * Parses a v1 saved state — the string `Nonogram#getState` produces
 * (`src/legacy/nonogram.js`): color index + ',' per cell, ';' per
 * row — into a v2 `PuzzleState`. Marks are not part of a v1 saved
 * state (`getState` records only cell colors), so every mark is
 * `false`. Mirrors how v1 `loadState` reads the string back
 * (`state.split(';')`, then `split(',')` per row).
 */
function parseV1State(
  state: string,
  width: number,
  height: number,
  colorCount: number,
): PuzzleState {
  const rows = state.split(';').filter((row) => row.length > 0)
  if (rows.length !== height) {
    throw new Error(`v1 state has ${rows.length} rows, expected ${height}.`)
  }
  const cells: CellIndex[] = []
  for (const row of rows) {
    const values = row.split(',').filter((value) => value.length > 0)
    if (values.length !== width) {
      throw new Error(`v1 state row has ${values.length} cells, expected ${width}.`)
    }
    for (const value of values) {
      cells.push(toCellIndex(Number(value), colorCount))
    }
  }
  return {
    cells,
    marks: Array.from({ length: width * height }, () => false),
    width,
    height,
    historyLength: 0,
  }
}

/**
 * Serializes a model back to the v1 `getState` string, so the test
 * can prove a v1 state survives a round-trip through the v2 model
 * byte-for-byte.
 */
function toV1StateString(model: ReturnType<typeof createModel>): string {
  let state = ''
  for (let j = 0; j < model.height; j++) {
    for (let i = 0; i < model.width; i++) {
      state += `${model.getCell({ i, j })},`
    }
    state += ';'
  }
  return state
}

describe('state-v1.json — a v1 saved state loads into the v2 model', () => {
  const fixture = readV1Fixture(stateV1Text)
  const mario = parsePuzzle(JSON.parse(marioFixtureText) as unknown)

  it('documents its origin and names the mario puzzle', () => {
    expect(fixture.puzzle).toBe('mario')
    expect(fixture.origin).toContain('Nonogram#getState')
    expect(fixture.origin).toContain('src/legacy/nonogram.js')
  })

  it('loads into a fresh mario model with the scripted cells', () => {
    const model = createModel(mario)
    model.loadState(
      parseV1State(fixture.state, mario.settings.width, mario.settings.height, mario.colors.length),
    )
    // Rows 0-2 painted as the solution.
    expect(model.getCell({ i: 3, j: 0 })).toBe(toCellIndex(1, mario.colors.length))
    expect(model.getCell({ i: 8, j: 2 })).toBe(toCellIndex(3, mario.colors.length))
    // Row 3 painted up to column 5, then empty.
    expect(model.getCell({ i: 5, j: 3 })).toBe(toCellIndex(3, mario.colors.length))
    expect(model.getCell({ i: 6, j: 3 })).toBe(toCellIndex(0, mario.colors.length))
    // The one wrong cell: (0, 4) painted with color 1, solution 0.
    expect(model.getCell({ i: 0, j: 4 })).toBe(toCellIndex(1, mario.colors.length))
    // Everything else untouched.
    expect(model.getCell({ i: 0, j: 5 })).toBe(toCellIndex(0, mario.colors.length))
    // A v1 saved state carries no marks.
    expect(model.toState().marks.every((mark) => mark === false)).toBe(true)
  })

  it('validates as one invalid row and one invalid column', () => {
    const model = createModel(mario)
    model.loadState(
      parseV1State(fixture.state, mario.settings.width, mario.settings.height, mario.colors.length),
    )
    expect(validateAll(model)).toEqual({ result: 'invalid', invalidRows: [4], invalidColumns: [0] })
  })

  it('round-trips back to the exact v1 string', () => {
    const model = createModel(mario)
    model.loadState(
      parseV1State(fixture.state, mario.settings.width, mario.settings.height, mario.colors.length),
    )
    expect(toV1StateString(model)).toBe(fixture.state)
  })

  it('rejects a malformed v1 state string', () => {
    expect(() =>
      parseV1State('0,0,;', mario.settings.width, mario.settings.height, 4),
    ).toThrowError(Error)
  })
})
