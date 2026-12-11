// tests/core/validate.test.ts — Task 1.5 tests.
//
// Validation is exercised on small hand-built puzzles (validated
// with `parsePuzzle`, Task 1.2) and on the real v1 fixtures
// (`generated jsons/mario.json` and `pikachu.json`). The three
// statuses follow the v1 rules (`src/legacy/nonogram.js`, `#validate`
// and `check`): a line is `valid` when every cell matches the
// solution, `invalid` when a cell is painted with the wrong color,
// and `incomplete` when no cell is wrongly painted but a cell is
// still empty where the solution has a color. Marks are ignored by
// validation, exactly as in v1 (neither `#validate` nor `check()`
// reads the mark overlay).
//
// The fixtures are imported with Vite's `?raw` suffix (the file as a
// string) instead of `node:fs`: the project has no `@types/node`, so
// `node:fs` has no type declarations under `tsc`. The suffix is typed
// by `src/vite-env.d.ts` (`vite/client`).
import { describe, expect, it } from 'vitest'
import marioText from '../../generated jsons/mario.json?raw'
import { assertDefined } from '../../src/core/assert.js'
import { createModel } from '../../src/core/model.js'
import type { PuzzleModel } from '../../src/core/model.js'
import { parsePuzzle, toCellIndex } from '../../src/core/parse.js'
import type { CellPosition, PuzzleJson, ValidationReport } from '../../src/core/types.js'
import { validateAll, validateCell } from '../../src/core/validate.js'

const COLOR_COUNT = 4
const COLORS = ['#ffffff', '#000000', '#ff0000', '#0000ff']

/** A `CellIndex` literal for the 4-color test puzzles. */
function color(index: number): ReturnType<typeof toCellIndex> {
  return toCellIndex(index, COLOR_COUNT)
}

/**
 * Builds a `PuzzleJson` from a points grid (row-major, 0 = empty).
 * The clue fields are empty arrays, as in the model tests: the model
 * does not read them, and `createModel` only needs colors, settings
 * and points.
 */
function puzzleFromPoints(points: readonly (readonly number[])[]): PuzzleJson {
  const firstRow = points[0]
  assertDefined(firstRow, 'points[0]')
  const width = firstRow.length
  const height = points.length
  const raw: unknown = {
    colors: COLORS,
    settings: {
      width,
      height,
      gridLength: Math.max(width, height),
      horizontalNumbersLength: 1,
      verticalNumbersLength: 1,
    },
    points,
    horizontalNumbers: Array.from({ length: height }, () => []),
    verticalNumbers: Array.from({ length: width }, () => []),
  }
  return parsePuzzle(raw)
}

/** The 3x3 "X" puzzle: 1s on both diagonals, 0s elsewhere. */
function xPuzzle(): PuzzleJson {
  return puzzleFromPoints([
    [1, 0, 1],
    [0, 1, 0],
    [1, 0, 1],
  ])
}

/** Paints every cell of `model` with its solution color. */
function paintSolution(model: PuzzleModel, puzzle: PuzzleJson): void {
  for (let j = 0; j < puzzle.settings.height; j++) {
    // Explicit annotations (see `model.ts`): without them, `tsc`
    // reports TS7022 for the indexed access after `assertDefined`.
    const row: number[] | undefined = puzzle.points[j]
    assertDefined(row, `points[${j}]`)
    for (let i = 0; i < puzzle.settings.width; i++) {
      const point: number | undefined = row[i]
      assertDefined(point, `points[${j}][${i}]`)
      model.paint({ i, j }, toCellIndex(point, puzzle.colors.length))
    }
  }
}

/**
 * The v1 `check()` error condition, computed from the model state:
 * a cell counts as an error exactly when it is painted (non-zero)
 * with a color different from the solution. Unpainted cells never
 * count, even where the solution has a color.
 */
