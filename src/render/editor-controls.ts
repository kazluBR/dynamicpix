// src/render/editor-controls.ts — HTML editor controls (Task 5.2).
//
// The v1 editor drew its size arrows as SVG text glyphs around the
// board: decrease/increase width, height, or both, stepping by
// `gridLength` and bounded by a minimum dimension of 3 and the
// pre-allocated maximum of 125x50. These are the same controls as
// real <button> elements (like the palette and zoom controls of
// Phase 4), plus the clear button the spec lists for the editor.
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

/**
 * A row of editor buttons (size arrows and clear) inserted before
 * the board canvas. Owns its DOM element and listeners;
 * `destroy()` removes both.
 */
export class EditorControls {
  private readonly element: HTMLElement
  private readonly sizeButtons: SizeButton[] = []
  private readonly abort = new AbortController()

  constructor(
    container: HTMLElement,
    canvas: HTMLCanvasElement,
    callbacks: EditorControlCallbacks,
  ) {
    const controls = document.createElement('div')
    controls.setAttribute('role', 'group')
    controls.setAttribute('aria-label', 'Editor controls')
    controls.style.display = 'flex'
    controls.style.gap = '4px'
    controls.style.marginBottom = '4px'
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
      button.style.minWidth = '40px'
      button.style.height = '40px'
      button.style.cursor = 'pointer'
      button.addEventListener('click', onClick, { signal })
      controls.appendChild(button)
      return button
    }
    // The six v1 arrows: width, height and both, decrease and increase.
    const arrows: readonly {
      label: string
      ariaLabel: string
      widthDirection: -1 | 0 | 1
      heightDirection: -1 | 0 | 1
    }[] = [
      { label: '←', ariaLabel: 'Decrease width', widthDirection: -1, heightDirection: 0 },
      { label: '→', ariaLabel: 'Increase width', widthDirection: 1, heightDirection: 0 },
      { label: '↑', ariaLabel: 'Decrease height', widthDirection: 0, heightDirection: -1 },
      { label: '↓', ariaLabel: 'Increase height', widthDirection: 0, heightDirection: 1 },
      {
        label: '↖',
        ariaLabel: 'Decrease width and height',
        widthDirection: -1,
        heightDirection: -1,
      },
      { label: '↘', ariaLabel: 'Increase width and height', widthDirection: 1, heightDirection: 1 },
    ]
    for (const arrow of arrows) {
      const button = makeButton(arrow.label, arrow.ariaLabel, () =>
        callbacks.onResize(arrow.widthDirection, arrow.heightDirection),
      )
      this.sizeButtons.push({
        button,
        widthDirection: arrow.widthDirection,
        heightDirection: arrow.heightDirection,
      })
    }
    makeButton('Clear', 'Clear drawing', callbacks.onClear)
    container.insertBefore(controls, canvas)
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
    this.element.remove()
    this.sizeButtons.length = 0
  }
}
