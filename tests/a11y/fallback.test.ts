// Tests for the textual clue fallback (Task 6.3): stored clues
// are in v1 reverse order and must read back in solving order.
import { describe, expect, it } from 'vitest'
import { clueFallbackLines, clueLineLabel } from '../../src/a11y/fallback.js'
import { toCellIndex } from '../../src/core/parse.js'
import type { Clue } from '../../src/core/types.js'

const COLORS = ['#ffffff', '#000000', '#ff0000']

function clue(number: number, color: number): Clue {
  return { number, color: toCellIndex(color, COLORS.length) }
}

describe('clueLineLabel', () => {
  it('reads stored reverse-order clues in solving order', () => {
    // Stored: index 0 nearest the grid, so the row solves as
    // "2 black, 1 red" left to right.
    expect(clueLineLabel('row', 0, [clue(1, 2), clue(2, 1)], COLORS)).toBe('Row 1: 2 black, 1 red')
    expect(clueLineLabel('column', 2, [clue(3, 1)], COLORS)).toBe('Column 3: 3 black')
  })

  it('calls a line without runs empty', () => {
    expect(clueLineLabel('row', 4, [], COLORS)).toBe('Row 5: empty')
  })
})

describe('clueFallbackLines', () => {
  it('mirrors every row and column', () => {
    const lines = clueFallbackLines([[clue(2, 1)], []], [[clue(1, 1)], [clue(1, 2)]], COLORS)
    expect(lines.rows).toEqual(['Row 1: 2 black', 'Row 2: empty'])
    expect(lines.columns).toEqual(['Column 1: 1 black', 'Column 2: 1 red'])
  })
})