function v1ErrorPositions(model: PuzzleModel, puzzle: PuzzleJson): CellPosition[] {
  const errors: CellPosition[] = []
  const state = model.toState()
  for (let j = 0; j < puzzle.settings.height; j++) {
    const row: number[] | undefined = puzzle.points[j]
    assertDefined(row, `points[${j}]`)
    for (let i = 0; i < puzzle.settings.width; i++) {
      const cell = state.cells[j * puzzle.settings.width + i]
      const solution: number | undefined = row[i]
      assertDefined(cell, `state.cells[${j * puzzle.settings.width + i}]`)
      assertDefined(solution, `points[${j}][${i}]`)
      if (cell !== 0 && cell !== solution) {
        errors.push({ i, j })
      }
    }
  }
  return errors
}

/** Merges per-cell `validateCell` reports the way `validateAll` does. */
function mergeCellReports(model: PuzzleModel): ValidationReport {
  const invalidRows = new Set<number>()
  const invalidColumns = new Set<number>()
  let allValid = true
  for (let j = 0; j < model.height; j++) {
    for (let i = 0; i < model.width; i++) {
      const report = validateCell(model, { i, j })
      for (const row of report.invalidRows) {
        invalidRows.add(row)
      }
      for (const column of report.invalidColumns) {
        invalidColumns.add(column)
      }
      if (report.result !== 'valid') {
        allValid = false
      }
    }
  }
  const rows = [...invalidRows].sort()
  const columns = [...invalidColumns].sort()
  return {
    result: rows.length > 0 || columns.length > 0 ? 'invalid' : allValid ? 'valid' : 'incomplete',
    invalidRows: rows,
    invalidColumns: columns,
  }
}

describe('validateCell — empty grid', () => {
  it('reports incomplete, with no invalid row or column', () => {
    const model = createModel(xPuzzle())
    expect(validateCell(model, { i: 1, j: 1 })).toEqual({
      result: 'incomplete',
      invalidRows: [],
      invalidColumns: [],
    })
  })
})

describe('validateCell — valid lines', () => {
  it('reports valid when the row and the column both match the solution', () => {
    const model = createModel(xPuzzle())
    // Row 0 is [1, 0, 1] and column 1 is [0, 1, 0]: paint both fully.
    model.paint({ i: 0, j: 0 }, color(1))
    model.paint({ i: 2, j: 0 }, color(1))
    model.paint({ i: 1, j: 1 }, color(1))
    expect(validateCell(model, { i: 1, j: 0 })).toEqual({
      result: 'valid',
      invalidRows: [],
      invalidColumns: [],
    })
  })

  it('reports incomplete when the row is valid but the column is not finished', () => {
    const model = createModel(xPuzzle())
    model.paint({ i: 0, j: 0 }, color(1))
    model.paint({ i: 2, j: 0 }, color(1))
    // Row 0 now matches the solution; column 1 still misses (1, 1).
    expect(validateCell(model, { i: 1, j: 0 })).toEqual({
      result: 'incomplete',
      invalidRows: [],
      invalidColumns: [],
    })
  })
})

describe('validateCell — invalid lines', () => {
  it('reports invalid for the row and the column of a wrongly painted cell', () => {
    const model = createModel(xPuzzle())
    model.paint({ i: 1, j: 1 }, color(2))
    expect(validateCell(model, { i: 1, j: 1 })).toEqual({
      result: 'invalid',
      invalidRows: [1],
      invalidColumns: [1],
    })
  })

  it('reports invalid when a cell is painted where the solution is empty', () => {
    const model = createModel(xPuzzle())
    // Solution at (1, 0) is 0; painting it is a v1 check() error.
    model.paint({ i: 1, j: 0 }, color(1))
    expect(validateCell(model, { i: 1, j: 0 })).toEqual({
      result: 'invalid',
      invalidRows: [0],
      invalidColumns: [1],
    })
  })

  it('reports only the invalid line when the other line is fine', () => {
    const model = createModel(xPuzzle())
    model.paint({ i: 0, j: 0 }, color(1))
    model.paint({ i: 2, j: 0 }, color(1))
    // Row 0 is valid. Painting (0, 1) wrong invalidates row 1 and
    // column 0; validating a cell of row 0 reports neither.
    model.paint({ i: 0, j: 1 }, color(1))
    expect(validateCell(model, { i: 1, j: 0 })).toEqual({
      result: 'incomplete',
      invalidRows: [],
      invalidColumns: [],
    })
    expect(validateCell(model, { i: 0, j: 1 })).toEqual({
      result: 'invalid',
      invalidRows: [1],
      invalidColumns: [0],
    })
  })
})

