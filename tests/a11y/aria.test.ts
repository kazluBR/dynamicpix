// Tests for the ARIA layer helpers (Task 6.3): cell/board/progress
// labels, color naming and the WCAG contrast math behind the clue
// numbers. The live regions themselves are covered in a real
// browser by tests/e2e/a11y.spec.ts.
import { describe, expect, it } from 'vitest'
import {
  boardLabel,
  cellLabel,
  colorName,
  contrastRatio,
  ensureContrast,
  normalizeHex,
  progressLabel,
  readableTextOn,
} from '../../src/a11y/aria.js'

describe('colorName', () => {
  it('names common palette colors', () => {
    expect(colorName('#0000ff', 1)).toBe('blue')
    expect(colorName('#F00', 2)).toBe('red')
    expect(colorName('#ffffff', 0)).toBe('white')
  })

  it('keeps CSS keywords and falls back to index plus value', () => {
    expect(colorName('rebeccapurple', 1)).toBe('rebeccapurple')
    expect(colorName('#123456', 3)).toBe('color 3 (#123456)')
  })

  it('normalizes short hex', () => {
    expect(normalizeHex('#0F8')).toBe('#00ff88')
    expect(normalizeHex('blue')).toBeNull()
  })
})

describe('cellLabel', () => {
  it('describes painted, empty and marked cells 1-based', () => {
    expect(
      cellLabel({ position: { i: 3, j: 2 }, colorIndex: 1, color: '#0000ff', marked: false }),
    ).toBe('row 3, column 4, painted, blue')
    expect(
      cellLabel({ position: { i: 0, j: 0 }, colorIndex: 0, color: '#ffffff', marked: false }),
    ).toBe('row 1, column 1, empty')
    expect(
      cellLabel({ position: { i: 1, j: 0 }, colorIndex: 0, color: '#ffffff', marked: true }),
    ).toBe('row 1, column 2, marked empty')
  })
})

describe('boardLabel and progressLabel', () => {
  it('labels both boards with size and keys', () => {
    expect(boardLabel('nonogram', 5, 5)).toContain('Nonogram puzzle, 5 columns by 5 rows')
    expect(boardLabel('nonogram', 5, 5)).toContain('hold X to mark')
    expect(boardLabel('editor', 20, 10)).toContain('Nonogram editor, 20 columns by 10 rows')
  })

  it('reports painted solution cells and complete lines', () => {
    expect(
      progressLabel({
        correctCells: 3,
        solutionCells: 12,
        completeRows: 1,
        totalRows: 5,
        completeColumns: 0,
        totalColumns: 5,
      }),
    ).toBe('3 of 12 solution cells painted (25%). 1 of 5 rows and 0 of 5 columns complete.')
  })
})

describe('contrast', () => {
  it('computes WCAG ratios', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0)
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5)
    expect(contrastRatio('blue', '#ffffff')).toBeNull()
  })

  it('picks readable clue text on light and dark runs', () => {
    // White on yellow (the v1 clue number) is ~1.07:1; black wins.
    expect(readableTextOn('#ffff00')).toBe('#000000')
    expect(readableTextOn('#0000ff')).toBe('#ffffff')
    expect(readableTextOn('#000000')).toBe('#ffffff')
  })

  it('adjusts a light run color to 4.5:1 on white, keeping hue', () => {
    const adjusted = ensureContrast('#ffff00', '#ffffff')
    expect(adjusted).not.toBe('#ffff00')
    expect(contrastRatio(adjusted, '#ffffff') ?? 0).toBeGreaterThanOrEqual(4.5)
  })

  it('leaves passing and non-hex colors unchanged', () => {
    expect(ensureContrast('#0000ff', '#ffffff')).toBe('#0000ff')
    expect(ensureContrast('blue', '#ffffff')).toBe('blue')
  })

  it('the calculated-values gray meets 4.5:1 on white', () => {
    expect(contrastRatio('#767676', '#ffffff') ?? 0).toBeGreaterThanOrEqual(4.5)
  })
})
