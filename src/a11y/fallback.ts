// src/a11y/fallback.ts — textual clue fallback (Task 6.3).
//
// The clue numbers are painted on Canvas, so a screen reader
// cannot reach them. This fallback mirrors them as two lists —
// one item per row, one per column — visually hidden next to the
// board and referenced from the canvas via `aria-describedby`.
// Cost is O(width + height) DOM nodes, never one per cell.
//
// Stored clue lists are in v1 order (index 0 nearest the grid,
// i.e. reverse reading order — see `src/core/clues.ts`); the
// fallback reverses each line back so it reads left-to-right /
// top-to-bottom, the order a player solves in.

import type { Clue } from '../core/types.js'
import { colorName, visuallyHidden } from './aria.js'

/**
 * One clue line as text: `Row 1: 2 black, 1 red`, or
 * `Column 3: empty` when the line has no runs. `clues` is the
 * stored (reverse) order; the label reads in solving order.
 */
export function clueLineLabel(
  kind: 'row' | 'column',
  index: number,
  clues: readonly Clue[],
  colors: readonly string[],
): string {
  const name = kind === 'row' ? 'Row' : 'Column'
  if (clues.length === 0) {
    return `${name} ${index + 1}: empty`
  }
  const runs = [...clues]
    .reverse()
    .map((clue) => `${clue.number} ${colorName(colors[clue.color] ?? '', clue.color)}`)
  return `${name} ${index + 1}: ${runs.join(', ')}`
}

/** Every row and column clue line as text, rows first. */
export function clueFallbackLines(
  horizontal: readonly (readonly Clue[])[],
  vertical: readonly (readonly Clue[])[],
  colors: readonly string[],
): { rows: string[]; columns: string[] } {
  return {
    rows: horizontal.map((clues, j) => clueLineLabel('row', j, clues, colors)),
    columns: vertical.map((clues, i) => clueLineLabel('column', i, clues, colors)),
  }
}

/**
 * The clue lists element for one board instance. `update`
 * rebuilds the items only when the text actually changed, so
 * editor painting does not churn the DOM on every commit.
 */
export class ClueFallback {
  private readonly element: HTMLElement
  private readonly rowList: HTMLElement
  private readonly columnList: HTMLElement
  private lastText = ''

  constructor(container: HTMLElement, id: string) {
    this.element = document.createElement('div')
    this.element.id = id
    this.element.setAttribute('role', 'group')
    this.element.setAttribute('aria-label', 'Puzzle clues')
    this.element.setAttribute('data-dynamicpix-clues', '')
    visuallyHidden(this.element)
    this.rowList = this.createList('Row clues')
    this.columnList = this.createList('Column clues')
    this.element.appendChild(this.rowList)
    this.element.appendChild(this.columnList)
    container.appendChild(this.element)
  }

  private createList(label: string): HTMLElement {
    const list = document.createElement('ul')
    list.setAttribute('aria-label', label)
    return list
  }

  /** Mirrors the given clues; a no-op when the text is unchanged. */
  update(
    horizontal: readonly (readonly Clue[])[],
    vertical: readonly (readonly Clue[])[],
    colors: readonly string[],
  ): void {
    const lines = clueFallbackLines(horizontal, vertical, colors)
    const text = [...lines.rows, ...lines.columns].join('\n')
    if (text === this.lastText) {
      return
    }
    this.lastText = text
    fillList(this.rowList, lines.rows)
    fillList(this.columnList, lines.columns)
  }

  destroy(): void {
    this.element.remove()
  }
}

function fillList(list: HTMLElement, lines: readonly string[]): void {
  list.replaceChildren(
    ...lines.map((line) => {
      const item = document.createElement('li')
      item.textContent = line
      return item
    }),
  )
}
