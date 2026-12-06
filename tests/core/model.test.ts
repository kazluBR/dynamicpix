// tests/core/model.test.ts — Task 1.4 tests.
//
// The model is exercised through `createModel` on small hand-built
// puzzles (validated with `parsePuzzle`, Task 1.2) and on the real v1
// fixtures (`generated jsons/mario.json` and `pikachu.json`). The grid
// starts empty: `points` is the solution the player paints toward,
// not the starting state.
//
// The fixtures are imported with Vite's `?raw` suffix (the file as a
// string) instead of `node:fs`: the project has no `@types/node`, so
// `node:fs` has no type declarations under `tsc`. The suffix is typed
// by `src/vite-env.d.ts` (`vite/client`).
import { describe, expect, it } from 'vitest'
import marioText from '../../generated jsons/mario.json?raw'
import pikachuText from '../../generated jsons/pikachu.json?raw'
import { createModel } from '../../src/core/model.js'
import { parsePuzzle, toCellIndex } from '../../src/core/parse.js'
import type { CellIndex, PuzzleJson, PuzzleState } from '../../src/core/types.js'

const COLOR_COUNT = 4
const COLORS = ['#ffffff', '#000000', '#ff0000', '#0000ff']

/** Builds a blank `PuzzleJson` of the given size (all cells empty). */
function blankPuzzle(width: number, height: number): PuzzleJson {
  const raw: unknown = {
    colors: COLORS,
    settings: {
      width,
      height,
      gridLength: Math.max(width, height),
      horizontalNumbersLength: 1,
      verticalNumbersLength: 1,
    },
    points: Array.from({ length: height }, () => Array.from({ length: width }, () => 0)),
    horizontalNumbers: Array.from({ length: height }, () => []),
    verticalNumbers: Array.from({ length: width }, () => []),
  }
  return parsePuzzle(raw)
}

/** A `CellIndex` literal for the 4-color test puzzles. */
function color(index: number): CellIndex {
  return toCellIndex(index, COLOR_COUNT)
}

/** Flattens a `points` grid (row-major) into `CellIndex` values. */
function flatten(points: readonly (readonly number[])[]): CellIndex[] {
  return points.flatMap((row) => row.map((cell) => toCellIndex(cell, COLOR_COUNT)))
}

describe('createModel — initial state', () => {
  it('starts with an empty grid, no marks and historyLength 0', () => {
    const model = createModel(blankPuzzle(3, 2))
    expect(model.width).toBe(3)
    expect(model.height).toBe(2)
    expect(model.colors).toEqual(COLORS)
    expect(model.toState()).toEqual({
      cells: [color(0), color(0), color(0), color(0), color(0), color(0)],
      marks: [false, false, false, false, false, false],
      width: 3,
      height: 2,
      historyLength: 0,
    })
  })

  it('starts empty for the mario fixture', () => {
    const mario = parsePuzzle(JSON.parse(marioText) as unknown)
    const model = createModel(mario)
    expect(model.width).toBe(12)
    expect(model.height).toBe(16)
    const state = model.toState()
    expect(state.cells).toHaveLength(192)
    expect(state.cells.every((cell) => cell === 0)).toBe(true)
    expect(state.marks.every((marked) => marked === false)).toBe(true)
  })

  it('two models from the same puzzle do not share state', () => {
    const puzzle = blankPuzzle(2, 2)
    const first = createModel(puzzle)
    const second = createModel(puzzle)
    first.paint({ i: 0, j: 0 }, color(1))
    expect(first.getCell({ i: 0, j: 0 })).toBe(1)
    expect(second.getCell({ i: 0, j: 0 })).toBe(0)
  })
})

