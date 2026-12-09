// src/a11y/aria.ts — ARIA layer for the Canvas boards (Task 6.3).
//
// Canvas gives a screen reader nothing by itself, where the v1 SVG
// at least exposed one node per square. This layer reimplements
// that access without giving back the Phase 2/4 DOM win: there is
// no node per cell. The board canvas carries role="application"
// and a label describing the board and its keys, keyboard focus
// movement is announced through a polite live region (the single
// focus-change callback Task 6.2 left ready for this), and
// progress/completion go through polite/assertive live regions.
// The textual clue fallback lives in `src/a11y/fallback.ts` and
// costs one list item per row/column — O(width + height) nodes,
// never O(width * height).
//
// All user-facing strings are English, like everything else in
// the repository.

import type { CellPosition } from '../core/types.js'

/** Which board the layer describes; wording differs per product. */
export type BoardKind = 'nonogram' | 'editor'

/** Announcement urgency, mirroring the `aria-live` values used. */
export type AnnouncePriority = 'polite' | 'assertive'

/**
 * Common palette colors by normalized hex, so announcements say
 * "painted, blue" instead of reading a hex code aloud. Unknown
 * colors fall back to their index and raw value (see `colorName`).
 */
const COLOR_NAMES: Readonly<Record<string, string>> = {
  '#000000': 'black',
  '#ffffff': 'white',
  '#ff0000': 'red',
  '#00ff00': 'green',
  '#008000': 'green',
  '#0000ff': 'blue',
  '#ffff00': 'yellow',
  '#ffa500': 'orange',
  '#800080': 'purple',
  '#ffc0cb': 'pink',
  '#a52a2a': 'brown',
  '#808080': 'gray',
  '#00ffff': 'cyan',
  '#ff00ff': 'magenta',
}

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

/**
 * Human-readable name for a palette color: the common-color name
 * when known, the CSS color keyword itself when the palette uses
 * one, otherwise `color <index> (<value>)` so the announcement is
 * still unambiguous.
 */
export function colorName(color: string, index: number): string {
  const normalized = normalizeHex(color)
  if (normalized !== null) {
    return COLOR_NAMES[normalized] ?? `color ${index} (${normalized})`
  }
  if (/^[a-z]+$/i.test(color.trim())) {
    return color.trim().toLowerCase()
  }
  return `color ${index} (${color})`
}

export interface CellDescription {
  readonly position: CellPosition
  /** Palette index of the cell; 0 is empty. */
  readonly colorIndex: number
  /** Palette color string for `colorIndex` (ignored when empty). */
  readonly color: string
  readonly marked: boolean
}

/**
 * Screen-reader label for one cell, 1-based like the clues:
 * `row 3, column 4, painted, blue`, `row 1, column 2, empty` or
 * `row 1, column 2, marked empty`.
 */
export function cellLabel(cell: CellDescription): string {
  const where = `row ${cell.position.j + 1}, column ${cell.position.i + 1}`
  if (cell.colorIndex === 0) {
    return cell.marked ? `${where}, marked empty` : `${where}, empty`
  }
  return `${where}, painted, ${colorName(cell.color, cell.colorIndex)}`
}

/** Label for the board canvas itself: what it is and how to drive it. */
export function boardLabel(kind: BoardKind, width: number, height: number): string {
  const size = `${width} columns by ${height} rows`
  if (kind === 'editor') {
    return (
      `Nonogram editor, ${size}. Arrow keys move the cell focus. ` +
      'Hold Space or Enter to paint, C cycles the color, Control Z undoes.'
    )
  }
  return (
    `Nonogram puzzle, ${size}. Arrow keys move the cell focus. ` +
    'Hold Space or Enter to paint, hold X to mark, C cycles the color, Control Z undoes.'
  )
}

export interface ProgressDescription {
  /** Solution cells painted with the correct color. */
  readonly correctCells: number
  /** Total non-empty solution cells. */
  readonly solutionCells: number
  readonly completeRows: number
  readonly totalRows: number
  readonly completeColumns: number
  readonly totalColumns: number
}

