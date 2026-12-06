// tests/core/history.test.ts — Task 1.6 tests.
//
// The history is exercised directly on hand-built states and through
// the model (`toState` / `loadState`, Task 1.4): undo must restore
// cells and marks together, exactly as in v1, and memory must stay
// bounded — 101 pushes keep 100 states, never 101.
import { describe, expect, it } from 'vitest'
import { History } from '../../src/core/history.js'
import { createModel } from '../../src/core/model.js'
import { parsePuzzle, toCellIndex } from '../../src/core/parse.js'
import type { CellIndex, PuzzleJson, PuzzleState } from '../../src/core/types.js'

const COLOR_COUNT = 200

/** A `CellIndex` literal for the test states. */
function color(index: number): CellIndex {
  return toCellIndex(index, COLOR_COUNT)
}

/**
 * Builds a 1×1 state whose single cell holds `value` — a compact way
 * to number states in the limit tests (state `n` is recognizable by
 * its cell).
 */
function numberedState(value: number, marks = false): PuzzleState {
  return {
    cells: [color(value)],
    marks: [marks],
    width: 1,
    height: 1,
    historyLength: 0,
  }
}

/** Builds a 2×2 state from row-major cell colors and marks. */
function gridState(cells: readonly number[], marks: readonly boolean[]): PuzzleState {
  return {
    cells: cells.map((cell) => color(cell)),
    marks: [...marks],
    width: 2,
    height: 2,
    historyLength: 0,
  }
}

/** A 2×2 puzzle (1 = painted in the solution) for the model tests. */
function smallPuzzle(): PuzzleJson {
  const raw: unknown = {
    colors: ['#ffffff', '#000000'],
    settings: {
      width: 2,
      height: 2,
      gridLength: 2,
      horizontalNumbersLength: 1,
      verticalNumbersLength: 1,
    },
    points: [
      [1, 0],
      [0, 1],
    ],
    horizontalNumbers: [[], []],
    verticalNumbers: [[], []],
  }
  return parsePuzzle(raw)
}

