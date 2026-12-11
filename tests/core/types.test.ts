// Type tests: these tests verify by compilation that the domain types
// accept the v1 literals. The runtime assertions below are intentionally
// minimal — the real check is that this file type-checks.
//
// The literals mirror `generated jsons/mario.json` (colors, settings and
// the first rows of `points` / `horizontalNumbers` / `verticalNumbers`).
// The branded `CellIndex` values are forged here with a cast because the
// only runtime constructor, `toCellIndex`, arrives in Task 1.2; production
// code must never forge a `CellIndex` this way.
import { describe, expect, it } from 'vitest'
import type { CellIndex, Move, PuzzleJson } from '../../src/core/types.js'

function cellIndex(value: number): CellIndex {
  return value as CellIndex
}

const marioLike: PuzzleJson = {
  colors: ['#ffffff', '#ca3435', '#00468c', '#fcd667'],
  settings: {
    width: 12,
    height: 16,
    gridLength: 4,
    horizontalNumbersLength: 9,
    verticalNumbersLength: 8,
  },
  points: [
    [0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0],
    [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0],
    [0, 0, 2, 2, 2, 3, 3, 2, 3, 0, 0, 0],
  ],
  horizontalNumbers: [
    [{ number: 5, color: cellIndex(1) }],
    [{ number: 9, color: cellIndex(1) }],
    [
      { number: 1, color: cellIndex(3) },
      { number: 1, color: cellIndex(2) },
      { number: 2, color: cellIndex(3) },
      { number: 3, color: cellIndex(2) },
    ],
  ],
  verticalNumbers: [
    [
      { number: 1, color: cellIndex(2) },
      { number: 3, color: cellIndex(3) },
      { number: 1, color: cellIndex(2) },
    ],
  ],
}

const paintMove: Move = {
  action: 'PAINT',
  color: cellIndex(1),
  squares: [{ i: 3, j: 0, previousColor: cellIndex(0) }],
}

describe('domain types', () => {
  it('accepts a v1 puzzle literal (mario.json shape)', () => {
    expect(marioLike.settings.width).toBe(12)
    expect(marioLike.settings.height).toBe(16)
    expect(marioLike.points[0]?.length).toBe(12)
    expect(marioLike.horizontalNumbers[0]?.[0]?.number).toBe(5)
    expect(marioLike.horizontalNumbers[0]?.[0]?.color).toBe(1)
  })

  it('accepts a v1 move literal', () => {
    expect(paintMove.action).toBe('PAINT')
    expect(paintMove.color).toBe(1)
    expect(paintMove.squares[0]?.previousColor).toBe(0)
  })
})
