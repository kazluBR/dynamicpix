// E2E tests for the Canvas editor (Tasks 5.1 and 5.2), in a real
// browser against tests/e2e/harness.html: renderer, HTML palette,
// size arrows, clear() and generateJson validation.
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
      // One canvas + palette (group + 2 buttons) + controls
      // (group + 6 arrow buttons, each an inline SVG + path) —
      // a handful, not thousands. No built-in clear button:
      // clearing is the clear() method.
      expect(nodes).toBe(23)
      // Natural v1 cell size (20 CSS px): the board is as large as
      // the grid plus the one-cell calculated-values margin; it
      // does not fit the 640px container.
      const canvasSize = await page.evaluate(() => window.harness.editorCanvasSize())
      expect(canvasSize.cssWidth).toBe((size + 1) * 20)
      expect(canvasSize.cssHeight).toBe((size + 1) * 20)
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
    expect(await page.evaluate(() => window.harness.editorNodeCount())).toBe(23)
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

  test('palette buttons select the paint color and setPalette rebuilds them', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.createEditor(5))
    const palette = page.locator('#editor [aria-label="Color palette"] button')
    await expect(palette).toHaveCount(2)
    await expect(palette.nth(0)).toHaveAttribute('aria-pressed', 'true')
    await expect(palette.nth(1)).toHaveAttribute('aria-pressed', 'false')
    await palette.nth(1).click()
    await expect(palette.nth(1)).toHaveAttribute('aria-pressed', 'true')
    const cell = await editorCellPoint(page, 1, 1)
    await page.mouse.click(cell.x, cell.y)
    expect(await page.evaluate(() => window.harness.editorCellPixel(1, 1))).toEqual(RED)

    // setPalette replaces the colors: buttons rebuild, selection
    // resets to the first paintable color, drawing recolors.
    await page.evaluate(() => window.harness.editorSetPalette(['#ffffff', '#0000ff', '#00ff00']))
    await expect(palette).toHaveCount(2)
    await expect(palette.nth(0)).toHaveAttribute('aria-pressed', 'true')
    await expect(palette.nth(1)).toHaveAttribute('aria-pressed', 'false')
    // The cell kept index 2, so it recolors to the new index 2.
    expect(await page.evaluate(() => window.harness.editorCellPixel(1, 1))).toEqual([
      0, 255, 0, 255,
    ])
  })

  test('size arrows step width and height by the grid step within v1 bounds', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.createEditor(5))
    const cell = await editorCellPoint(page, 0, 0)
    await page.mouse.click(cell.x, cell.y)
    const controls = page.locator('#editor [aria-label="Editor controls"]')
    // 5 - 5 would cross the minimum dimension: decreases disabled.
    await expect(controls.getByLabel('Decrease width', { exact: true })).toBeDisabled()
    await expect(controls.getByLabel('Decrease height', { exact: true })).toBeDisabled()
    await controls.getByLabel('Increase width and height').click()
    let state = await page.evaluate(() => window.harness.editorState())
    expect(state.width).toBe(10)
    expect(state.height).toBe(10)
    expect(state.cells[0]).toBe(1)
    await controls.getByLabel('Decrease width', { exact: true }).click()
    await controls.getByLabel('Increase height', { exact: true }).click()
    state = await page.evaluate(() => window.harness.editorState())
    expect(state.width).toBe(5)
    expect(state.height).toBe(15)
    const json = await page.evaluate(() => window.harness.editorJson())
    expect(json.settings.width).toBe(5)
    expect(json.settings.height).toBe(15)
    expect(json.settings.gridLength).toBe(5)
    expect(json.points).toHaveLength(15)
    expect(json.points[0]).toHaveLength(5)
  })

  test('setGridStep changes the arrow step without resetting the board', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.createEditor(5))
    const cell = await editorCellPoint(page, 0, 0)
    await page.mouse.click(cell.x, cell.y)
    const controls = page.locator('#editor [aria-label="Editor controls"]')
    await page.evaluate(() => window.harness.editorSetGridStep(3))
    let state = await page.evaluate(() => window.harness.editorState())
    expect(state.width).toBe(5)
    expect(state.height).toBe(5)
    expect(state.cells[0]).toBe(1)
    // Decrease would cross the minimum dimension (5 - 3 < 3), so
    // the bounds refresh for the new step keeps it disabled.
    await expect(controls.getByLabel('Decrease width', { exact: true })).toBeDisabled()
    // Increase both now grows by 3, with no reset to 3x3 first.
    await controls.getByLabel('Increase width and height').click()
    state = await page.evaluate(() => window.harness.editorState())
    expect(state.width).toBe(8)
    expect(state.height).toBe(8)
    expect(state.cells[0]).toBe(1)
    // At 8x8 a decrease step of 3 is back within bounds.
    await expect(controls.getByLabel('Decrease width', { exact: true })).toBeEnabled()
    // The deprecated setGridLength only resizes in v2: the board
    // goes to 10x10 but the step stays 3 (v1 also set the step
    // to 10, so the next increase jumped 10 -> 20).
    await page.evaluate(() => window.harness.editorSetGridLength(10))
    state = await page.evaluate(() => window.harness.editorState())
    expect(state.width).toBe(10)
    expect(state.height).toBe(10)
    expect(state.cells[0]).toBe(1)
    await controls.getByLabel('Increase width and height').click()
    state = await page.evaluate(() => window.harness.editorState())
    expect(state.width).toBe(13)
    expect(state.height).toBe(13)
    const json = await page.evaluate(() => window.harness.editorJson())
    expect(json.settings.gridLength).toBe(3)
  })

  test('size arrows sit around the board in the v1 layout and resizing grows the canvas', async ({
    page,
  }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.createEditor(5))
    const controls = page.locator('#editor [aria-label="Editor controls"]')
    const canvasBox = await page.locator('#editor canvas').boundingBox()
    if (canvasBox === null) {
      throw new Error('editor canvas bounding box missing')
    }
    const boxOf = async (
      label: string,
    ): Promise<{ x: number; y: number; width: number; height: number }> => {
      const box = await controls.getByLabel(label, { exact: true }).boundingBox()
      if (box === null) {
        throw new Error(`bounding box missing for ${label}`)
      }
      return box
    }
    const canvasRight = canvasBox.x + canvasBox.width
    const canvasBottom = canvasBox.y + canvasBox.height
    // Width arrows: right of the board, vertically within it,
    // decrease nearer than increase.
    const decreaseWidth = await boxOf('Decrease width')
    const increaseWidth = await boxOf('Increase width')
    expect(decreaseWidth.x).toBeGreaterThanOrEqual(canvasRight)
    expect(increaseWidth.x).toBeGreaterThan(decreaseWidth.x)
    for (const box of [decreaseWidth, increaseWidth]) {
      expect(box.y).toBeGreaterThanOrEqual(canvasBox.y)
      expect(box.y + box.height).toBeLessThanOrEqual(canvasBottom)
    }
    // Height arrows: below the board, horizontally within it,
    // decrease nearer than increase.
    const decreaseHeight = await boxOf('Decrease height')
    const increaseHeight = await boxOf('Increase height')
    expect(decreaseHeight.y).toBeGreaterThanOrEqual(canvasBottom)
    expect(increaseHeight.y).toBeGreaterThan(decreaseHeight.y)
    for (const box of [decreaseHeight, increaseHeight]) {
      expect(box.x).toBeGreaterThanOrEqual(canvasBox.x)
      expect(box.x + box.width).toBeLessThanOrEqual(canvasRight)
    }
    // Combined arrows: bottom-right diagonal, decrease nearer the
    // corner than increase.
    const decreaseBoth = await boxOf('Decrease width and height')
    const increaseBoth = await boxOf('Increase width and height')
    expect(decreaseBoth.x).toBeGreaterThanOrEqual(canvasRight)
    expect(decreaseBoth.y).toBeGreaterThanOrEqual(canvasBottom)
    expect(increaseBoth.x).toBeGreaterThan(decreaseBoth.x)
    expect(increaseBoth.y).toBeGreaterThan(decreaseBoth.y)

    // Resizing visibly grows the canvas at the natural cell size:
    // 5x5 plus the margin at 20px cells is 120px, one both-step
    // (to 10x10) makes it 220px.
    const before = await page.evaluate(() => window.harness.editorCanvasSize())
    expect(before.cssWidth).toBe(120)
    expect(before.cssHeight).toBe(120)
    await controls.getByLabel('Increase width and height').click()
    const after = await page.evaluate(() => window.harness.editorCanvasSize())
    expect(after.cssWidth).toBe(220)
    expect(after.cssHeight).toBe(220)
    const state = await page.evaluate(() => window.harness.editorState())
    expect(state.width).toBe(10)
    expect(state.height).toBe(10)
  })

  test('clear() blanks the drawing and undo restores it, with no built-in button', async ({
    page,
  }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.createEditor(5))
    const cell = await editorCellPoint(page, 2, 2)
    await page.mouse.click(cell.x, cell.y)
    expect(await page.evaluate(() => window.harness.editorCellPixel(2, 2))).toEqual(BLACK)
    const changes = await page.evaluate(() => window.harness.editorChanges())
    // The library imposes no labeled clear button on the host.
    await expect(page.locator('#editor').getByRole('button', { name: /clear/i })).toHaveCount(0)
    await page.evaluate(() => window.harness.editorClear())
    expect(await page.evaluate(() => window.harness.editorCellPixel(2, 2))).toEqual(WHITE)
    expect(await page.evaluate(() => window.harness.editorChanges())).toBe(changes + 1)
    await page.evaluate(() => window.harness.editorUndo())
    expect(await page.evaluate(() => window.harness.editorCellPixel(2, 2))).toEqual(BLACK)
  })

  test('calculated values follow the pointer, the preview, and clear on leave', async ({
    page,
  }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.createEditor(5))
    await page.locator('#editor canvas').scrollIntoViewIfNeeded()
    // No pointer on the board: the margin is blank.
    expect(await page.evaluate(() => window.harness.editorMarginPixels())).toEqual({
      right: 0,
      bottom: 0,
    })
    // Drag a 3-cell segment: during the preview both calculated
    // numbers are already drawn in the margin.
    const start = await editorCellPoint(page, 0, 0)
    const end = await editorCellPoint(page, 2, 0)
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(end.x, end.y, { steps: 5 })
    await page.waitForTimeout(50)
    const during = await page.evaluate(() => window.harness.editorMarginPixels())
    expect(during.right).toBeGreaterThan(0)
    expect(during.bottom).toBeGreaterThan(0)
    await page.mouse.up()
    // Hovering the committed run keeps the numbers; leaving the
    // board clears them.
    const hover = await editorCellPoint(page, 1, 0)
    await page.mouse.move(hover.x, hover.y)
    await page.waitForTimeout(50)
    const hovering = await page.evaluate(() => window.harness.editorMarginPixels())
    expect(hovering.right).toBeGreaterThan(0)
    expect(hovering.bottom).toBeGreaterThan(0)
    await page.mouse.move(5, 5)
    await page.waitForTimeout(50)
    expect(await page.evaluate(() => window.harness.editorMarginPixels())).toEqual({
      right: 0,
      bottom: 0,
    })
  })

  test('generateJson structure at 5x5 and 20x20 loads into the nonogram', async ({ page }) => {
    await openHarness(page)
    for (const size of [5, 20]) {
      await page.evaluate((n) => window.harness.createEditor(n), size)
      await page.locator('#editor canvas').scrollIntoViewIfNeeded()
      const start = await editorCellPoint(page, 0, 0)
      const end = await editorCellPoint(page, 2, 0)
      await page.mouse.move(start.x, start.y)
      await page.mouse.down()
      await page.mouse.move(end.x, end.y, { steps: 5 })
      await page.waitForTimeout(50)
      await page.mouse.up()
      const json = await page.evaluate(() => window.harness.editorJson())
      // Exact v1 structure: same fields, dimensions and clue lists.
      expect(Object.keys(json).sort()).toEqual([
        'colors',
        'horizontalNumbers',
        'points',
        'settings',
        'verticalNumbers',
      ])
      expect(json.settings.width).toBe(size)
      expect(json.settings.height).toBe(size)
      expect(json.settings.gridLength).toBe(5)
      expect(json.points).toHaveLength(size)
      expect(json.points[0]?.slice(0, 3)).toEqual([1, 1, 1])
      expect(json.horizontalNumbers).toHaveLength(size)
      expect(json.verticalNumbers).toHaveLength(size)
      expect(json.horizontalNumbers[0]).toEqual([{ number: 3, color: 1 }])
      // The generated JSON loads into the v2 nonogram (full
      // round-trip play is Task 5.3).
      await page.evaluate((puzzle) => window.harness.loadPuzzleJson(puzzle), json)
      const gameState = await page.evaluate(() => window.harness.getState())
      expect(gameState.width).toBe(size)
      expect(gameState.height).toBe(size)
    }
  })
})
