// src/render/pencil-cursor.ts — v1 pencil cursor (Task 4.5).
//
// v1 (`#refreshCursor`) showed an SVG pencil filled with the
// selected palette color over the board. This helper builds the
// same cursor as a CSS value for `Renderer.setCursor`, with the
// whole SVG percent-encoded so any CSS color the host supplies
// (hex, named, rgb(), ...) survives the data URI.

/**
 * CSS cursor value for the v1 pencil filled with `color`, with the
 * v1 hotspot (0 32) and `pointer` fallback.
 */
export function pencilCursor(color: string): string {
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 24 24'>` +
    `<path fill='${color}' stroke='black' d='M7.127 22.562l-7.127 1.438 1.438-7.128 5.689 5.69zm` +
    `1.414-1.414l11.228-11.225-5.69-5.692-11.227 11.227 5.689 5.69zm` +
    `9.768-21.148l-2.816 2.817 5.691 5.691 2.816-2.819-5.691-5.689z'/></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 0 32, pointer`
}

/**
 * Custom board cursor (Task 4.5, shared by both facades since
 * Task 5.1). A string is used as the complete CSS `cursor` value
 * (for example `'crosshair'` or `'url("/cursor.png") 0 32, pointer'`).
 * A function receives the selected palette color as a CSS string
 * and returns the complete CSS `cursor` value; it runs on init and
 * on every color change. Without this option the board shows the
 * v1 pencil cursor filled with the selected color.
 */
export type BoardCursor = string | ((selectedColor: string) => string)

/** Resolves a {@link BoardCursor} option for the selected color. */
export function resolveBoardCursor(cursor: BoardCursor | undefined, selectedColor: string): string {
  if (cursor === undefined) {
    return pencilCursor(selectedColor)
  }
  return typeof cursor === 'string' ? cursor : cursor(selectedColor)
}
