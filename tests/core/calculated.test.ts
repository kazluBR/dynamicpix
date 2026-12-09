// tests/core/calculated.test.ts — calculated values (Task 5.3).
//
// The v1 `#refreshCalculatedValues` counted the horizontal and
// vertical runs of the hovered cell's color through that cell,
// including the drag-preview auxiliary layer. These tests pin the
// shared core computation both renderers draw: runs at the board
// edges, empty-cell runs, other colors interrupting a run, marks
// ignored, and the preview overlay extending (paint) or breaking
// (erase) a run before the gesture commits.
import { describe, expect, it } from 'vitest'
import { computeCalculatedValues } from '../../src/core/calculated.js'
import { createModel } from '../../src/core/model.js'
import type { PuzzleModel } from '../../src/core/model.js'
import { toCellIndex } from '../../src/core/parse.js'
import type { CellIndex, PuzzleJson } from '../../src/core/types.js'

const COLORS = ['#ffffff', '#000000', '#ff0000']

function color(index: number): CellIndex {
  return toCellIndex(index, COLORS.length)
}

/** A model whose current grid is `cells` (painted over an empty solution). */
function modelFromCells(cells: readonly (readonly number[])[]): PuzzleModel {
  const height = cells.length
  const width = cells[0]?.length ?? 0
  const puzzle: PuzzleJson = {
    colors: COLORS,
    settings: {
      width,
      height,
      gridLength: 5,
      horizontalNumbersLength: 1,
      verticalNumbersLength: 1,
    },
    points: Array.from({ length: height }, () => new Array<number>(width).fill(0)),
    horizontalNumbers: Array.from({ length: height }, () => []),
    verticalNumbers: Array.from({ length: width }, () => []),
  }
  const model = createModel(puzzle)
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const value = cells[j]?.[i] ?? 0
      if (value !== 0) {
        model.paint({ i, j }, color(value))
      }
    }
  }
  return model
}

describe('computeCalculatedValues', () => {
  it('counts the runs through a painted cell', () => {
    const model = modelFromCells([
      [0, 1, 0, 0, 0],
      [1, 1, 1, 0, 0],
      [0, 1, 0, 0, 0],
      [0, 1, 0, 0, 0],
    ])
    expect(computeCalculatedValues(model, { i: 1, j: 1 })).toEqual({
      horizontal: 3,
      vertical: 4,
      color: color(1),
    })
  })

  it('counts runs touching the board edges', () => {
    const model = modelFromCells([
      [1, 1, 1],
      [1, 0, 0],
      [1, 0, 0],
    ])
    expect(computeCalculatedValues(model, { i: 0, j: 0 })).toEqual({
      horizontal: 3,
      vertical: 3,
      color: color(1),
    })
    expect(computeCalculatedValues(model, { i: 2, j: 0 }).horizontal).toBe(3)
    expect(computeCalculatedValues(model, { i: 0, j: 2 }).vertical).toBe(3)
  })

  it('counts the empty run of an empty cell with color 0', () => {
    const model = modelFromCells([
      [1, 0, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 0],
    ])
    expect(computeCalculatedValues(model, { i: 1, j: 1 })).toEqual({
      horizontal: 2,
      vertical: 3,
      color: color(0),
    })
  })

  it('stops a run at a different color', () => {
    const model = modelFromCells([
      [1, 1, 2, 1, 1],
      [0, 0, 2, 0, 0],
      [0, 0, 1, 0, 0],
    ])
    expect(computeCalculatedValues(model, { i: 0, j: 0 }).horizontal).toBe(2)
    expect(computeCalculatedValues(model, { i: 2, j: 0 })).toEqual({
      horizontal: 1,
      vertical: 2,
      color: color(2),
    })
  })

  it('ignores marks, as v1 did', () => {
    const model = modelFromCells([[1, 1, 1]])
    model.mark({ i: 1, j: 0 })
    expect(computeCalculatedValues(model, { i: 0, j: 0 }).horizontal).toBe(3)
  })

  it('extends the run with a paint preview overlay', () => {
    const model = modelFromCells([
      [1, 1, 0, 0, 0],
      [0, 0, 0, 0, 0],
    ])
    const overlay = [
      { i: 2, j: 0, color: color(1) },
      { i: 3, j: 0, color: color(1) },
    ]
    expect(computeCalculatedValues(model, { i: 3, j: 0 }, overlay)).toEqual({
      horizontal: 4,
      vertical: 1,
      color: color(1),
    })
    // The model itself is untouched by the overlay.
    expect(computeCalculatedValues(model, { i: 0, j: 0 }).horizontal).toBe(2)
  })

  it('counts an erase preview as empty cells', () => {
    const model = modelFromCells([[1, 1, 1, 0]])
    const overlay = [
      { i: 1, j: 0, color: color(0) },
      { i: 2, j: 0, color: color(0) },
    ]
    expect(computeCalculatedValues(model, { i: 2, j: 0 }, overlay)).toEqual({
      horizontal: 3,
      vertical: 1,
      color: color(0),
    })
  })

  it('throws for a position outside the grid', () => {
    const model = modelFromCells([[0, 0]])
    expect(() => computeCalculatedValues(model, { i: 2, j: 0 })).toThrow(RangeError)
    expect(() => computeCalculatedValues(model, { i: 0, j: -1 })).toThrow(RangeError)
  })
})
