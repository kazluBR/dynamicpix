// Tests for the local drag transaction (Task 4.3): v1 toggle
// semantics, one operation per drag, dirty bands and the move(s)
// emitted at gesture end.
import { describe, expect, it } from 'vitest'
import { createModel } from '../../src/core/model.js'
import type { PuzzleModel } from '../../src/core/model.js'
import { parsePuzzle, toCellIndex } from '../../src/core/parse.js'
import type { CellIndex } from '../../src/core/types.js'
import { LocalGesture } from '../../src/input/local-gesture.js'
import type { InputCommand, InputCommandKind } from '../../src/input/pointer.js'

function model(): PuzzleModel {
  return createModel(
    parsePuzzle({
      colors: ['#ffffff', '#000000', '#ff0000'],
      settings: {
        width: 3,
        height: 2,
        gridLength: 3,
        horizontalNumbersLength: 1,
        verticalNumbersLength: 1,
      },
      points: [
        [1, 0, 2],
        [0, 1, 0],
      ],
      horizontalNumbers: [[], []],
      verticalNumbers: [[], [], []],
    }),
  )
}

function command(
  kind: InputCommandKind,
  i: number,
  j: number,
  color: CellIndex = toCellIndex(1, 3),
): InputCommand {
  return { kind, cell: { i, j }, color }
}

describe('LocalGesture', () => {
  it('paints a drag as one PAINT move and reports dirty bands once', () => {
    const m = model()
    const gesture = new LocalGesture()
    gesture.apply(command('paint', 0, 0), m)
    gesture.apply(command('drag', 1, 0), m)
    gesture.apply(command('drag', 1, 0), m)
    gesture.apply(command('drag', 2, 0), m)
    expect(m.toState().cells).toEqual([1, 1, 1, 0, 0, 0])
    expect(gesture.consumeDirty()).toEqual({ rows: [0], columns: [0, 1, 2] })
    expect(gesture.consumeDirty()).toEqual({ rows: [], columns: [] })
    expect(gesture.moves(toCellIndex(1, 3))).toEqual([
      {
        action: 'PAINT',
        color: 1,
        squares: [
          { i: 0, j: 0, previousColor: 0 },
          { i: 1, j: 0, previousColor: 0 },
          { i: 2, j: 0, previousColor: 0 },
        ],
      },
    ])
  })

  it('painting the selected color again erases (v1 toggle)', () => {
    const m = model()
    m.paint({ i: 0, j: 0 }, toCellIndex(1, 3))
    const gesture = new LocalGesture()
    gesture.apply(command('paint', 0, 0), m)
    gesture.apply(command('drag', 1, 0), m)
    expect(m.getCell({ i: 0, j: 0 })).toBe(0)
    // The drag erases along the path; the blank cell is no change.
    expect(gesture.moves(toCellIndex(1, 3))).toEqual([
      { action: 'PAINT', color: 0, squares: [{ i: 0, j: 0, previousColor: 1 }] },
    ])
  })

  it('painting a marked cell removes the mark and emits both layers', () => {
    const m = model()
    m.mark({ i: 0, j: 0 })
    const gesture = new LocalGesture()
    gesture.apply(command('paint', 0, 0), m)
    expect(m.getCell({ i: 0, j: 0 })).toBe(1)
    expect(m.isMarked({ i: 0, j: 0 })).toBe(false)
    expect(gesture.moves(toCellIndex(1, 3)).map((move) => move.action)).toEqual(['PAINT', 'UNMARK'])
  })

  it('marking a painted cell clears the paint; marking again unmarks', () => {
    const m = model()
    m.paint({ i: 0, j: 0 }, toCellIndex(2, 3))
    const gesture = new LocalGesture()
    gesture.apply(command('mark', 0, 0), m)
    expect(m.getCell({ i: 0, j: 0 })).toBe(0)
    expect(m.isMarked({ i: 0, j: 0 })).toBe(true)
    expect(gesture.moves(toCellIndex(1, 3))).toEqual([
      { action: 'PAINT', color: 0, squares: [{ i: 0, j: 0, previousColor: 2 }] },
      { action: 'MARK', color: 0, squares: [{ i: 0, j: 0, previousColor: 2 }] },
    ])

    const unmark = new LocalGesture()
    unmark.apply(command('mark', 0, 0), m)
    expect(m.isMarked({ i: 0, j: 0 })).toBe(false)
    expect(unmark.moves(toCellIndex(1, 3))).toEqual([
      { action: 'UNMARK', color: 1, squares: [{ i: 0, j: 0, previousColor: 0 }] },
    ])
  })

  it('a no-change gesture emits no moves', () => {
    const m = model()
    const gesture = new LocalGesture()
    gesture.apply(command('unmark', 0, 0), m)
    expect(gesture.moves(toCellIndex(1, 3))).toEqual([])
    expect(new LocalGesture().moves(toCellIndex(1, 3))).toEqual([])
  })
})
