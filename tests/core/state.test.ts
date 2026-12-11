// tests/core/state.test.ts — Task 3.5 gate tests.
//
// `createPuzzleState` is the single PuzzleState construction site
// (the duplication gate found the same object literal built in five
// places). These tests pin its defaults: empty marks and zero
// history unless the caller says otherwise.
import { describe, expect, it } from 'vitest'
import { toCellIndex } from '../../src/core/parse.js'
import { createPuzzleState } from '../../src/core/state.js'

describe('createPuzzleState', () => {
  it('defaults to empty marks and zero history length', () => {
    const cells = [toCellIndex(0, 2), toCellIndex(1, 2), toCellIndex(1, 2), toCellIndex(0, 2)]
    const state = createPuzzleState(cells, 2, 2)
    expect(state).toEqual({
      cells,
      marks: [false, false, false, false],
      width: 2,
      height: 2,
      historyLength: 0,
    })
  })

  it('keeps explicit marks and history length', () => {
    const cells = [toCellIndex(1, 2)]
    const state = createPuzzleState(cells, 1, 1, [true], 7)
    expect(state.marks).toEqual([true])
    expect(state.historyLength).toBe(7)
  })

  it('stores the given arrays without copying them', () => {
    const cells = [toCellIndex(0, 2)]
    const marks = [false]
    const state = createPuzzleState(cells, 1, 1, marks)
    expect(state.cells).toBe(cells)
    expect(state.marks).toBe(marks)
  })
})