describe('History', () => {
  it('undoes and redoes pushed states in order', () => {
    const history = new History()
    const first = gridState([0, 0, 0, 0], [false, false, false, false])
    const second = gridState([1, 0, 0, 0], [false, false, false, false])
    const third = gridState([1, 0, 0, 1], [false, false, false, true])
    history.push(first)
    history.push(second)
    history.push(third)

    expect(history.undo()).toEqual(second)
    expect(history.undo()).toEqual(first)
    expect(history.undo()).toBeNull()
    expect(history.redo()).toEqual(second)
    expect(history.redo()).toEqual(third)
    expect(history.redo()).toBeNull()
  })

  it('returns null for undo and redo on an empty history', () => {
    const history = new History()
    expect(history.length).toBe(0)
    expect(history.undo()).toBeNull()
    expect(history.redo()).toBeNull()
  })

  it('keeps at most 100 states: 101 pushes leave 100, oldest first out', () => {
    const history = new History()
    for (let n = 0; n <= 100; n++) {
      history.push(numberedState(n))
    }
    expect(history.length).toBe(100)

    // The oldest retained state is #1: state #0 was evicted (FIFO).
    for (let n = 100; n > 1; n--) {
      expect(history.undo()).toEqual(numberedState(n - 1))
    }
    expect(history.undo()).toBeNull()
  })

  it('clears the redo stack after a new move', () => {
    const history = new History()
    const first = gridState([0, 0, 0, 0], [false, false, false, false])
    const second = gridState([1, 0, 0, 0], [false, false, false, false])
    const branched = gridState([0, 1, 0, 0], [false, false, false, false])
    history.push(first)
    history.push(second)
    expect(history.undo()).toEqual(first)

    history.push(branched)
    expect(history.redo()).toBeNull()
    expect(history.undo()).toEqual(first)
    expect(history.redo()).toEqual(branched)
  })

  it('runs a full undo/redo sequence and back', () => {
    const history = new History()
    const states = [0, 1, 2, 3, 4].map((n) => numberedState(n))
    for (const state of states) {
      history.push(state)
    }
    for (let n = 3; n >= 0; n--) {
      expect(history.undo()).toEqual(numberedState(n))
    }
    expect(history.undo()).toBeNull()
    for (let n = 1; n <= 4; n++) {
      expect(history.redo()).toEqual(numberedState(n))
    }
    expect(history.redo()).toBeNull()
  })

  it('clears everything and accepts new pushes afterwards', () => {
    const history = new History()
    history.push(numberedState(0))
    history.push(numberedState(1))
    history.clear()
    expect(history.length).toBe(0)
    expect(history.undo()).toBeNull()
    expect(history.redo()).toBeNull()

    history.push(numberedState(7))
    expect(history.length).toBe(1)
    expect(history.undo()).toBeNull()
  })

  it('respects a custom maxHistory', () => {
    const history = new History(3)
    expect(history.maxHistory).toBe(3)
    for (let n = 0; n < 5; n++) {
      history.push(numberedState(n))
    }
    expect(history.length).toBe(3)

    // States #0 and #1 were evicted; the oldest retained is #2.
    expect(history.undo()).toEqual(numberedState(3))
    expect(history.undo()).toEqual(numberedState(2))
    expect(history.undo()).toBeNull()
  })

  it('rejects a non-positive or non-integer maxHistory', () => {
    expect(() => new History(0)).toThrow(RangeError)
    expect(() => new History(-1)).toThrow(RangeError)
    expect(() => new History(1.5)).toThrow(RangeError)
  })

  it('defaults maxHistory to 100', () => {
    expect(new History().maxHistory).toBe(100)
  })

  it('does not share arrays with the caller: mutating a pushed state is harmless', () => {
    const history = new History()
    const cells = [color(1), color(0), color(0), color(0)]
    const marks = [false, false, false, false]
    const state: PuzzleState = { cells, marks, width: 2, height: 2, historyLength: 0 }
    history.push(state)
    history.push(gridState([0, 0, 0, 0], [false, false, false, false]))

    // Mutate the arrays the caller still holds.
    cells[0] = color(9)
    marks[0] = true
    expect(history.undo()).toEqual(gridState([1, 0, 0, 0], [false, false, false, false]))
  })

  it('returns a fresh copy on undo: the caller cannot corrupt the stored state', () => {
    const history = new History()
    const first = gridState([1, 0, 0, 0], [false, false, false, true])
    history.push(first)
    history.push(gridState([0, 0, 0, 0], [false, false, false, false]))

    const undone = history.undo()
    expect(undone).toEqual(first)
    // A copy, not the stored object itself: mutating what the caller
    // got back can never reach the history's internal stack.
    expect(undone).not.toBe(first)
    expect(history.redo()).toEqual(gridState([0, 0, 0, 0], [false, false, false, false]))
    expect(history.undo()).toEqual(first)
  })

  it('restores cells and marks together through the model', () => {
    const model = createModel(smallPuzzle())
    const history = new History()
    history.push(model.toState())

    model.paint({ i: 0, j: 0 }, toCellIndex(1, 2))
    history.push(model.toState())
    model.mark({ i: 1, j: 1 })
    history.push(model.toState())
    expect(history.length).toBe(3)

    // Undo the mark: cells stay painted, the mark is gone.
    const afterMark = history.undo()
    expect(afterMark).not.toBeNull()
    if (afterMark !== null) {
      model.loadState(afterMark)
    }
    expect(model.toState().cells).toEqual([color(1), color(0), color(0), color(0)])
    expect(model.toState().marks).toEqual([false, false, false, false])

    // Undo the paint: back to the empty board.
    const afterPaint = history.undo()
    expect(afterPaint).not.toBeNull()
    if (afterPaint !== null) {
      model.loadState(afterPaint)
    }
    expect(model.toState().cells).toEqual([color(0), color(0), color(0), color(0)])
    expect(model.toState().marks).toEqual([false, false, false, false])

    // Redo both steps: the mark comes back with the paint.
    const repainted = history.redo()
    expect(repainted).not.toBeNull()
    if (repainted !== null) {
      model.loadState(repainted)
    }
    const remarked = history.redo()
    expect(remarked).not.toBeNull()
    if (remarked !== null) {
      model.loadState(remarked)
    }
    expect(model.toState().cells).toEqual([color(1), color(0), color(0), color(0)])
    expect(model.toState().marks).toEqual([false, false, false, true])
    expect(history.redo()).toBeNull()
  })
})