describe('paint', () => {
  it('paints a cell and returns the move with previousColor 0', () => {
    const model = createModel(blankPuzzle(3, 3))
    const move = model.paint({ i: 1, j: 2 }, color(2))
    expect(move).toEqual({
      action: 'PAINT',
      color: color(2),
      squares: [{ i: 1, j: 2, previousColor: color(0) }],
    })
    expect(model.getCell({ i: 1, j: 2 })).toBe(2)
  })

  it('painting over a painted cell reports the old color as previousColor', () => {
    const model = createModel(blankPuzzle(2, 2))
    model.paint({ i: 0, j: 0 }, color(1))
    const move = model.paint({ i: 0, j: 0 }, color(3))
    expect(move.squares).toEqual([{ i: 0, j: 0, previousColor: color(1) }])
    expect(move.color).toBe(3)
    expect(model.getCell({ i: 0, j: 0 })).toBe(3)
  })

  it('painting with the same color keeps it and reports it as previousColor', () => {
    const model = createModel(blankPuzzle(2, 2))
    model.paint({ i: 1, j: 1 }, color(2))
    const move = model.paint({ i: 1, j: 1 }, color(2))
    expect(move.squares).toEqual([{ i: 1, j: 1, previousColor: color(2) }])
    expect(model.getCell({ i: 1, j: 1 })).toBe(2)
  })

  it('painting with color 0 erases the cell', () => {
    const model = createModel(blankPuzzle(2, 2))
    model.paint({ i: 0, j: 1 }, color(1))
    const move = model.paint({ i: 0, j: 1 }, color(0))
    expect(move.squares).toEqual([{ i: 0, j: 1, previousColor: color(1) }])
    expect(model.getCell({ i: 0, j: 1 })).toBe(0)
  })

  it('painting does not touch the marks layer', () => {
    const model = createModel(blankPuzzle(2, 2))
    model.mark({ i: 1, j: 0 })
    model.paint({ i: 1, j: 0 }, color(1))
    expect(model.toState().marks).toEqual([false, true, false, false])
    expect(model.getCell({ i: 1, j: 0 })).toBe(1)
  })

  it('rejects a color index outside this puzzle colors', () => {
    const model = createModel(blankPuzzle(2, 2))
    expect(() => model.paint({ i: 0, j: 0 }, toCellIndex(7, 8))).toThrowError(RangeError)
  })

  it('rejects out-of-grid positions', () => {
    const model = createModel(blankPuzzle(2, 2))
    expect(() => model.paint({ i: 2, j: 0 }, color(1))).toThrowError(RangeError)
    expect(() => model.paint({ i: 0, j: 2 }, color(1))).toThrowError(RangeError)
    expect(() => model.paint({ i: -1, j: 0 }, color(1))).toThrowError(RangeError)
    expect(() => model.getCell({ i: 0, j: -1 })).toThrowError(RangeError)
  })
})

describe('mark / unmark', () => {
  it('marks a cell without changing its color', () => {
    const model = createModel(blankPuzzle(2, 2))
    model.paint({ i: 0, j: 0 }, color(1))
    const move = model.mark({ i: 0, j: 0 })
    expect(move).toEqual({
      action: 'MARK',
      color: color(1),
      squares: [{ i: 0, j: 0, previousColor: color(1) }],
    })
    expect(model.toState().marks).toEqual([true, false, false, false])
    expect(model.getCell({ i: 0, j: 0 })).toBe(1)
  })

  it('marking an already marked cell keeps the mark and still returns a move', () => {
    const model = createModel(blankPuzzle(2, 2))
    model.mark({ i: 1, j: 1 })
    const move = model.mark({ i: 1, j: 1 })
    expect(move.action).toBe('MARK')
    expect(model.toState().marks).toEqual([false, false, false, true])
  })

  it('unmarks a marked cell', () => {
    const model = createModel(blankPuzzle(2, 2))
    model.mark({ i: 1, j: 0 })
    const move = model.unmark({ i: 1, j: 0 })
    expect(move).toEqual({
      action: 'UNMARK',
      color: color(0),
      squares: [{ i: 1, j: 0, previousColor: color(0) }],
    })
    expect(model.toState().marks).toEqual([false, false, false, false])
  })

  it('unmarking an unmarked cell is a no-op that still returns a move', () => {
    const model = createModel(blankPuzzle(2, 2))
    const move = model.unmark({ i: 0, j: 1 })
    expect(move.action).toBe('UNMARK')
    expect(move.squares).toEqual([{ i: 0, j: 1, previousColor: color(0) }])
    expect(model.toState().marks).toEqual([false, false, false, false])
  })

  it('rejects out-of-grid positions', () => {
    const model = createModel(blankPuzzle(2, 2))
    expect(() => model.mark({ i: 2, j: 1 })).toThrowError(RangeError)
    expect(() => model.unmark({ i: 1, j: 2 })).toThrowError(RangeError)
  })
})

