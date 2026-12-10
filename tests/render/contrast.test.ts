// Tests for the WCAG contrast math behind the clue numbers and
// calculated values (Task 6.3, contrast part). Brought over from
// the unmerged ARIA layer branch (PR #72), where the helpers were
// first written; the rendering itself is covered by the renderer
// tests and the E2E suite.
import { describe, expect, it } from 'vitest'
import {
  contrastRatio,
  ensureContrast,
  normalizeHex,
  readableTextOn,
} from '../../src/render/contrast.js'

describe('normalizeHex', () => {
  it('normalizes short hex and rejects non-hex colors', () => {
    expect(normalizeHex('#0F8')).toBe('#00ff88')
    expect(normalizeHex('#A1B2C3')).toBe('#a1b2c3')
    expect(normalizeHex('blue')).toBeNull()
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