/** Progress announcement after a committed move in the game. */
export function progressLabel(progress: ProgressDescription): string {
  const percent =
    progress.solutionCells === 0
      ? 100
      : Math.round((progress.correctCells / progress.solutionCells) * 100)
  return (
    `${progress.correctCells} of ${progress.solutionCells} solution cells painted (${percent}%). ` +
    `${progress.completeRows} of ${progress.totalRows} rows and ` +
    `${progress.completeColumns} of ${progress.totalColumns} columns complete.`
  )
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
 * clue number drawn over its run-color square (Task 6.3 contrast
 * check: white on a yellow run was unreadable).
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

/**
 * Visually hidden but screen-reader visible, without imposing a
 * global CSS class on the host page: the styles are inline on the
 * elements this layer owns.
 */
export function visuallyHidden(element: HTMLElement): void {
  element.style.position = 'absolute'
  element.style.width = '1px'
  element.style.height = '1px'
  element.style.margin = '-1px'
  element.style.padding = '0'
  element.style.overflow = 'hidden'
  element.style.clipPath = 'inset(50%)'
  element.style.whiteSpace = 'nowrap'
  element.style.border = '0'
}

let nextLayerId = 0

/**
 * The live-region half of the ARIA layer for one board instance:
 * labels the canvas as an application and announces cell focus,
 * progress and completion. Owns exactly two DOM nodes (the polite
 * and assertive live regions) regardless of grid size.
 */
export class AriaLayer {
  /** Id of the clue fallback element, for `aria-describedby`. */
  readonly fallbackId: string
  private readonly canvas: HTMLCanvasElement
  private readonly polite: HTMLElement
  private readonly assertive: HTMLElement
  private readonly previousRole: string | null
  private readonly previousLabel: string | null
  private readonly previousDescribedBy: string | null
  private lastPolite = ''
  private lastAssertive = ''

  constructor(container: HTMLElement, canvas: HTMLCanvasElement, label: string) {
    nextLayerId += 1
    this.fallbackId = `dynamicpix-clues-${nextLayerId}`
    this.canvas = canvas
    this.previousRole = canvas.getAttribute('role')
    this.previousLabel = canvas.getAttribute('aria-label')
    this.previousDescribedBy = canvas.getAttribute('aria-describedby')
    canvas.setAttribute('role', 'application')
    canvas.setAttribute('aria-label', label)
    canvas.setAttribute('aria-describedby', this.fallbackId)
    this.polite = this.createLiveRegion(container, 'polite')
    this.assertive = this.createLiveRegion(container, 'assertive')
  }

  private createLiveRegion(container: HTMLElement, priority: AnnouncePriority): HTMLElement {
    const region = document.createElement('div')
    region.setAttribute('aria-live', priority)
    region.setAttribute('aria-atomic', 'true')
    region.setAttribute('data-dynamicpix-live', priority)
    visuallyHidden(region)
    container.appendChild(region)
    return region
  }

  /** Updates the canvas label (board resized or puzzle replaced). */
  setBoardLabel(label: string): void {
    this.canvas.setAttribute('aria-label', label)
  }

  /**
   * Announces a message to screen readers. Identical repeats are
   * dropped: pressing an arrow against the board edge re-reports
   * the same cell, which is not news.
   */
  announce(message: string, priority: AnnouncePriority = 'polite'): void {
    if (priority === 'assertive') {
      if (message === this.lastAssertive) {
        return
      }
      this.lastAssertive = message
      this.assertive.textContent = message
      return
    }
    if (message === this.lastPolite) {
      return
    }
    this.lastPolite = message
    this.polite.textContent = message
  }

  /** Removes the live regions and restores the canvas attributes. */
  destroy(): void {
    this.polite.remove()
    this.assertive.remove()
    restoreAttribute(this.canvas, 'role', this.previousRole)
    restoreAttribute(this.canvas, 'aria-label', this.previousLabel)
    restoreAttribute(this.canvas, 'aria-describedby', this.previousDescribedBy)
  }
}

function restoreAttribute(element: HTMLElement, name: string, value: string | null): void {
  if (value === null) {
    element.removeAttribute(name)
  } else {
    element.setAttribute(name, value)
  }
}
