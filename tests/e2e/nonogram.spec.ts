// E2E tests for the Canvas nonogram renderer (Task 4.2), the
// Pointer Events input (Task 4.3) and v1 interaction parity
// (Task 4.5: drag preview, pencil cursor, middle button), in a real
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

/** Page coordinates of a cell center (canvas offset included). */
async function cellPoint(page: Page, i: number, j: number): Promise<{ x: number; y: number }> {
  const box = await page.locator('#board canvas').boundingBox()
  if (box === null) {
    throw new Error('canvas bounding box missing')
  }
  const center = await page.evaluate(
    (cell: { i: number; j: number }) => window.harness.cellCenter(cell.i, cell.j),
    { i, j },
  )
  return { x: box.x + center.x, y: box.y + center.y }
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
    // The mark bullet is gray near the cell center (scan the
    // middle of the cell: the glyph antialiases at the exact
    // center at some cell sizes).
    const pixel = await page.evaluate(() => {
      const center = window.harness.cellCenter(2, 2)
      let darkest = window.harness.pixelAt(center.x, center.y)
      for (let dx = -4; dx <= 4; dx += 1) {
        for (let dy = -4; dy <= 4; dy += 1) {
          const sample = window.harness.pixelAt(center.x + dx, center.y + dy)
          if ((sample[0] ?? 255) < (darkest[0] ?? 255)) {
            darkest = sample
          }
        }
      }
      return darkest
    })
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

  test('calculated values follow the pointer, the preview, and clear on leave', async ({
    page,
  }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.create(20))
    // No pointer on the board: the margin is blank.
    expect(await page.evaluate(() => window.harness.marginPixels())).toEqual({
      right: 0,
      bottom: 0,
    })
    // Drag a segment: during the preview both calculated numbers
    // are already drawn in the margin.
    const start = await cellPoint(page, 0, 1)
    const end = await cellPoint(page, 3, 1)
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(end.x, end.y, { steps: 5 })
    await page.waitForTimeout(50)
    const during = await page.evaluate(() => window.harness.marginPixels())
    expect(during.right).toBeGreaterThan(0)
    expect(during.bottom).toBeGreaterThan(0)
    await page.mouse.up()
    const hover = await cellPoint(page, 2, 1)
    await page.mouse.move(hover.x, hover.y)
    await page.waitForTimeout(50)
    const hovering = await page.evaluate(() => window.harness.marginPixels())
    expect(hovering.right).toBeGreaterThan(0)
    expect(hovering.bottom).toBeGreaterThan(0)
    await page.mouse.move(5, 5)
    await page.waitForTimeout(50)
    expect(await page.evaluate(() => window.harness.marginPixels())).toEqual({
      right: 0,
      bottom: 0,
    })
  })

  test('showLiveErrors crosses a wrongly painted cell', async ({ page }) => {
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

test.describe('pointer input (mouse)', () => {
  test('click paints, drag paints the path as one move, undo reverts the drag', async ({
    page,
  }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.create(20))

    // Moving without a button held never paints.
    const hoverStart = await cellPoint(page, 0, 1)
    const hoverEnd = await cellPoint(page, 3, 1)
    await page.mouse.move(hoverStart.x, hoverStart.y)
    await page.mouse.move(hoverEnd.x, hoverEnd.y, { steps: 5 })
    await page.waitForTimeout(50)
    let state = await page.evaluate(() => window.harness.getState())
    expect(state.cells.slice(20, 24)).toEqual([0, 0, 0, 0])
    expect(await page.evaluate(() => window.harness.receivedMoves())).toEqual([])

    // Drag across row 0: every path cell paints, one history entry,
    // one receiveMove with all squares.
    const start = await cellPoint(page, 0, 0)
    const end = await cellPoint(page, 3, 0)
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(end.x, end.y, { steps: 3 })
    await page.mouse.up()
    state = await page.evaluate(() => window.harness.getState())
    expect(state.cells.slice(0, 4)).toEqual([1, 1, 1, 1])
    expect(state.historyLength).toBe(2)
    const moves = await page.evaluate(() => window.harness.receivedMoves())
    expect(moves).toHaveLength(1)
    expect(moves[0]?.action).toBe('PAINT')
    expect(moves[0]?.squares.map((square) => square.i)).toEqual([0, 1, 2, 3])

    await page.evaluate(() => window.harness.undo())
    state = await page.evaluate(() => window.harness.getState())
    expect(state.cells.slice(0, 4)).toEqual([0, 0, 0, 0])
    await page.evaluate(() => window.harness.redo())

    // Clicking a painted cell with the selected color erases it.
    await page.mouse.click(start.x, start.y)
    state = await page.evaluate(() => window.harness.getState())
    expect(state.cells[0]).toBe(0)
    expect(state.cells[1]).toBe(1)
  })

  test('right click marks and unmarks; marking paint clears it and relays exactly', async ({
    page,
  }) => {
    await openHarness(page)
    await page.evaluate(() => {
      window.harness.create(20)
      window.harness.createSecond(20)
    })
    const cell = await cellPoint(page, 2, 2)
    await page.mouse.click(cell.x, cell.y, { button: 'right' })
    let state = await page.evaluate(() => window.harness.getState())
    expect(state.marks[42]).toBe(true)
    expect(state.cells[42]).toBe(0)
    await page.mouse.click(cell.x, cell.y, { button: 'right' })
    state = await page.evaluate(() => window.harness.getState())
    expect(state.marks[42]).toBe(false)

    // Paint, then right-click the painted cell: paint clears, mark
    // lands, and relaying every emitted move reproduces the board.
    await page.mouse.click(cell.x, cell.y)
    await page.mouse.click(cell.x, cell.y, { button: 'right' })
    state = await page.evaluate(() => window.harness.getState())
    expect(state.cells[42]).toBe(0)
    expect(state.marks[42]).toBe(true)
    const moves = await page.evaluate(() => window.harness.receivedMoves())
    for (const move of moves) {
      await page.evaluate((m) => window.harness.relayToSecond(m), move)
    }
    const second = await page.evaluate(() => window.harness.secondState())
    expect(second.cells).toEqual(state.cells)
    expect(second.marks).toEqual(state.marks)
  })

  test('palette buttons and the C key switch colors on a multi-color puzzle', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.loadMario())
    const buttons = page.locator('#board [aria-label="Color palette"] button')
    await expect(buttons).toHaveCount(3)
    await expect(buttons.nth(0)).toHaveAttribute('aria-pressed', 'true')

    // Select blue (index 2) from the palette and paint with it.
    await buttons.nth(1).click()
    await expect(buttons.nth(1)).toHaveAttribute('aria-pressed', 'true')
    const first = await cellPoint(page, 0, 0)
    await page.mouse.click(first.x, first.y)
    let state = await page.evaluate(() => window.harness.getState())
    expect(state.cells[0]).toBe(2)

    // C cycles to yellow (index 3); Shift+C cycles back to blue.
    await page.locator('#board canvas').focus()
    await page.keyboard.press('c')
    await expect(buttons.nth(2)).toHaveAttribute('aria-pressed', 'true')
    const secondCell = await cellPoint(page, 1, 0)
    await page.mouse.click(secondCell.x, secondCell.y)
    state = await page.evaluate(() => window.harness.getState())
    expect(state.cells[1]).toBe(3)
    await page.keyboard.press('Shift+C')
    await expect(buttons.nth(1)).toHaveAttribute('aria-pressed', 'true')
  })

  test('drag preview paints transiently, backtracking shrinks it, release commits', async ({
    page,
  }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.create(20))
    const start = await cellPoint(page, 0, 0)
    const end = await cellPoint(page, 3, 0)
    const back = await cellPoint(page, 1, 0)
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(end.x, end.y, { steps: 3 })
    await page.waitForTimeout(50)
    // Preview is visible on the canvas...
    expect(await page.evaluate(() => window.harness.cellPixel(2, 0))).toEqual(BLACK)
    // ...but the model, history and move emission are untouched.
    let state = await page.evaluate(() => window.harness.getState())
    expect(state.cells.slice(0, 4)).toEqual([0, 0, 0, 0])
    expect(state.historyLength).toBe(1)
    expect(await page.evaluate(() => window.harness.receivedMoves())).toEqual([])

    // Backtracking erases the preview beyond the endpoint.
    await page.mouse.move(back.x, back.y, { steps: 2 })
    await page.waitForTimeout(50)
    expect(await page.evaluate(() => window.harness.cellPixel(1, 0))).toEqual(BLACK)
    expect(await page.evaluate(() => window.harness.cellPixel(2, 0))).toEqual(WHITE)
    expect(await page.evaluate(() => window.harness.cellPixel(3, 0))).toEqual(WHITE)

    // Release commits exactly the final preview, as one move.
    await page.mouse.up()
    state = await page.evaluate(() => window.harness.getState())
    expect(state.cells.slice(0, 4)).toEqual([1, 1, 0, 0])
    expect(state.historyLength).toBe(2)
    const moves = await page.evaluate(() => window.harness.receivedMoves())
    expect(moves).toHaveLength(1)
    expect(moves[0]?.squares.map((square) => square.i)).toEqual([0, 1])
  })

  test('middle button cycles the color and the pencil cursor follows it', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.loadMario())
    const buttons = page.locator('#board [aria-label="Color palette"] button')
    await expect(buttons.nth(0)).toHaveAttribute('aria-pressed', 'true')
    const cursorBefore = await page.evaluate(() => window.harness.cursorStyle())
    expect(cursorBefore).toContain('data:image/svg+xml')

    const cell = await cellPoint(page, 0, 0)
    await page.mouse.click(cell.x, cell.y, { button: 'middle' })
    await expect(buttons.nth(1)).toHaveAttribute('aria-pressed', 'true')
    // Middle click neither paints nor emits a move.
    const state = await page.evaluate(() => window.harness.getState())
    expect(state.cells[0]).toBe(0)
    expect(await page.evaluate(() => window.harness.receivedMoves())).toEqual([])
    const cursorAfter = await page.evaluate(() => window.harness.cursorStyle())
    expect(cursorAfter).toContain('data:image/svg+xml')
    expect(cursorAfter).not.toBe(cursorBefore)

    // Painting now uses the cycled color (blue, index 2).
    await page.mouse.click(cell.x, cell.y)
    expect((await page.evaluate(() => window.harness.getState())).cells[0]).toBe(2)
  })

  test('host can customize the board cursor', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.createWithCursor('crosshair'))
    expect(await page.evaluate(() => window.harness.cursorStyle())).toBe('crosshair')
  })

  test('freeze blocks painting, solving fires onFinish once and locks input', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.create(2))
    const first = await cellPoint(page, 0, 0)
    await page.evaluate(() => window.harness.freeze())
    await page.mouse.click(first.x, first.y)
    let state = await page.evaluate(() => window.harness.getState())
    expect(state.cells[0]).toBe(0)
    await page.evaluate(() => window.harness.unfreeze())

    // The generated 2x2 solution paints every cell.
    await page.mouse.click(first.x, first.y)
    const remaining: [number, number][] = [
      [1, 0],
      [0, 1],
      [1, 1],
    ]
    for (const [i, j] of remaining) {
      const point = await cellPoint(page, i, j)
      await page.mouse.click(point.x, point.y)
    }
    expect(await page.evaluate(() => window.harness.checkResult())).toBe('valid')
    expect(await page.evaluate(() => window.harness.finishCount())).toBe(1)

    // Solved boards ignore further painting input (v1 behavior).
    await page.mouse.click(first.x, first.y)
    state = await page.evaluate(() => window.harness.getState())
    expect(state.cells[0]).toBe(1)
    expect(await page.evaluate(() => window.harness.finishCount())).toBe(1)
  })

  test('destroy detaches input and removes canvas and palette', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.loadMario())
    const cell = await cellPoint(page, 0, 0)
    await page.mouse.click(cell.x, cell.y)
    expect(await page.evaluate(() => window.harness.receivedMoves())).toHaveLength(1)
    await page.evaluate(() => window.harness.destroy())
    await expect(page.locator('#board canvas')).toHaveCount(0)
    await expect(page.locator('#board button')).toHaveCount(0)
    await page.mouse.click(cell.x, cell.y)
    await page.waitForTimeout(50)
    expect(await page.evaluate(() => window.harness.receivedMoves())).toHaveLength(1)
  })
})

