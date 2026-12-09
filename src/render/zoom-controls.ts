// src/render/zoom-controls.ts — HTML zoom buttons (Task 4.4).
//
// Zoom is a canvas scale, never the v1 O(grid) attribute rewrite:
// these buttons only ask the facade for a new factor, and the
// facade resizes the single canvas and redraws once. Real <button>
// elements, like the color palette (Task 4.3), so touch, mouse and
// keyboard focus all work. Pinch zoom is Phase 6; the scale base
// it will drive is the facade's `setZoom`.

import { MAX_ZOOM, MIN_ZOOM } from '../facade-session.js'

/** Multiplicative step applied by the zoom in/out buttons. */
export const ZOOM_STEP = 1.25

export interface ZoomControlCallbacks {
  readonly onZoomIn: () => void
  readonly onZoomOut: () => void
  readonly onZoomReset: () => void
}

/**
 * A row of zoom buttons (out, reset with the current percentage,
 * in) inserted before the board canvas. Owns its DOM element and
 * listeners; `destroy()` removes both.
 */
export class ZoomControls {
  private readonly element: HTMLElement
  private readonly zoomOutButton: HTMLButtonElement
  private readonly resetButton: HTMLButtonElement
  private readonly zoomInButton: HTMLButtonElement
  private readonly abort = new AbortController()

  constructor(container: HTMLElement, canvas: HTMLCanvasElement, callbacks: ZoomControlCallbacks) {
    const controls = document.createElement('div')
    controls.setAttribute('role', 'group')
    controls.setAttribute('aria-label', 'Zoom controls')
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
    this.zoomOutButton = makeButton('−', 'Zoom out', callbacks.onZoomOut)
    this.resetButton = makeButton('100%', 'Reset zoom', callbacks.onZoomReset)
    this.zoomInButton = makeButton('+', 'Zoom in', callbacks.onZoomIn)
    container.insertBefore(controls, canvas)
    this.element = controls
  }

  /** Shows the current factor and disables steps past the bounds. */
  refresh(zoom: number): void {
    this.resetButton.textContent = `${Math.round(zoom * 100)}%`
    this.zoomOutButton.disabled = zoom <= MIN_ZOOM
    this.zoomInButton.disabled = zoom >= MAX_ZOOM
  }

  destroy(): void {
    this.abort.abort()
    this.element.remove()
  }
}
