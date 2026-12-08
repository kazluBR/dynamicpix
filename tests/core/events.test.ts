// tests/core/events.test.ts — Task 3.1 tests.
//
// The move-event contract (`receiveMove`): a move produced by one
// model must apply cleanly to another and revert exactly, with the
// v1 payload shape `{action, color, squares: [{i, j, previousColor}]}`
// unchanged. Applying and reverting are the domain half of v1
// `makeMove` / `undoMove` (`src/legacy/nonogram.js`); the DOM event
// dispatch belongs to the facade (Task 3.4).
import { describe, expect, it } from 'vitest'
import { applyMove, revertMove } from '../../src/core/events.js'
import { createModel } from '../../src/core/model.js'
import { parsePuzzle, toCellIndex } from '../../src/core/parse.js'
import type { Move, PuzzleJson } from '../../src/core/types.js'

const COLORS = ['#ffffff', '#000000', '#ff0000', '#0000ff']

/** Builds a blank 3x2 puzzle (all cells empty in the solution). */
function blankPuzzle(): PuzzleJson {
  const raw: unknown = {
    colors: COLORS,
    settings: {
      width: 3,
      height: 2,
      gridLength: 3,
      horizontalNumbersLength: 1,
      verticalNumbersLength: 1,
    },
    points: [
      [0, 0, 0],
      [0, 0, 0],
    ],
    horizontalNumbers: [[], []],
    verticalNumbers: [[], [], []],
  }
  return parsePuzzle(raw)
}

function color(value: number): ReturnType<typeof toCellIndex> {
  return toCellIndex(value, COLORS.length)
}

describe('applyMove', () => {
  it('paints every square of a PAINT move with the move color', () => {
    const model = createModel(blankPuzzle())
    const move: Move = {
      action: 'PAINT',
      color: color(2),
      squares: [
        { i: 0, j: 0, previousColor: color(0) },
        { i: 2, j: 1, previousColor: color(0) },
      ],
    }
    applyMove(model, move)
    expect(model.getCell({ i: 0, j: 0 })).toBe(color(2))
    expect(model.getCell({ i: 2, j: 1 })).toBe(color(2))
    expect(model.getCell({ i: 1, j: 0 })).toBe(color(0))
  })

  it('marks and unmarks without changing cell colors', () => {
    const model = createModel(blankPuzzle())
    model.paint({ i: 1, j: 1 }, color(1))
    applyMove(model, {
      action: 'MARK',
      color: color(1),
      squares: [{ i: 1, j: 1, previousColor: color(1) }],
    })
    expect(model.toState().marks[1 * 3 + 1]).toBe(true)
    expect(model.getCell({ i: 1, j: 1 })).toBe(color(1))
    applyMove(model, {
      action: 'UNMARK',
      color: color(1),
      squares: [{ i: 1, j: 1, previousColor: color(1) }],
    })
    expect(model.toState().marks[1 * 3 + 1]).toBe(false)
    expect(model.getCell({ i: 1, j: 1 })).toBe(color(1))
  })

  it('throws on an out-of-grid square or an invalid color', () => {
    const model = createModel(blankPuzzle())
    expect(() =>
      applyMove(model, {
        action: 'PAINT',
        color: color(1),
        squares: [{ i: 3, j: 0, previousColor: color(0) }],
      }),
    ).toThrowError(RangeError)
    expect(() =>
      applyMove(model, {
        action: 'MARK',
        color: color(0),
        squares: [{ i: 0, j: -1, previousColor: color(0) }],
      }),
    ).toThrowError(RangeError)
  })
})

describe('revertMove', () => {
  it('restores previousColor for PAINT and flips marks back', () => {
    const model = createModel(blankPuzzle())
    model.paint({ i: 0, j: 0 }, color(3))
    const paint: Move = {
      action: 'PAINT',
      color: color(1),
      squares: [{ i: 0, j: 0, previousColor: color(3) }],
    }
    applyMove(model, paint)
    expect(model.getCell({ i: 0, j: 0 })).toBe(color(1))
    revertMove(model, paint)
    expect(model.getCell({ i: 0, j: 0 })).toBe(color(3))

    const mark: Move = {
      action: 'MARK',
      color: color(3),
      squares: [{ i: 0, j: 0, previousColor: color(3) }],
    }
    applyMove(model, mark)
    expect(model.toState().marks[0]).toBe(true)
    revertMove(model, mark)
    expect(model.toState().marks[0]).toBe(false)

    const unmark: Move = {
      action: 'UNMARK',
      color: color(3),
      squares: [{ i: 0, j: 0, previousColor: color(3) }],
    }
    revertMove(model, unmark)
    expect(model.toState().marks[0]).toBe(true)
  })

  it('apply then revert restores the exact prior state', () => {
    const model = createModel(blankPuzzle())
    model.paint({ i: 2, j: 0 }, color(1))
    model.mark({ i: 0, j: 1 })
    const before = model.toState()
    const moves: Move[] = [
      {
        action: 'PAINT',
        color: color(2),
        squares: [
          { i: 2, j: 0, previousColor: color(1) },
          { i: 1, j: 1, previousColor: color(0) },
        ],
      },
      {
        action: 'MARK',
        color: color(0),
        squares: [{ i: 2, j: 1, previousColor: color(0) }],
      },
      {
        action: 'UNMARK',
        color: color(0),
        squares: [{ i: 0, j: 1, previousColor: color(0) }],
      },
    ]
    for (const move of moves) {
      applyMove(model, move)
    }
    expect(model.toState()).not.toEqual(before)
    for (const move of [...moves].reverse()) {
      revertMove(model, move)
    }
    expect(model.toState()).toEqual(before)
  })
})

describe('receiveMove relay between two models', () => {
  it('a move produced by one model applies and reverts on another', () => {
    const puzzle = blankPuzzle()
    const sender = createModel(puzzle)
    const receiver = createModel(puzzle)
    const move = sender.paint({ i: 1, j: 0 }, color(2))
    // The payload shape is the preserved v1 contract: exactly these
    // fields, no more, no fewer.
    expect(Object.keys(move).sort()).toEqual(['action', 'color', 'squares'])
    expect(Object.keys(move.squares[0] ?? {}).sort()).toEqual(['i', 'j', 'previousColor'])
    applyMove(receiver, move)
    expect(receiver.toState()).toEqual(sender.toState())
    revertMove(receiver, move)
    expect(receiver.getCell({ i: 1, j: 0 })).toBe(color(0))
  })
})
