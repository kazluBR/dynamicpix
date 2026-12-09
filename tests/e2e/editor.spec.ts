// E2E tests for the Canvas editor renderer (Task 5.1), in a real
// browser against tests/e2e/harness.html. Editor-specific controls
// (HTML palette, size arrows, clear, generateJson validation) are
// Task 5.2 and expand this file then.
//
// The headline assertion is the DOM node count: the v1 editor
// pre-allocated a fixed 125x50 SVG grid (12,500 squares plus
// auxiliaries) whatever the board size; the v2 editor is one
// canvas at any size.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const WHITE = [255, 255, 255, 255]
const BLACK = [0, 0, 0, 255]
const RED = [255, 0, 0, 255]

async function openHarness(page: Page): Promise<void> {
  await page.goto('/tests/e2e/harness.html')
  await page.waitForFunction(() => window.harness !== undefined)
}

/** Page coordinates of an editor cell center (canvas offset included). */
async function editorCellPoint(
  page: Page,
  i: number,
  j: number,
): Promise<{ x: number; y: number }> {
  const box = await page.locator('#editor canvas').boundingBox()
  if (box === null) {
    throw new Error('editor canvas bounding box missing')
  }
  const center = await page.evaluate(
    (cell: { i: number; j: number }) => window.harness.editorCellCenter(cell.i, cell.j),
    { i, j },
  )
  return { x: box.x + center.x, y: box.y + center.y }
}

test.describe('editor Canvas renderer', () => {
  test('opens 5x5 and 20x20 on a single canvas with a handful of DOM nodes', async ({
    page,
  }, info) => {
    await openHarness(page)
    for (const size of [5, 20]) {
      await page.evaluate((n) => window.harness.createEditor(n), size)
      await expect(page.locator('#editor canvas')).toHaveCount(1)
      const nodes = await page.evaluate(() => window.harness.editorNodeCount())
      // One canvas, no controls yet (Task 5.2) — not thousands.
      expect(nodes).toBe(1)
      const canvasSize = await page.evaluate(() => window.harness.editorCanvasSize())
      expect(canvasSize.cssWidth).toBe(640)
      expect(canvasSize.cssHeight).toBe(640)
      expect(await page.evaluate(() => window.harness.editorCellPixel(0, 0))).toEqual(WHITE)
      const screenshot = await page.locator('#editor').screenshot()
      await info.attach(`editor-${size}x${size}.png`, {
        body: screenshot,
        contentType: 'image/png',
      })
      expect(screenshot.length).toBeGreaterThan(1000)
    }
  })

  test('setGridLength redraws the same canvas without recreating nodes', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.createEditor(5))
    // Paint one cell, then grow the grid: drawing and canvas survive.
    const cell = await editorCellPoint(page, 0, 0)
    await page.mouse.click(cell.x, cell.y)
    expect(await page.evaluate(() => window.harness.editorCellPixel(0, 0))).toEqual(BLACK)
    await page.evaluate(() => {
      const canvas = document.querySelector('#editor canvas')
      ;(window as unknown as { editorCanvasRef: Element | null }).editorCanvasRef = canvas
      window.harness.editorSetGridLength(20)
    })
    await expect(page.locator('#editor canvas')).toHaveCount(1)
    const sameCanvas = await page.evaluate(
      () =>
        document.querySelector('#editor canvas') ===
        (window as unknown as { editorCanvasRef: Element | null }).editorCanvasRef,
    )
    expect(sameCanvas).toBe(true)
    expect(await page.evaluate(() => window.harness.editorNodeCount())).toBe(1)
    const state = await page.evaluate(() => window.harness.editorState())
    expect(state.width).toBe(20)
    expect(state.cells[0]).toBe(1)
    expect(await page.evaluate(() => window.harness.editorCellPixel(0, 0))).toEqual(BLACK)
    const json = await page.evaluate(() => window.harness.editorJson())
    expect(json.settings.width).toBe(20)
    expect(json.points[0]?.[0]).toBe(1)
  })

  test('paints with drag preview, middle button cycles color, right button does not mark', async ({
    page,
  }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.createEditor(5))
    const changesBefore = await page.evaluate(() => window.harness.editorChanges())

    // Drag preview: cells show painted while held, state commits
    // only on release, as one change notification.
    const start = await editorCellPoint(page, 0, 1)
    const end = await editorCellPoint(page, 2, 1)
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(end.x, end.y, { steps: 5 })
    await page.waitForTimeout(50)
    expect(await page.evaluate(() => window.harness.editorCellPixel(2, 1))).toEqual(BLACK)
    const during = await page.evaluate(() => window.harness.editorState())
    expect(during.cells[1 * 5 + 2]).toBe(0)
    await page.mouse.up()
    const after = await page.evaluate(() => window.harness.editorState())
    expect(after.cells[1 * 5 + 0]).toBe(1)
    expect(after.cells[1 * 5 + 2]).toBe(1)
    expect(await page.evaluate(() => window.harness.editorChanges())).toBe(changesBefore + 1)

    // Middle button cycles black -> red; the pencil cursor follows.
    await page.mouse.click(start.x, start.y, { button: 'middle' })
    const cursor = await page.evaluate(() => window.harness.editorCursorStyle())
    expect(cursor).toContain('data:image/svg+xml')
    const target = await editorCellPoint(page, 4, 4)
    await page.mouse.click(target.x, target.y)
    expect(await page.evaluate(() => window.harness.editorCellPixel(4, 4))).toEqual(RED)

    // Right button: the editor has no mark layer, nothing changes.
    const before = await page.evaluate(() => window.harness.editorState())
    const right = await editorCellPoint(page, 3, 3)
    await page.mouse.click(right.x, right.y, { button: 'right' })
    const afterRight = await page.evaluate(() => window.harness.editorState())
    expect(afterRight.cells).toEqual(before.cells)
    expect(afterRight.marks.every((mark) => !mark)).toBe(true)
  })
})
