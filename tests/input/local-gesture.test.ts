// Tests for the local drag preview transaction (Tasks 4.3 and
// 4.5): the model stays untouched until commit, backtracking
// shrinks the straight preview segment, diagonal endpoints preview
// only the origin, v1 toggle semantics, dirty bands and the move(s)
// emitted at commit.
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

describe('LocalGesture preview', () => {
  it('previews a drag without touching the model, then commits one PAINT move', () => {
    const m = model()
    const gesture = new LocalGesture()
    gesture.apply(command('paint', 0, 0), m)
    gesture.apply(command('drag', 2, 0), m)
    // Preview only: the model (and therefore getState) is unchanged.
    expect(m.toState().cells).toEqual([0, 0, 0, 0, 0, 0])
    expect(gesture.previewSquares().map((square) => square.i)).toEqual([0, 1, 2])
    expect(gesture.consumeDirty()).toEqual({ rows: [0], columns: [0, 1, 2] })
    expect(gesture.consumeDirty()).toEqual({ rows: [], columns: [] })

    const moves = gesture.commit(m, toCellIndex(1, 3))
    expect(m.toState().cells).toEqual([1, 1, 1, 0, 0, 0])
    expect(moves).toEqual([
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

  it('backtracking shrinks the preview and dirties the abandoned cells', () => {
    const m = model()
    const gesture = new LocalGesture()
    gesture.apply(command('paint', 0, 0), m)
    gesture.apply(command('drag', 2, 0), m)
    gesture.consumeDirty()
    gesture.apply(command('drag', 1, 0), m)
    expect(gesture.previewSquares().map((square) => square.i)).toEqual([0, 1])
    // Cell 2 must repaint from the model, so it is dirty again.
    expect(gesture.consumeDirty()).toEqual({ rows: [0], columns: [0, 1, 2] })
    const moves = gesture.commit(m, toCellIndex(1, 3))
    expect(m.toState().cells).toEqual([1, 1, 0, 0, 0, 0])
    expect(moves[0]?.squares.map((square) => square.i)).toEqual([0, 1])
  })

  it('a diagonal endpoint previews only the origin, like v1', () => {
    const m = model()
    const gesture = new LocalGesture()
    gesture.apply(command('paint', 0, 0), m)
    gesture.apply(command('drag', 2, 1), m)
    expect(gesture.previewSquares().map((square) => [square.i, square.j])).toEqual([[0, 0]])
    // Returning to the origin column resumes the vertical segment.
    gesture.apply(command('drag', 0, 1), m)
    expect(gesture.previewSquares().map((square) => [square.i, square.j])).toEqual([
      [0, 0],
      [0, 1],
    ])
    expect(m.toState().cells).toEqual([0, 0, 0, 0, 0, 0])
  })

  it('painting the selected color again erases (v1 toggle)', () => {
    const m = model()
    m.paint({ i: 0, j: 0 }, toCellIndex(1, 3))
    const gesture = new LocalGesture()
    gesture.apply(command('paint', 0, 0), m)
    gesture.apply(command('drag', 1, 0), m)
    // Still preview: nothing erased yet.
    expect(m.getCell({ i: 0, j: 0 })).toBe(1)
    const moves = gesture.commit(m, toCellIndex(1, 3))
    expect(m.getCell({ i: 0, j: 0 })).toBe(0)
    // The drag erases along the segment; the blank cell is no change.
    expect(moves).toEqual([
      { action: 'PAINT', color: 0, squares: [{ i: 0, j: 0, previousColor: 1 }] },
    ])
  })

  it('painting a marked cell removes the mark and emits both layers', () => {
    const m = model()
    m.mark({ i: 0, j: 0 })
    const gesture = new LocalGesture()
    gesture.apply(command('paint', 0, 0), m)
    expect(gesture.previewSquares()).toEqual([{ i: 0, j: 0, color: 1, marked: false }])
    expect(m.isMarked({ i: 0, j: 0 })).toBe(true)
    const moves = gesture.commit(m, toCellIndex(1, 3))
    expect(m.getCell({ i: 0, j: 0 })).toBe(1)
    expect(m.isMarked({ i: 0, j: 0 })).toBe(false)
    expect(moves.map((move) => move.action)).toEqual(['PAINT', 'UNMARK'])
  })

  it('marking a painted cell clears the paint; marking again unmarks', () => {
    const m = model()
    m.paint({ i: 0, j: 0 }, toCellIndex(2, 3))
    const gesture = new LocalGesture()
    gesture.apply(command('mark', 0, 0), m)
    expect(m.getCell({ i: 0, j: 0 })).toBe(2)
    const moves = gesture.commit(m, toCellIndex(1, 3))
    expect(m.getCell({ i: 0, j: 0 })).toBe(0)
    expect(m.isMarked({ i: 0, j: 0 })).toBe(true)
    expect(moves).toEqual([
      { action: 'PAINT', color: 0, squares: [{ i: 0, j: 0, previousColor: 2 }] },
      { action: 'MARK', color: 0, squares: [{ i: 0, j: 0, previousColor: 2 }] },
    ])

    const unmark = new LocalGesture()
    unmark.apply(command('mark', 0, 0), m)
    expect(unmark.commit(m, toCellIndex(1, 3))).toEqual([
      { action: 'UNMARK', color: 1, squares: [{ i: 0, j: 0, previousColor: 0 }] },
    ])
    expect(m.isMarked({ i: 0, j: 0 })).toBe(false)
  })

  it('a discarded preview leaves the model untouched (cancel)', () => {
    const m = model()
    const gesture = new LocalGesture()
    gesture.apply(command('paint', 0, 0), m)
    gesture.apply(command('drag', 2, 0), m)
    // Cancel = drop the gesture without commit.
    expect(m.toState().cells).toEqual([0, 0, 0, 0, 0, 0])
    expect(gesture.previewBands()).toEqual({ rows: [0], columns: [0, 1, 2] })
  })

  it('a no-change gesture emits no moves', () => {
    const m = model()
    const gesture = new LocalGesture()
    gesture.apply(command('unmark', 0, 0), m)
    expect(gesture.previewSquares()).toEqual([])
    expect(gesture.commit(m, toCellIndex(1, 3))).toEqual([])
    expect(new LocalGesture().moves(toCellIndex(1, 3))).toEqual([])
  })
})

// `lockCorrectCells` (Task 7.2): the v1 `keepCorrectPaintedSquares`
// restored under a new name. The predicate mirrors the facade's:
// painted with the non-blank solution color. Solution row 0 is
// [1, 0, 2], row 1 is [0, 1, 0].
describe('LocalGesture with locked correct cells', () => {
  function lockedGesture(): LocalGesture {
    return new LocalGesture({
      isLockedCell: (cell, m): boolean => {
        const current = m.getCell(cell)
        return current !== 0 && current === m.getSolutionCell(cell)
      },
    })
  }

  it('pressing a correctly painted cell is inert: no erase, repaint or mark', () => {
    const m = model()
    m.paint({ i: 0, j: 0 }, toCellIndex(1, 3))
    for (const kind of ['paint', 'mark', 'unmark'] as const) {
      const gesture = lockedGesture()
      gesture.apply(command(kind, 0, 0, toCellIndex(2, 3)), m)
      gesture.apply(command('drag', 2, 0, toCellIndex(2, 3)), m)
      expect(gesture.previewSquares()).toEqual([])
      expect(gesture.commit(m, toCellIndex(1, 3))).toEqual([])
    }
    expect(m.toState().cells).toEqual([1, 0, 0, 0, 0, 0])
    expect(m.isMarked({ i: 0, j: 0 })).toBe(false)
  })

  it('a drag segment skips a locked cell and commits the rest', () => {
    const m = model()
    m.paint({ i: 0, j: 0 }, toCellIndex(2, 3)) // wrong color: erasable
    m.paint({ i: 2, j: 0 }, toCellIndex(2, 3)) // correct: locked
    const gesture = lockedGesture()
    // Pressing the wrongly painted cell fixes an erase drag.
    gesture.apply(command('paint', 0, 0, toCellIndex(2, 3)), m)
    gesture.apply(command('drag', 2, 0, toCellIndex(2, 3)), m)
    expect(gesture.previewSquares()).toEqual([{ i: 0, j: 0, color: 0, marked: false }])
    const moves = gesture.commit(m, toCellIndex(2, 3))
    expect(m.toState().cells).toEqual([0, 0, 2, 0, 0, 0])
    expect(moves).toEqual([
      { action: 'PAINT', color: 0, squares: [{ i: 0, j: 0, previousColor: 2 }] },
    ])
  })

  it('a mark segment crossing a locked cell marks around it', () => {
    const m = model()
    m.paint({ i: 1, j: 1 }, toCellIndex(1, 3)) // correct: locked
    const gesture = lockedGesture()
    gesture.apply(command('mark', 0, 1), m)
    gesture.apply(command('drag', 2, 1), m)
    expect(gesture.previewSquares().map((square) => square.i)).toEqual([0, 2])
    gesture.commit(m, toCellIndex(1, 3))
    expect(m.getCell({ i: 1, j: 1 })).toBe(1)
    expect(m.isMarked({ i: 1, j: 1 })).toBe(false)
    expect(m.isMarked({ i: 0, j: 1 })).toBe(true)
    expect(m.isMarked({ i: 2, j: 1 })).toBe(true)
  })

  it('blank cells are never locked, even where blank is the solution', () => {
    const m = model()
    const gesture = lockedGesture()
    gesture.apply(command('paint', 1, 0), m)
    expect(gesture.previewSquares()).toEqual([{ i: 1, j: 0, color: 1, marked: false }])
    gesture.commit(m, toCellIndex(1, 3))
    expect(m.getCell({ i: 1, j: 0 })).toBe(1)
  })

  it('a cell painted correctly by this gesture locks only from the next one', () => {
    const m = model()
    const gesture = lockedGesture()
    gesture.apply(command('paint', 0, 0), m)
    gesture.apply(command('drag', 2, 0), m)
    gesture.commit(m, toCellIndex(1, 3))
    expect(m.toState().cells).toEqual([1, 1, 1, 0, 0, 0])
    // Now (0,0) is correct and locked against a fresh gesture.
    const next = lockedGesture()
    next.apply(command('paint', 0, 0), m)
    expect(next.commit(m, toCellIndex(1, 3))).toEqual([])
    expect(m.getCell({ i: 0, j: 0 })).toBe(1)
  })

  it('without the lock, a correctly painted cell changes like any other', () => {
    const m = model()
    m.paint({ i: 0, j: 0 }, toCellIndex(1, 3))
    const gesture = new LocalGesture()
    gesture.apply(command('paint', 0, 0), m)
    gesture.commit(m, toCellIndex(1, 3))
    expect(m.getCell({ i: 0, j: 0 })).toBe(0)
  })
})
