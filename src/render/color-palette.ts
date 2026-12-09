// src/render/color-palette.ts — HTML color palette (Task 4.3).
//
// Color-switching decision: the middle button is not used (v1 cycled
// colors on middle click, which touch devices do not have). Instead
// the facade renders this palette of real <button> elements for
// multi-color puzzles — the v1 palette squares, as buttons that work
// with touch, mouse and keyboard focus — and the `C` / `Shift+C`
// keys cycle the selection while the canvas is focused (see
// `src/input/pointer-handler.ts`). Single-color puzzles get no
// palette: there is no choice to make, as in v1.

import type { CellIndex } from '../core/types.js'

/**
 * A row of color buttons inserted before the board canvas. Owns its
 * DOM element and listeners; `destroy()` removes both.
 */
export class ColorPalette {
  private readonly element: HTMLElement
  private readonly buttons: HTMLButtonElement[] = []
  private readonly abort = new AbortController()

  /**
   * Builds the palette for `colors` (index 0 is the background and
   * gets no button) inside `container`, before `canvas`, reporting
   * selections through `onSelect`. Returns null when there is at
   * most one paintable color, unless `showSingleColor` is set —
   * the editor (Task 5.2) always showed its palette squares in v1,
   * even with a single paint color.
   */
  static create(
    container: HTMLElement,
    canvas: HTMLCanvasElement,
    colors: readonly string[],
    onSelect: (index: number) => void,
    showSingleColor = false,
  ): ColorPalette | null {
    if (colors.length <= (showSingleColor ? 1 : 2) || typeof document === 'undefined') {
      return null
    }
    return new ColorPalette(container, canvas, colors, onSelect)
  }

  private constructor(
    container: HTMLElement,
    canvas: HTMLCanvasElement,
    colors: readonly string[],
    onSelect: (index: number) => void,
  ) {
    const palette = document.createElement('div')
    palette.setAttribute('role', 'group')
    palette.setAttribute('aria-label', 'Color palette')
    palette.style.display = 'flex'
    palette.style.gap = '4px'
    palette.style.marginBottom = '4px'
    const { signal } = this.abort
    for (let index = 1; index < colors.length; index++) {
      const color = colors[index] ?? '#000000'
      const button = document.createElement('button')
      button.type = 'button'
      button.title = color
      button.setAttribute('aria-label', `Select color ${index} (${color})`)
      button.style.width = '40px'
      button.style.height = '40px'
      button.style.backgroundColor = color
      button.style.border = '1px solid #000000'
      button.style.cursor = 'pointer'
      button.addEventListener('click', () => onSelect(index), { signal })
      palette.appendChild(button)
      this.buttons.push(button)
    }
    container.insertBefore(palette, canvas)
    this.element = palette
  }

  /** Marks the selected color's button (`aria-pressed` + outline). */
  refresh(selected: CellIndex): void {
    for (let k = 0; k < this.buttons.length; k++) {
      const button = this.buttons[k]
      if (button === undefined) {
        continue
      }
      const isSelected = selected === k + 1
      button.setAttribute('aria-pressed', String(isSelected))
      button.style.outline = isSelected ? '3px solid #000000' : ''
      button.style.outlineOffset = isSelected ? '-3px' : ''
    }
  }

  destroy(): void {
    this.abort.abort()
    this.element.remove()
    this.buttons.length = 0
  }
}