describe('toState / loadState', () => {
  it('round-trips painted cells and marks exactly', () => {
    const puzzle = blankPuzzle(3, 3)
    const model = createModel(puzzle)
    model.paint({ i: 0, j: 0 }, color(1))
    model.paint({ i: 2, j: 2 }, color(3))
    model.mark({ i: 1, j: 1 })
    model.mark({ i: 2, j: 0 })
    const state = model.toState()

    const restored = createModel(puzzle)
    restored.loadState(state)
    expect(restored.toState()).toEqual(state)
    expect(restored.getCell({ i: 0, j: 0 })).toBe(1)
    expect(restored.getCell({ i: 2, j: 2 })).toBe(3)
    expect(restored.toState().marks).toEqual([
      false,
      false,
      true,
      false,
      true,
      false,
      false,
      false,
      false,
    ])
  })

  it('loadState replaces the current grid and marks', () => {
    const puzzle = blankPuzzle(2, 2)
    const model = createModel(puzzle)
    const empty = model.toState()
    model.paint({ i: 0, j: 0 }, color(2))
    model.mark({ i: 1, j: 1 })
    model.loadState(empty)
    expect(model.toState()).toEqual(empty)
  })

  it('round-trips a 1x1 grid', () => {
    const puzzle = blankPuzzle(1, 1)
    const model = createModel(puzzle)
    model.paint({ i: 0, j: 0 }, color(3))
    model.mark({ i: 0, j: 0 })
    const state = model.toState()
    const restored = createModel(puzzle)
    restored.loadState(state)
    expect(restored.toState()).toEqual(state)
    expect(restored.getCell({ i: 0, j: 0 })).toBe(3)
  })

  it('round-trips a 30x30 grid', () => {
    const puzzle = blankPuzzle(30, 30)
    const model = createModel(puzzle)
    model.paint({ i: 0, j: 0 }, color(1))
    model.paint({ i: 29, j: 29 }, color(2))
    model.paint({ i: 15, j: 15 }, color(3))
    model.mark({ i: 0, j: 29 })
    model.mark({ i: 29, j: 0 })
    const state = model.toState()
    expect(state.cells).toHaveLength(900)
    expect(state.marks).toHaveLength(900)
    const restored = createModel(puzzle)
    restored.loadState(state)
    expect(restored.toState()).toEqual(state)
    expect(restored.getCell({ i: 29, j: 29 })).toBe(2)
    expect(restored.getCell({ i: 15, j: 15 })).toBe(3)
  })

  it('reproduces the solution grid of mario.json when every cell is painted with its solution color', () => {
    const mario = parsePuzzle(JSON.parse(marioText) as unknown)
    const model = createModel(mario)
    for (let j = 0; j < mario.settings.height; j++) {
      for (let i = 0; i < mario.settings.width; i++) {
        const row = mario.points[j]
        const point = row === undefined ? undefined : row[i]
        model.paint({ i, j }, toCellIndex(point ?? 0, mario.colors.length))
      }
    }
    expect(model.toState().cells).toEqual(flatten(mario.points))
    expect(model.toState().marks.every((marked) => marked === false)).toBe(true)
  })

  it('reproduces the solution grid of pikachu.json when every cell is painted with its solution color', () => {
    const pikachu = parsePuzzle(JSON.parse(pikachuText) as unknown)
    const model = createModel(pikachu)
    for (let j = 0; j < pikachu.settings.height; j++) {
      for (let i = 0; i < pikachu.settings.width; i++) {
        const row = pikachu.points[j]
        const point = row === undefined ? undefined : row[i]
        model.paint({ i, j }, toCellIndex(point ?? 0, pikachu.colors.length))
      }
    }
    expect(model.toState().cells).toEqual(flatten(pikachu.points))
  })

  it('rejects a state of other dimensions', () => {
    const model = createModel(blankPuzzle(2, 2))
    const other = createModel(blankPuzzle(3, 3)).toState()
    expect(() => model.loadState(other)).toThrowError(RangeError)
  })

  it('rejects a state with the wrong number of cells', () => {
    const model = createModel(blankPuzzle(3, 2))
    const broken: PuzzleState = {
      cells: [color(1)],
      marks: [false],
      width: 3,
      height: 2,
      historyLength: 0,
    }
    expect(() => model.loadState(broken)).toThrowError(RangeError)
  })

  it('rejects a state cell with a color outside this puzzle colors', () => {
    const model = createModel(blankPuzzle(2, 2))
    const broken: PuzzleState = {
      cells: [color(0), color(0), color(0), toCellIndex(7, 8)],
      marks: [false, false, false, false],
      width: 2,
      height: 2,
      historyLength: 0,
    }
    expect(() => model.loadState(broken)).toThrowError(RangeError)
  })
})