test.describe('pointer input (touch)', () => {
  test.use({ hasTouch: true, isMobile: true })

  test('tap paints and a touch drag paints the path', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.create(20))
    const tap = await cellPoint(page, 0, 0)
    await page.touchscreen.tap(tap.x, tap.y)
    await expect
      .poll(async () => (await page.evaluate(() => window.harness.getState())).cells[0])
      .toBe(1)

    const client = await page.context().newCDPSession(page)
    const start = await cellPoint(page, 0, 1)
    const end = await cellPoint(page, 2, 1)
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: start.x, y: start.y, id: 0 }],
    })
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: end.x, y: end.y, id: 0 }],
    })
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect
      .poll(async () => (await page.evaluate(() => window.harness.getState())).cells.slice(20, 23))
      .toEqual([1, 1, 1])
    const state = await page.evaluate(() => window.harness.getState())
    expect(state.marks.slice(20, 23)).toEqual([false, false, false])
  })

  test('long-press marks instead of painting, and drags the mark', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.create(20))
    const client = await page.context().newCDPSession(page)
    const start = await cellPoint(page, 1, 1)
    const end = await cellPoint(page, 2, 1)
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: start.x, y: start.y, id: 0 }],
    })
    // Hold past the 500ms long-press threshold without moving.
    await page.waitForTimeout(700)
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: end.x, y: end.y, id: 0 }],
    })
    await page.waitForTimeout(50)
    // Mark preview is drawn but not committed until release.
    const previewState = await page.evaluate(() => window.harness.getState())
    expect([previewState.marks[21], previewState.marks[22]]).toEqual([false, false])
    expect(await page.evaluate(() => window.harness.receivedMoves())).toEqual([])
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect
      .poll(async () => {
        const state = await page.evaluate(() => window.harness.getState())
        return [state.cells[21], state.marks[21], state.cells[22], state.marks[22]]
      })
      .toEqual([0, true, 0, true])
    const moves = await page.evaluate(() => window.harness.receivedMoves())
    expect(moves.map((move) => move.action)).toEqual(['MARK'])
    expect(moves[0]?.squares.map((square) => square.i)).toEqual([1, 2])
  })

  test('touch cancel discards the drag preview without committing', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.create(20))
    const client = await page.context().newCDPSession(page)
    const start = await cellPoint(page, 0, 0)
    const end = await cellPoint(page, 2, 0)
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: start.x, y: start.y, id: 0 }],
    })
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: end.x, y: end.y, id: 0 }],
    })
    await page.waitForTimeout(50)
    expect(await page.evaluate(() => window.harness.cellPixel(2, 0))).toEqual(BLACK)
    expect((await page.evaluate(() => window.harness.getState())).cells.slice(0, 3)).toEqual([
      0, 0, 0,
    ])
    await client.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
    await page.waitForTimeout(50)
    expect(await page.evaluate(() => window.harness.cellPixel(2, 0))).toEqual(WHITE)
    expect((await page.evaluate(() => window.harness.getState())).cells.slice(0, 3)).toEqual([
      0, 0, 0,
    ])
    expect(await page.evaluate(() => window.harness.receivedMoves())).toEqual([])
  })

  test('zoom buttons scale the canvas once, without per-cell DOM writes', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.create(20))
    const before = await page.evaluate(() => window.harness.canvasSize())
    expect(before.cssWidth).toBe(640)
    const nodesBefore = await page.evaluate(() => document.querySelectorAll('#board *').length)
    await page.getByRole('button', { name: 'Zoom in' }).click()
    await expect.poll(async () => page.evaluate(() => window.harness.getZoom())).toBe(1.25)
    const zoomed = await page.evaluate(() => window.harness.canvasSize())
    expect(zoomed.cssWidth).toBe(800)
    expect(Math.abs(zoomed.cssHeight - before.cssHeight * 1.25)).toBeLessThanOrEqual(1)
    await expect(page.getByRole('button', { name: 'Reset zoom' })).toHaveText('125%')
    // Zoom is one canvas resize: no node per cell is created or
    // rewritten (the v1 O(grid) attribute rewrite is gone).
    expect(await page.locator('#board canvas').count()).toBe(1)
    expect(await page.evaluate(() => document.querySelectorAll('#board *').length)).toBe(
      nodesBefore,
    )
    // Painting after zoom still hits the intended cell.
    const point = await cellPoint(page, 2, 2)
    await page.mouse.click(point.x, point.y)
    await expect
      .poll(async () => (await page.evaluate(() => window.harness.getState())).cells[42])
      .toBe(1)
    await page.getByRole('button', { name: 'Zoom out' }).click()
    await expect.poll(async () => page.evaluate(() => window.harness.getZoom())).toBe(1)
    expect((await page.evaluate(() => window.harness.canvasSize())).cssWidth).toBe(640)
    await page.getByRole('button', { name: 'Zoom in' }).click()
    await page.getByRole('button', { name: 'Reset zoom' }).click()
    await expect.poll(async () => page.evaluate(() => window.harness.getZoom())).toBe(1)
    expect((await page.evaluate(() => window.harness.canvasSize())).cssWidth).toBe(640)
  })

  test('setZoom scales and clamps; maximize/minimize keep v1 example steps', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.create(20))
    await page.evaluate(() => window.harness.setZoom(2))
    expect((await page.evaluate(() => window.harness.canvasSize())).cssWidth).toBe(1280)
    await page.evaluate(() => window.harness.maximize(5))
    expect(await page.evaluate(() => window.harness.getZoom())).toBeCloseTo(2.25)
    await page.evaluate(() => window.harness.minimize(5))
    expect(await page.evaluate(() => window.harness.getZoom())).toBeCloseTo(2)
    await page.evaluate(() => window.harness.setZoom(100))
    expect(await page.evaluate(() => window.harness.getZoom())).toBe(8)
    await expect(page.getByRole('button', { name: 'Zoom in' })).toBeDisabled()
    await page.evaluate(() => window.harness.setZoom(1))
    expect((await page.evaluate(() => window.harness.canvasSize())).cssWidth).toBe(640)
  })

  test('lockCorrectCells locks correctly painted cells against pointer and keyboard', async ({
    page,
  }) => {
    await openHarness(page)
    // Generated 5x5 solution row 0: [1, 1, 0, 0, 1].
    await page.evaluate(() => window.harness.create(5, false, true))
    const cells = async (): Promise<readonly number[]> =>
      (await page.evaluate(() => window.harness.getState())).cells
    // Paint (0,0) correctly, then try to erase and to mark it.
    const point = await cellPoint(page, 0, 0)
    await page.mouse.click(point.x, point.y)
    await expect.poll(cells).toEqual(expect.arrayContaining([1]))
    await page.mouse.click(point.x, point.y)
    await page.mouse.click(point.x, point.y, { button: 'right' })
    expect((await cells())[0]).toBe(1)
    const marks = (await page.evaluate(() => window.harness.getState())).marks
    expect(marks[0]).toBe(false)
    // Paint (2,0)..(4,0), then erase-drag across them: (4,0) is
    // correct and locked, the segment skips it and erases the rest.
    const from = await cellPoint(page, 2, 0)
    const to = await cellPoint(page, 4, 0)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 5 })
    await page.mouse.up()
    expect((await cells()).slice(0, 5)).toEqual([1, 0, 1, 1, 1])
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 5 })
    await page.mouse.up()
    expect((await cells()).slice(0, 5)).toEqual([1, 0, 0, 0, 1])
    // Keyboard: focus starts at (0,0); Space (erase toggle) and X
    // (mark) leave the locked cell untouched.
    await page.locator('#board canvas').focus()
    await page.keyboard.press(' ')
    await page.keyboard.press('x')
    expect((await cells())[0]).toBe(1)
    // Undo still crosses locked cells: it undoes the erase drag.
    await page.evaluate(() => window.harness.undo())
    expect((await cells()).slice(0, 5)).toEqual([1, 0, 1, 1, 1])
  })
})