describe('validateCell — marks', () => {
  it('ignores marks: a marked cell where the solution has a color stays incomplete, not invalid', () => {
    const model = createModel(xPuzzle())
    model.mark({ i: 1, j: 1 })
    expect(validateCell(model, { i: 1, j: 1 })).toEqual({
      result: 'incomplete',
      invalidRows: [],
      invalidColumns: [],
    })
  })

  it('ignores marks: marking a cell where the solution is empty keeps the line valid', () => {
    const model = createModel(xPuzzle())
    model.paint({ i: 0, j: 0 }, color(1))
    model.paint({ i: 2, j: 0 }, color(1))
    model.paint({ i: 1, j: 1 }, color(1))
    model.mark({ i: 1, j: 0 })
    expect(validateCell(model, { i: 1, j: 0 })).toEqual({
      result: 'valid',
      invalidRows: [],
      invalidColumns: [],
    })
  })
})

describe('validateCell — bounds', () => {
  it('throws RangeError for an out-of-grid position', () => {
    const model = createModel(xPuzzle())
    expect(() => validateCell(model, { i: 3, j: 0 })).toThrow(RangeError)
    expect(() => validateCell(model, { i: 0, j: -1 })).toThrow(RangeError)
  })
})

describe('validateAll', () => {
  it('reports incomplete with no invalid lines on an empty grid', () => {
    const model = createModel(xPuzzle())
    expect(validateAll(model)).toEqual({
      result: 'incomplete',
      invalidRows: [],
      invalidColumns: [],
    })
  })

  it('reports valid when the whole grid matches the solution', () => {
    const puzzle = xPuzzle()
    const model = createModel(puzzle)
    paintSolution(model, puzzle)
    expect(validateAll(model)).toEqual({
      result: 'valid',
      invalidRows: [],
      invalidColumns: [],
    })
  })

  it('reports invalid with exactly the error row and column for a full grid with 1 error', () => {
    const puzzle = xPuzzle()
    const model = createModel(puzzle)
    paintSolution(model, puzzle)
    model.paint({ i: 2, j: 1 }, color(1))
    expect(validateAll(model)).toEqual({
      result: 'invalid',
      invalidRows: [1],
      invalidColumns: [2],
    })
  })

  it('reports incomplete for a partially painted grid with no wrong paint', () => {
    const puzzle = xPuzzle()
    const model = createModel(puzzle)
    paintSolution(model, puzzle)
    // Erase one correct cell: the grid is unfinished, not wrong.
    model.paint({ i: 0, j: 0 }, color(0))
    expect(validateAll(model)).toEqual({
      result: 'incomplete',
      invalidRows: [],
      invalidColumns: [],
    })
  })

  it('lists every invalid row and column when several cells are wrong', () => {
    const puzzle = xPuzzle()
    const model = createModel(puzzle)
    paintSolution(model, puzzle)
    model.paint({ i: 0, j: 1 }, color(1))
    model.paint({ i: 2, j: 2 }, color(2))
    expect(validateAll(model)).toEqual({
      result: 'invalid',
      invalidRows: [1, 2],
      invalidColumns: [0, 2],
    })
  })
})

describe('validateCell and validateAll agree', () => {
  it('merging every validateCell report equals validateAll on a mixed grid', () => {
    const model = createModel(xPuzzle())
    model.paint({ i: 0, j: 0 }, color(1))
    model.paint({ i: 1, j: 1 }, color(2))
    model.paint({ i: 2, j: 2 }, color(1))
    expect(mergeCellReports(model)).toEqual(validateAll(model))
    expect(validateAll(model)).toEqual({
      result: 'invalid',
      invalidRows: [1],
      invalidColumns: [1],
    })
  })

  it('merging every validateCell report equals validateAll on an empty grid', () => {
    const model = createModel(xPuzzle())
    expect(mergeCellReports(model)).toEqual(validateAll(model))
  })

  it('merging every validateCell report equals validateAll on a solved grid', () => {
    const puzzle = xPuzzle()
    const model = createModel(puzzle)
    paintSolution(model, puzzle)
    expect(mergeCellReports(model)).toEqual(validateAll(model))
  })
})

