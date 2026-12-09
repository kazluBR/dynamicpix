// src/render/editor-controls.ts — HTML editor controls (Task 5.2).
//
// The v1 editor drew its size arrows as SVG text glyphs around the
// board, with spatial meaning: height arrows below the grid
// (decrease nearer the board, increase farther), width arrows to
// the right of the grid (same near/far order), and the combined
// arrows on the bottom-right diagonal. These are the same controls
// in the same arrangement as real <button> elements (like the
// palette and zoom controls of Phase 4), laid out in a grid around
// the canvas: the canvas occupies the top-left cell, the width
// arrows sit mid-height to its right, the height arrows centered
// below it, and the combined arrows step down the corner diagonal
// (Task 5.3 visual adjustment, after local testing found a top row
// of arrows hard to read). The clear button the spec lists for the
// editor sits between the palette and the board, outside the arrow
// arrangement. Steps are `gridLength`, bounded by a minimum
// dimension of 3 and the pre-allocated maximum of 125x50, as in v1.
// The facade owns the resize/clear semantics; this class only
// reports clicks and reflects which steps are currently possible.

/** Smallest board dimension the size arrows allow (v1 `MIN_DIMENSION`). */
export const MIN_EDITOR_DIMENSION = 3
/** Largest board width the size arrows allow (v1 `MAX_WIDTH_DIMENSION`). */
export const MAX_EDITOR_WIDTH = 125
/** Largest board height the size arrows allow (v1 `MAX_HEIGTH_DIMENSION`). */
export const MAX_EDITOR_HEIGHT = 50

export interface EditorControlCallbacks {
  /** Resize by one `gridLength` step in each given direction (-1, 0 or 1). */
  readonly onResize: (widthDirection: -1 | 0 | 1, heightDirection: -1 | 0 | 1) => void
  readonly onClear: () => void
}

interface SizeButton {
  readonly button: HTMLButtonElement
  readonly widthDirection: -1 | 0 | 1
  readonly heightDirection: -1 | 0 | 1
}

/** Arrow button size in CSS pixels; also the grid track size. */
const BUTTON_SIZE = 40

/**
 * The editor size arrows arranged around the board canvas in the
 * v1 spatial layout, plus the clear button above the board. Owns
 * its DOM elements and listeners; `destroy()` removes both and
 * returns the canvas to the container.
 */
export class EditorControls {
  private readonly element: HTMLElement
  private readonly clearButton: HTMLButtonElement
  private readonly canvas: HTMLCanvasElement
  private readonly sizeButtons: SizeButton[] = []
  private readonly abort = new AbortController()

  constructor(
    container: HTMLElement,
    canvas: HTMLCanvasElement,
    callbacks: EditorControlCallbacks,
  ) {
    this.canvas = canvas
    const { signal } = this.abort
    const makeButton = (
      label: string,
      ariaLabel: string,
      onClick: () => void,
    ): HTMLButtonElement => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = label
      button.setAttribute('aria-label', ariaLabel)
      button.style.minWidth = `${BUTTON_SIZE}px`
      button.style.height = `${BUTTON_SIZE}px`
      button.style.cursor = 'pointer'
      button.addEventListener('click', onClick, { signal })
      return button
    }
    // Clear lives outside the arrow arrangement, between the
    // palette row and the board.
    this.clearButton = makeButton('Clear', 'Clear drawing', callbacks.onClear)
    this.clearButton.style.display = 'block'
    this.clearButton.style.marginBottom = '4px'
    container.insertBefore(this.clearButton, canvas)

    const controls = document.createElement('div')
    controls.setAttribute('role', 'group')
    controls.setAttribute('aria-label', 'Editor controls')
    controls.style.display = 'grid'
    controls.style.gridTemplateColumns = `auto ${BUTTON_SIZE}px ${BUTTON_SIZE}px`
    controls.style.gridTemplateRows = `auto ${BUTTON_SIZE}px ${BUTTON_SIZE}px`
    controls.style.gap = '4px'
    controls.style.width = 'fit-content'
    container.insertBefore(controls, canvas)
    // The canvas takes the top-left cell; the arrows surround it.
    canvas.style.gridRow = '1'
    canvas.style.gridColumn = '1'
    controls.appendChild(canvas)

