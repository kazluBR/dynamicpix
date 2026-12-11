// Tests for the v1 pencil cursor (Task 4.5).
import { describe, expect, it } from 'vitest'
import { pencilCursor } from '../../src/render/pencil-cursor.js'

describe('pencilCursor', () => {
  it('builds an encoded SVG data URI filled with the selected color', () => {
    const cursor = pencilCursor('#ff0000')
    expect(cursor.startsWith('url("data:image/svg+xml,')).toBe(true)
    expect(cursor.endsWith('") 0 32, pointer')).toBe(true)
    const encoded = cursor.slice('url("data:image/svg+xml,'.length, -'") 0 32, pointer'.length)
    const svg = decodeURIComponent(encoded)
    expect(svg).toContain("fill='#ff0000'")
    expect(svg).toContain("stroke='black'")
    // No raw characters that would break the CSS url() token.
    expect(encoded).not.toContain('#')
    expect(encoded).not.toContain('<')
  })

  it('survives non-hex CSS colors', () => {
    const cursor = pencilCursor('rgb(0, 128, 255)')
    const encoded = cursor.slice('url("data:image/svg+xml,'.length, -'") 0 32, pointer'.length)
    expect(decodeURIComponent(encoded)).toContain("fill='rgb(0, 128, 255)'")
  })
})
