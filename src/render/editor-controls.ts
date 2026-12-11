// src/render/editor-controls.ts — HTML editor controls (Task 5.2).
//
// The v1 editor drew its size arrows as magenta Unicode glyphs
// around the board, with spatial meaning: height arrows below the
// grid (decrease nearer the board, increase farther), width
// arrows to the right of the grid (same near/far order), and the
// combined arrows on the bottom-right diagonal. These are the
// same controls in the same arrangement as real <button>
// elements, laid out in a grid around the canvas: the canvas
// occupies the top-left cell, the width arrows sit mid-height to
// its right, the height arrows centered below it, and the
// combined arrows step down the corner diagonal (Task 5.3 visual
// adjustment, after local testing found a top row of arrows hard
// to read). Since the Task 7.4 review the arrows are inline SVG
// icons — one arrow path rotated to the six directions — in a
// neutral gray (`currentColor`), on discreet transparent buttons
// with a subtle hover: no magenta, no heavy button box, no icon
// font or new dependency, and keyboard focus stays visible.
// Steps are `gridStep`, bounded by a
// minimum dimension of 3 and the pre-allocated maximum of
// 125x50, as in v1. The facade owns the resize semantics; this
// class only reports clicks and reflects which steps are
// currently possible. There is no built-in clear button (removed
// in the Task 7.4 review): its English label would be imposed on
// hosts in other languages, so clearing stays the public
// `Editor.clear()` method, wired to the host's own control.

/** Smallest board dimension the size arrows allow (v1 `MIN_DIMENSION`). */
export const MIN_EDITOR_DIMENSION = 3
/** Largest board width the size arrows allow (v1 `MAX_WIDTH_DIMENSION`). */
export const MAX_EDITOR_WIDTH = 125
/** Largest board height the size arrows allow (v1 `MAX_HEIGTH_DIMENSION`). */
export const MAX_EDITOR_HEIGHT = 50

export interface EditorControlCallbacks {
  /** Resize by one `gridStep` step in each given direction (-1, 0 or 1). */
  readonly onResize: (widthDirection: -1 | 0 | 1, heightDirection: -1 | 0 | 1) => void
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
 * v1 spatial layout. Owns its DOM elements and listeners;
 * `destroy()` removes them and returns the canvas to the
 * container.
 */
export class EditorControls {
  private readonly element: HTMLElement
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
      rotation: number,
      ariaLabel: string,
      onClick: () => void,
    ): HTMLButtonElement => {
      const button = document.createElement('button')
      button.type = 'button'
      button.setAttribute('aria-label', ariaLabel)
      // One inline SVG arrow (shaft + head), rotated per direction.
      // Neutral gray via currentColor; the button itself is
      // transparent until hovered, so the arrows sit quietly
      // around the board like the v1 glyphs did, without the
      // magenta or the heavy box.
      button.innerHTML =
        `<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" ` +
        `style="display:block;transform:rotate(${rotation}deg)">` +
        `<path d="M4 12h13M13 5l7 7-7 7" fill="none" stroke="currentColor" ` +
        `stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`
      button.style.width = `${BUTTON_SIZE}px`
      button.style.height = `${BUTTON_SIZE}px`
      button.style.display = 'flex'
      button.style.alignItems = 'center'
      button.style.justifyContent = 'center'
      button.style.padding = '0'
      button.style.border = 'none'
      button.style.borderRadius = '6px'
      button.style.background = 'transparent'
      button.style.color = '#555555'
      button.style.cursor = 'pointer'
      button.style.outlineOffset = '2px'
      button.addEventListener('click', onClick, { signal })
      button.addEventListener(
        'mouseenter',
        () => {
          if (!button.disabled) {
            button.style.background = 'rgba(0, 0, 0, 0.06)'
          }
        },
        { signal },
      )
      button.addEventListener(
        'mouseleave',
        () => {
          button.style.background = 'transparent'
        },
        { signal },
      )
      return button
    }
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
      rotation: number
      ariaLabel: string
      widthDirection: -1 | 0 | 1
      heightDirection: -1 | 0 | 1
      gridRow: string
      gridColumn: string
      alignSelf?: string
      justifySelf?: string
    }[] = [
      {
        rotation: 180,
        ariaLabel: 'Decrease width',
        widthDirection: -1,
        heightDirection: 0,
        gridRow: '1',
        gridColumn: '2',
        alignSelf: 'center',
      },
      {
        rotation: 0,
        ariaLabel: 'Increase width',
        widthDirection: 1,
        heightDirection: 0,
        gridRow: '1',
        gridColumn: '3',
        alignSelf: 'center',
      },
      {
        rotation: -90,
        ariaLabel: 'Decrease height',
        widthDirection: 0,
        heightDirection: -1,
        gridRow: '2',
        gridColumn: '1',
        justifySelf: 'center',
      },
      {
        rotation: 90,
        ariaLabel: 'Increase height',
        widthDirection: 0,
        heightDirection: 1,
        gridRow: '3',
        gridColumn: '1',
        justifySelf: 'center',
      },
      {
        rotation: -135,
        ariaLabel: 'Decrease width and height',
        widthDirection: -1,
        heightDirection: -1,
        gridRow: '2',
        gridColumn: '2',
      },
      {
        rotation: 45,
        ariaLabel: 'Increase width and height',
        widthDirection: 1,
        heightDirection: 1,
        gridRow: '3',
        gridColumn: '3',
      },
    ]
    for (const arrow of arrows) {
      const button = makeButton(arrow.rotation, arrow.ariaLabel, () =>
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
  refresh(width: number, height: number, gridStep: number): void {
    for (const { button, widthDirection, heightDirection } of this.sizeButtons) {
      const widthMoves =
        widthDirection === 0 ||
        (widthDirection < 0
          ? width - gridStep >= MIN_EDITOR_DIMENSION
          : width + gridStep <= MAX_EDITOR_WIDTH)
      const heightMoves =
        heightDirection === 0 ||
        (heightDirection < 0
          ? height - gridStep >= MIN_EDITOR_DIMENSION
          : height + gridStep <= MAX_EDITOR_HEIGHT)
      const anyMoves =
        (widthDirection !== 0 && widthMoves) || (heightDirection !== 0 && heightMoves)
      button.disabled = !anyMoves
      button.style.opacity = anyMoves ? '1' : '0.3'
      button.style.cursor = anyMoves ? 'pointer' : 'default'
      if (!anyMoves) {
        button.style.background = 'transparent'
      }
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
    this.sizeButtons.length = 0
  }
}
