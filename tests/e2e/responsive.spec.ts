// E2E tests for responsive sizing (Task 6.1): the nonogram canvas
// follows its container through the ResizeObserver at 360px,
// 768px and 1280px without overflowing, keeps a minimum legible
// cell size (scrolling inside the wrapper instead of shrinking
// further), and stays playable after a live container resize.
// The editor keeps its natural 20px cell size at every width and
// scrolls inside the wrapper when the board does not fit.
//
// Task 6.4 extends this spec with the examples/ pages at the
// same three widths.
//
// Screenshots are attached to the report, following the visual
// regression approach of the other E2E specs (no committed PNGs).
import { expect, test } from '@playwright/test'
import type { Page, TestInfo } from '@playwright/test'

const WIDTHS = [360, 768, 1280]

async function openHarness(page: Page): Promise<void> {
  await page.goto('/tests/e2e/harness.html')
  await page.waitForFunction(() => window.harness !== undefined)
}

/**
 * Sizes a harness container like the documented wrapper
 * (examples/style.css): full available width, overflow auto, so
 * an oversized board scrolls inside instead of overflowing.
 */
async function setContainerWidth(page: Page, id: string, width: number): Promise<void> {
  await page.evaluate(
    (args: { id: string; width: number }) => {
      const element = document.getElementById(args.id)
      if (element === null) {
        throw new Error(`container #${args.id} missing`)
      }
      element.style.width = `${args.width}px`
      element.style.maxWidth = '100%'
      element.style.overflow = 'auto'
    },
    { id, width },
  )
}

async function attachScreenshot(page: Page, info: TestInfo, name: string): Promise<void> {
  const screenshot = await page.screenshot()
  await info.attach(name, { body: screenshot, contentType: 'image/png' })
  expect(screenshot.length).toBeGreaterThan(1000)
}

/** Clicks a nonogram cell center through real pointer events. */
async function clickCell(page: Page, i: number, j: number): Promise<void> {
  const box = await page.locator('#board canvas').boundingBox()
  if (box === null) {
    throw new Error('canvas bounding box missing')
  }
  const center = await page.evaluate(
    (cell: { i: number; j: number }) => window.harness.cellCenter(cell.i, cell.j),
    { i, j },
  )
  await page.mouse.click(box.x + center.x, box.y + center.y)
}

