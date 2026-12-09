// E2E tests for the Canvas nonogram renderer (Task 4.2), in a real
// browser against tests/e2e/harness.html.
//
// Visual regression approach: screenshots are captured and attached
// to the test report, and the assertions sample exact canvas pixels
// at known coordinates (cell centers, clue squares, highlight
// borders) with zero tolerance on flat colors. Committed PNG
// snapshots are deliberately not used: they are platform-specific
// binaries, and this repository's push path (GitHub connector,
// UTF-8 snapshot commits) cannot carry them. Pixel sampling proves
// the same layout contract reproducibly on any platform.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const WHITE = [255, 255, 255, 255]
const BLACK = [0, 0, 0, 255]

async function openHarness(page: Page): Promise<void> {
  await page.goto('/tests/e2e/harness.html')
  await page.waitForFunction(() => window.harness !== undefined)
}

test.describe('nonogram Canvas renderer', () => {
  test('renders 20x20 and 30x30 puzzles on a single canvas', async ({ page }, info) => {
    await openHarness(page)
    for (const size of [20, 30]) {
      await page.evaluate((n) => window.harness.create(n), size)
      await expect(page.locator('#board canvas')).toHaveCount(1)
      const canvasSize = await page.evaluate(() => window.harness.canvasSize())
      expect(canvasSize.cssWidth).toBe(640)
      expect(canvasSize.cssHeight).toBeGreaterThan(0)
      // Empty board: cell centers are background white, clue squares
      // carry the run color (black in the generated puzzle).
      expect(await page.evaluate(() => window.harness.cellPixel(0, 0))).toEqual(WHITE)
      const cluePixel = await page.evaluate(() => {
        const center = window.harness.cellCenter(0, 0)
        const border = window.harness.cellBorder(0, 0)
        // Half a cell left of the board edge is the nearest clue;
        // sample its corner, away from the white number glyph.
        const cell = (center.x - border.x) * 2
        return window.harness.pixelAt(border.x - cell * 0.85, center.y - cell * 0.35)
      })
      expect(cluePixel).toEqual(BLACK)
      const screenshot = await page.locator('#board').screenshot()
      await info.attach(`nonogram-${size}x${size}.png`, {
        body: screenshot,
        contentType: 'image/png',
      })
      expect(screenshot.length).toBeGreaterThan(1000)
    }
  })

  test('paints by coordinates, verifies state, undo/redo and check', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.create(20))
    await page.evaluate(() => window.harness.paint(0, 0))
    expect(await page.evaluate(() => window.harness.cellPixel(0, 0))).toEqual(BLACK)
    let state = await page.evaluate(() => window.harness.getState())
    expect(state.cells[0]).toBe(1)
    expect(await page.evaluate(() => window.harness.checkResult())).toBe('incomplete')

    await page.evaluate(() => window.harness.undo())
    expect(await page.evaluate(() => window.harness.cellPixel(0, 0))).toEqual(WHITE)
    await page.evaluate(() => window.harness.redo())
    expect(await page.evaluate(() => window.harness.cellPixel(0, 0))).toEqual(BLACK)

    // loadState round-trips through the renderer.
    state = await page.evaluate(() => window.harness.getState())
    await page.evaluate(() => window.harness.undo())
    await page.evaluate((saved) => window.harness.loadState(saved), state)
    expect(await page.evaluate(() => window.harness.cellPixel(0, 0))).toEqual(BLACK)

    await page.evaluate(() => window.harness.solve())
    expect(await page.evaluate(() => window.harness.checkResult())).toBe('valid')
  })

  test('makeMove relays without echo and marks render', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => {
      window.harness.create(20)
      window.harness.createSecond(20)
    })
    const move = {
      action: 'PAINT' as const,
      color: 1 as never,
      squares: [{ i: 1, j: 1, previousColor: 0 as never }],
    }
    await page.evaluate((m) => window.harness.makeMove(m), move)
    await page.evaluate((m) => window.harness.relayToSecond(m), move)
    // Receiving a move never re-emits receiveMove (no echo loop).
    expect(await page.evaluate(() => window.harness.receivedMoves())).toEqual([])
    const second = await page.evaluate(() => window.harness.secondState())
    expect(second.cells[21]).toBe(1)

    await page.evaluate(() => window.harness.mark(2, 2))
    const marked = await page.evaluate(() => window.harness.getState())
    expect(marked.marks[42]).toBe(true)
    // The mark bullet is gray at the cell center.
    const pixel = await page.evaluate(() => window.harness.cellPixel(2, 2))
    expect(pixel[0]).toBeGreaterThan(80)
    expect(pixel[0]).toBeLessThan(180)
    expect(pixel[0]).toBe(pixel[1])
    expect(pixel[1]).toBe(pixel[2])
  })

  test('hover highlights the row/column rule lines and clears on leave', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.create(20))
    const center = await page.evaluate(() => window.harness.cellCenter(3, 3))
    const border = await page.evaluate(() => window.harness.cellBorder(3, 3))
    await page.mouse.move(center.x, center.y)
    await page.waitForTimeout(50)
    // Scan across the border: the 2px rule line antialiases against
    // the fractional cell size, so take the most magenta sample.
    const highlighted = await page.evaluate((point) => {
      let best = window.harness.pixelAt(point.x, point.y)
      for (let dx = -3; dx <= 3; dx += 0.5) {
        const pixel = window.harness.pixelAt(point.x + dx, point.y)
        const score = (pixel[0] ?? 0) + (pixel[2] ?? 0) - 2 * (pixel[1] ?? 0)
        const bestScore = (best[0] ?? 0) + (best[2] ?? 0) - 2 * (best[1] ?? 0)
        if (score > bestScore) {
          best = pixel
        }
      }
      return best
    }, border)
    // Magenta rule line (#ff00ff), allowing antialiasing on red/blue.
    expect(highlighted[0]).toBeGreaterThan(200)
    expect(highlighted[1]).toBeLessThan(80)
    expect(highlighted[2]).toBeGreaterThan(200)

    await page.mouse.move(5, 5)
    await page.waitForTimeout(50)
    const cleared = await page.evaluate((point) => window.harness.pixelAt(point.x, point.y), border)
    expect(cleared[1]).toBeGreaterThan(80)
  })

  test('showErrorsImmediately crosses a wrongly painted cell', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.create(20, true))
    // Generated solution at (2, 0) is empty; painting it is an error.
    await page.evaluate(() => window.harness.paint(2, 0))
    // Inverted black cross over the black square: some pixel near
    // the cell center is white (the glyph antialiases at the exact
    // center, so scan the middle of the cell).
    const hasWhite = await page.evaluate(() => {
      const center = window.harness.cellCenter(2, 0)
      for (let dx = -6; dx <= 6; dx += 1) {
        for (let dy = -6; dy <= 6; dy += 1) {
          const pixel = window.harness.pixelAt(center.x + dx, center.y + dy)
          if (pixel[0] === 255 && pixel[1] === 255 && pixel[2] === 255) {
            return true
          }
        }
      }
      return false
    })
    expect(hasWhite).toBe(true)
  })

  test('renders the Mario fixture and solves it', async ({ page }, info) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.loadMario())
    await expect(page.locator('#board canvas')).toHaveCount(1)
    const screenshot = await page.locator('#board').screenshot()
    await info.attach('nonogram-mario.png', {
      body: screenshot,
      contentType: 'image/png',
    })
    await page.evaluate(() => window.harness.solve())
    expect(await page.evaluate(() => window.harness.checkResult())).toBe('valid')
    const solved = await page.locator('#board').screenshot()
    await info.attach('nonogram-mario-solved.png', {
      body: solved,
      contentType: 'image/png',
    })
    expect(solved.equals(screenshot)).toBe(false)
  })
})

test.describe('device pixel ratio', () => {
  test.use({ deviceScaleFactor: 2 })

  test('backing store scales by DPR while layout stays in CSS pixels', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.create(20))
    const canvasSize = await page.evaluate(() => window.harness.canvasSize())
    expect(canvasSize.cssWidth).toBe(640)
    expect(canvasSize.width).toBe(1280)
    // clientHeight rounds the fractional CSS height; allow 1px.
    expect(Math.abs(canvasSize.height - canvasSize.cssHeight * 2)).toBeLessThanOrEqual(1)
  })
})