describe('agreement with v1 check()', () => {
  it('v1 errors and v2 invalid lines match on an empty grid', () => {
    const puzzle = xPuzzle()
    const model = createModel(puzzle)
    expect(v1ErrorPositions(model, puzzle)).toEqual([])
    expect(validateAll(model).result).toBe('incomplete')
  })

  it('v1 errors and v2 invalid lines match for one wrongly painted cell', () => {
    const puzzle = xPuzzle()
    const model = createModel(puzzle)
    model.paint({ i: 1, j: 2 }, color(3))
    expect(v1ErrorPositions(model, puzzle)).toEqual([{ i: 1, j: 2 }])
    expect(validateAll(model)).toEqual({
      result: 'invalid',
      invalidRows: [2],
      invalidColumns: [1],
    })
  })

  it('v1 errors and v2 invalid lines match for a solved grid with 1 error', () => {
    const puzzle = xPuzzle()
    const model = createModel(puzzle)
    paintSolution(model, puzzle)
    model.paint({ i: 0, j: 2 }, color(2))
    expect(v1ErrorPositions(model, puzzle)).toEqual([{ i: 0, j: 2 }])
    expect(validateAll(model).result).toBe('invalid')
  })

  it('v1 errors and v2 invalid lines match for the mario fixture', () => {
    const mario = parsePuzzle(JSON.parse(marioText) as unknown)
    const model = createModel(mario)
    // Solved: no v1 errors, v2 valid.
    paintSolution(model, mario)
    expect(v1ErrorPositions(model, mario)).toEqual([])
    expect(validateAll(model).result).toBe('valid')
    // One wrong cell: one v1 error, v2 invalid on that row and column.
    // The solution at (5, 3) is 3, so painting color 1 is wrong.
    model.paint({ i: 5, j: 3 }, toCellIndex(1, mario.colors.length))
    expect(v1ErrorPositions(model, mario)).toEqual([{ i: 5, j: 3 }])
    expect(validateAll(model)).toEqual({
      result: 'invalid',
      invalidRows: [3],
      invalidColumns: [5],
    })
  })
})

describe('validateAll — 1x1 grids', () => {
  it('reports incomplete on an empty 1x1 whose solution is painted', () => {
    const model = createModel(puzzleFromPoints([[1]]))
    expect(validateAll(model)).toEqual({
      result: 'incomplete',
      invalidRows: [],
      invalidColumns: [],
    })
    model.paint({ i: 0, j: 0 }, color(1))
    expect(validateAll(model)).toEqual({
      result: 'valid',
      invalidRows: [],
      invalidColumns: [],
    })
  })

  it('reports valid on an empty 1x1 whose solution is empty', () => {
    const model = createModel(puzzleFromPoints([[0]]))
    expect(validateAll(model)).toEqual({
      result: 'valid',
      invalidRows: [],
      invalidColumns: [],
    })
  })
})

describe('getSolutionCell — model extension for validation', () => {
  it('returns the solution color and is not changed by painting', () => {
    const puzzle = xPuzzle()
    const model = createModel(puzzle)
    expect(model.getSolutionCell({ i: 0, j: 0 })).toBe(1)
    expect(model.getSolutionCell({ i: 1, j: 0 })).toBe(0)
    model.paint({ i: 0, j: 0 }, color(2))
    model.paint({ i: 1, j: 0 }, color(1))
    expect(model.getSolutionCell({ i: 0, j: 0 })).toBe(1)
    expect(model.getSolutionCell({ i: 1, j: 0 })).toBe(0)
  })

  it('throws RangeError for an out-of-grid position', () => {
    const model = createModel(xPuzzle())
    expect(() => model.getSolutionCell({ i: 3, j: 0 })).toThrow(RangeError)
  })
})