test.describe('responsive sizing', () => {
  for (const width of WIDTHS) {
    test(`nonogram fits a ${width}px container and stays playable`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 900 })
      await openHarness(page)
      await setContainerWidth(page, 'board', width)
      await page.evaluate(() => window.harness.create(20))
      await expect(page.locator('#board canvas')).toHaveCount(1)
      // The canvas fits the container exactly and the page itself
      // never scrolls sideways.
      await expect
        .poll(async () => (await page.evaluate(() => window.harness.canvasSize())).cssWidth)
        .toBe(width)
      const pageOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(pageOverflow).toBeLessThanOrEqual(0)
      await attachScreenshot(page, info, `nonogram-${width}px.png`)
      // Playable at this size: a real click paints the aimed cell.
      await clickCell(page, 2, 3)
      const state = await page.evaluate(() => window.harness.getState())
      expect(state.cells[3 * state.width + 2]).toBe(1)
    })

    test(`editor keeps natural cell size in a ${width}px container`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 900 })
      await openHarness(page)
      await setContainerWidth(page, 'editor', width)
      await page.evaluate(() => window.harness.createEditor(20))
      // Natural size: (20 board + 1 margin) cells at 20px, at
      // every container width — never shrunk to fit.
      const size = await page.evaluate(() => window.harness.editorCanvasSize())
      expect(size.cssWidth).toBe(420)
      expect(size.cssHeight).toBe(420)
      const pageOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(pageOverflow).toBeLessThanOrEqual(0)
      await attachScreenshot(page, info, `editor-${width}px.png`)
      // Playable: a real click on a visible cell paints it.
      const box = await page.locator('#editor canvas').boundingBox()
      if (box === null) {
        throw new Error('editor canvas bounding box missing')
      }
      const center = await page.evaluate(() => window.harness.editorCellCenter(1, 1))
      await page.mouse.click(box.x + center.x, box.y + center.y)
      const state = await page.evaluate(() => window.harness.editorState())
      expect(state.cells[state.width + 1]).toBe(1)
    })
  }

  test('board follows a live container resize and clicks still land', async ({ page }, info) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await openHarness(page)
    await setContainerWidth(page, 'board', 1000)
    await page.evaluate(() => window.harness.create(20))
    await expect
      .poll(async () => (await page.evaluate(() => window.harness.canvasSize())).cssWidth)
      .toBe(1000)
    // Shrink the container with the instance alive: the
    // ResizeObserver refits the canvas to the new width.
    await setContainerWidth(page, 'board', 360)
    await expect
      .poll(async () => (await page.evaluate(() => window.harness.canvasSize())).cssWidth)
      .toBe(360)
    await attachScreenshot(page, info, 'nonogram-live-resize-360px.png')
    await clickCell(page, 4, 1)
    let state = await page.evaluate(() => window.harness.getState())
    expect(state.cells[state.width + 4]).toBe(1)
    // Grow it back: same instance, same drawing, clicks still land.
    await setContainerWidth(page, 'board', 768)
    await expect
      .poll(async () => (await page.evaluate(() => window.harness.canvasSize())).cssWidth)
      .toBe(768)
    await clickCell(page, 0, 0)
    state = await page.evaluate(() => window.harness.getState())
    expect(state.cells[0]).toBe(1)
    expect(state.cells[state.width + 4]).toBe(1)
  })

  test('large grid keeps the minimum cell size and scrolls in the wrapper', async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 360, height: 900 })
    await openHarness(page)
    await setContainerWidth(page, 'board', 360)
    await page.evaluate(() => window.harness.create(50))
    // 50 board cells plus clues and margin at the 12px minimum
    // cannot fit 360px: the canvas keeps the minimum and the
    // container scrolls, the page does not overflow.
    const size = await page.evaluate(() => window.harness.canvasSize())
    expect(size.cssWidth).toBeGreaterThan(360)
    const scroll = await page.evaluate(() => {
      const element = document.getElementById('board')
      if (element === null) {
        throw new Error('board container missing')
      }
      return {
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
        pageOverflow:
          document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }
    })
    expect(scroll.scrollWidth).toBeGreaterThan(scroll.clientWidth)
    expect(scroll.pageOverflow).toBeLessThanOrEqual(0)
    await attachScreenshot(page, info, 'nonogram-50x50-360px-scroll.png')
    // Still playable on the visible part.
    await clickCell(page, 0, 0)
    const state = await page.evaluate(() => window.harness.getState())
    expect(state.cells[0]).toBe(1)
  })
})

test.describe('responsive examples (Task 6.4)', () => {
  for (const width of WIDTHS) {
    test(`nonogram example opens and plays at ${width}px`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/examples/nonogram.html')
      await expect(page.locator('#board canvas')).toHaveCount(1)
      await expect(page.locator('#status')).toContainText('Mario puzzle loaded')
      const pageOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(pageOverflow).toBeLessThanOrEqual(0)
      await attachScreenshot(page, info, `example-nonogram-${width}px.png`)
      // Playable: click the board, then Check reports through the
      // status line instead of the v1 alert.
      const box = await page.locator('#board canvas').boundingBox()
      if (box === null) {
        throw new Error('example canvas bounding box missing')
      }
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
      await page.getByRole('button', { name: 'Check' }).click()
      await expect(page.locator('#status')).toContainText('Check:')
    })

    test(`editor example opens and draws at ${width}px`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/examples/editor.html')
      await expect(page.locator('#editor canvas')).toHaveCount(1)
      await expect(page.locator('#status')).toContainText('Drawing 10 x 10')
      const pageOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(pageOverflow).toBeLessThanOrEqual(0)
      await attachScreenshot(page, info, `example-editor-${width}px.png`)
      // Editable: a click paints and onChange updates the status;
      // Export JSON is wired (download event fires).
      const box = await page.locator('#editor canvas').boundingBox()
      if (box === null) {
        throw new Error('example editor canvas bounding box missing')
      }
      await page.mouse.click(box.x + 50, box.y + 50)
      // The example page wires its own Clear button to
      // editor.clear() (the library ships no labeled button).
      await page.getByRole('button', { name: 'Clear', exact: true }).click()
      const download = page.waitForEvent('download')
      await page.getByRole('button', { name: 'Export JSON' }).click()
      expect((await download).suggestedFilename()).toBe('puzzle.json')
      await expect(page.locator('#status')).toContainText('Exported puzzle.json')
    })
  }
})
