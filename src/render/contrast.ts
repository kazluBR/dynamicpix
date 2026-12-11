// src/render/contrast.ts — WCAG contrast math for board text
// (Task 6.3, contrast part).
//
// The clue numbers and calculated values are drawn as canvas text
// over palette colors the library does not choose, so readability
// cannot be a fixed color: the v1 clue number was always white,
// unreadable on light runs. These helpers pick or adjust text
// colors by WCAG contrast ratio. They were first written for the
// Task 6.3 ARIA layer; when that layer was removed from the 2.0.0
// scope after real screen-reader testing (see ADR-001), the
// contrast fixes stayed for 2.0.0 and the math moved here, its
// only user.

/** Normalizes `#rgb` / `#rrggbb` (any case) to lowercase `#rrggbb`. */
export function normalizeHex(color: string): string | null {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())
  if (match === null) {
    return null
  }
  const hex = (match[1] ?? '').toLowerCase()
  if (hex.length === 3) {
    return `#${hex[0] ?? ''}${hex[0] ?? ''}${hex[1] ?? ''}${hex[1] ?? ''}${hex[2] ?? ''}${hex[2] ?? ''}`
  }
  return `#${hex}`
}

/** Parses a hex color into 0-255 channels; null when not hex. */
function rgbChannels(color: string): { r: number; g: number; b: number } | null {
  const normalized = normalizeHex(color)
  if (normalized === null) {
    return null
  }
  return {
    r: Number.parseInt(normalized.slice(1, 3), 16),
    g: Number.parseInt(normalized.slice(3, 5), 16),
    b: Number.parseInt(normalized.slice(5, 7), 16),
  }
}

/** WCAG relative luminance of a hex color; null when not hex. */
export function relativeLuminance(color: string): number | null {
  const rgb = rgbChannels(color)
  if (rgb === null) {
    return null
  }
  const channel = (value: number): number => {
    const srgb = value / 255
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b)
}

/**
 * WCAG contrast ratio between two hex colors (1 to 21); null when
 * either color is not hex, so callers keep their current color
 * instead of guessing.
 */
export function contrastRatio(foreground: string, background: string): number | null {
  const fg = relativeLuminance(foreground)
  const bg = relativeLuminance(background)
  if (fg === null || bg === null) {
    return null
  }
  const lighter = Math.max(fg, bg)
  const darker = Math.min(fg, bg)
  return (lighter + 0.05) / (darker + 0.05)
}

/**
 * Black or white, whichever reads better on `background` — the
 * clue number drawn over its run-color square (white on a yellow
 * run was unreadable in the v1).
 */
export function readableTextOn(background: string): string {
  const onBlack = contrastRatio('#000000', background)
  const onWhite = contrastRatio('#ffffff', background)
  if (onBlack === null || onWhite === null) {
    return '#ffffff'
  }
  return onBlack >= onWhite ? '#000000' : '#ffffff'
}

/**
 * `color` adjusted toward black or white (whichever direction
 * gains contrast) until it reaches `minimumRatio` against
 * `background`, preserving the hue as far as possible — the
 * validated-line clue number, which keeps its run color on the
 * faded background. Non-hex colors and colors already passing
 * are returned unchanged.
 */
export function ensureContrast(color: string, background: string, minimumRatio = 4.5): string {
  const ratio = contrastRatio(color, background)
  const rgb = rgbChannels(color)
  const bgLuminance = relativeLuminance(background)
  if (ratio === null || rgb === null || bgLuminance === null || ratio >= minimumRatio) {
    return color
  }
  // Move away from the background luminance: darken on light
  // backgrounds, lighten on dark ones.
  const target = bgLuminance > 0.18 ? 0 : 255
  for (let step = 1; step <= 20; step++) {
    const mix = step / 20
    const adjusted = `#${[rgb.r, rgb.g, rgb.b]
      .map((value) =>
        Math.round(value + (target - value) * mix)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')}`
    const adjustedRatio = contrastRatio(adjusted, background)
    if (adjustedRatio !== null && adjustedRatio >= minimumRatio) {
      return adjusted
    }
  }
  return target === 0 ? '#000000' : '#ffffff'
}