    // The six v1 arrows in their v1 positions: width arrows to the
    // right of the board (decrease nearer, increase farther),
    // height arrows below it (same near/far order), combined
    // arrows on the bottom-right diagonal.
    const arrows: readonly {
      label: string
      ariaLabel: string
      widthDirection: -1 | 0 | 1
      heightDirection: -1 | 0 | 1
      gridRow: string
      gridColumn: string
      alignSelf?: string
      justifySelf?: string
    }[] = [
      {
        label: '←',
        ariaLabel: 'Decrease width',
        widthDirection: -1,
        heightDirection: 0,
        gridRow: '1',
        gridColumn: '2',
        alignSelf: 'center',
      },
      {
        label: '→',
        ariaLabel: 'Increase width',
        widthDirection: 1,
        heightDirection: 0,
        gridRow: '1',
        gridColumn: '3',
        alignSelf: 'center',
      },
      {
        label: '↑',
        ariaLabel: 'Decrease height',
        widthDirection: 0,
        heightDirection: -1,
        gridRow: '2',
        gridColumn: '1',
        justifySelf: 'center',
      },
      {
        label: '↓',
        ariaLabel: 'Increase height',
        widthDirection: 0,
        heightDirection: 1,
        gridRow: '3',
        gridColumn: '1',
        justifySelf: 'center',
      },
      {
        label: '↖',
        ariaLabel: 'Decrease width and height',
        widthDirection: -1,
        heightDirection: -1,
        gridRow: '2',
        gridColumn: '2',
      },
      {
        label: '↘',
        ariaLabel: 'Increase width and height',
        widthDirection: 1,
        heightDirection: 1,
        gridRow: '3',
        gridColumn: '3',
      },
    ]
    for (const arrow of arrows) {
      const button = makeButton(arrow.label, arrow.ariaLabel, () =>
        callbacks.onResize(arrow.widthDirection, arrow.heightDirection),
      )
      button.style.gridRow = arrow.gridRow
      button.style.gridColumn = arrow.gridColumn
      if (arrow.alignSelf !== undefined) {
        button.style.alignSelf = arrow.alignSelf
      }
      if (arrow.justifySelf !== undefined) {
        button.style.justifySelf = arrow.justifySelf
      }
      controls.appendChild(button)
      this.sizeButtons.push({
        button,
        widthDirection: arrow.widthDirection,
        heightDirection: arrow.heightDirection,
      })
    }
    this.element = controls
  }

  /**
   * Disables the steps the v1 bounds reject: a step that would take
   * a dimension below the minimum or past the maximum does nothing
   * in v1, so the button says so up front. A combined step stays
   * enabled while either dimension can still move (v1 applied each
   * dimension independently).
   */
  refresh(width: number, height: number, gridLength: number): void {
    for (const { button, widthDirection, heightDirection } of this.sizeButtons) {
      const widthMoves =
        widthDirection === 0 ||
        (widthDirection < 0
          ? width - gridLength >= MIN_EDITOR_DIMENSION
          : width + gridLength <= MAX_EDITOR_WIDTH)
      const heightMoves =
        heightDirection === 0 ||
        (heightDirection < 0
          ? height - gridLength >= MIN_EDITOR_DIMENSION
          : height + gridLength <= MAX_EDITOR_HEIGHT)
      const anyMoves =
        (widthDirection !== 0 && widthMoves) || (heightDirection !== 0 && heightMoves)
      button.disabled = !anyMoves
    }
  }

  destroy(): void {
    this.abort.abort()
    // Return the canvas to the container where the arrangement was,
    // so rebuilding the controls (setPalette) keeps the DOM order.
    const parent = this.element.parentElement
    if (parent !== null) {
      parent.insertBefore(this.canvas, this.element)
    }
    this.canvas.style.gridRow = ''
    this.canvas.style.gridColumn = ''
    this.element.remove()
    this.clearButton.remove()
    this.sizeButtons.length = 0
  }
}
