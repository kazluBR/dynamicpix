// E2E gate for embeddability and multi-instance isolation
// (Task 6.5, closing Phase 6): two boards on one page must not
// interfere — model, rendering, history, `receiveMove` events,
// keyboard focus and container resize stay inside their own
// instance, and destroying one leaves the other fully playable.
// The source half of the gate (no global ids, no
// `document.body.on*`, no `getElementsByTagName` in `src/`) is
// asserted in tests/isolation.test.ts.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const WHITE = [255, 255, 255, 255]
const BLACK = [0, 0, 0, 255]

async function openHarness(page: Page): Promise<void> {
  await page.goto('/tests/e2e/harness.html')
  await page.waitForFunction(() => window.harness !== undefined)
}

/** Page coordinates of a cell center on the given board. */
async function cellPoint(
  page: Page,
  board: 'first' | 'second' | 'editor',
  i: number,
  j: number,
): Promise<{ x: number; y: number }> {
  const selector =
    board === 'first' ? '#board canvas' : board === 'second' ? '#board2 canvas' : '#editor canvas'
  // Boards stack vertically and can sit below the viewport;
  // mouse coordinates are viewport-relative.
  await page.locator(selector).scrollIntoViewIfNeeded()
  const box = await page.locator(selector).boundingBox()
  if (box === null) {
    throw new Error(`${selector} bounding box missing`)
  }
  const center = await page.evaluate(
    (cell: { board: string; i: number; j: number }) =>
      cell.board === 'first'
        ? window.harness.cellCenter(cell.i, cell.j)
        : cell.board === 'second'
          ? window.harness.secondCellCenter(cell.i, cell.j)
          : window.harness.editorCellCenter(cell.i, cell.j),
    { board, i, j },
  )
  return { x: box.x + center.x, y: box.y + center.y }
}

async function clickCell(
  page: Page,
  board: 'first' | 'second' | 'editor',
  i: number,
  j: number,
): Promise<void> {
  const point = await cellPoint(page, board, i, j)
  await page.mouse.click(point.x, point.y)
}

test.describe('multi-instance isolation (Phase 6 gate)', () => {
  test('playing on instance A does not affect instance B', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => {
      window.harness.create(5)
      window.harness.createSecond(5)
    })
    await expect(page.locator('#board canvas')).toHaveCount(1)
    await expect(page.locator('#board2 canvas')).toHaveCount(1)

    // Paint on A with a real pointer click.
    await clickCell(page, 'first', 0, 0)
    const stateA = await page.evaluate(() => window.harness.getState())
    expect(stateA.cells[0]).toBe(1)
    expect(await page.evaluate(() => window.harness.cellPixel(0, 0))).toEqual(BLACK)

    // B: model, rendering and events untouched.
    const stateB = await page.evaluate(() => window.harness.secondState())
    expect([...stateB.cells].every((cell) => cell === 0)).toBe(true)
    expect(await page.evaluate(() => window.harness.secondCellPixel(0, 0))).toEqual(WHITE)
    expect(await page.evaluate(() => window.harness.receivedMoves())).toHaveLength(1)
    expect(await page.evaluate(() => window.harness.secondReceivedMoves())).toEqual([])
    expect(await page.evaluate(() => window.harness.secondFinishCount())).toBe(0)

    // Paint a different cell on B; A keeps exactly its own move.
    await clickCell(page, 'second', 2, 1)
    const stateBAfter = await page.evaluate(() => window.harness.secondState())
    expect(stateBAfter.cells[1 * 5 + 2]).toBe(1)
    expect(await page.evaluate(() => window.harness.secondCellPixel(2, 1))).toEqual(BLACK)
    expect(await page.evaluate(() => window.harness.secondReceivedMoves())).toHaveLength(1)
    expect(await page.evaluate(() => window.harness.receivedMoves())).toHaveLength(1)
    const stateAAfter = await page.evaluate(() => window.harness.getState())
    expect(stateAAfter.cells[0]).toBe(1)
    expect(stateAAfter.cells[1 * 5 + 2]).toBe(0)

    // History is per instance: undoing A leaves B painted, and
    // undoing B afterwards leaves A in its undone state.
    await page.evaluate(() => window.harness.undo())
    expect((await page.evaluate(() => window.harness.getState())).cells[0]).toBe(0)
    expect((await page.evaluate(() => window.harness.secondState())).cells[1 * 5 + 2]).toBe(1)
    await page.evaluate(() => window.harness.secondUndo())
    expect((await page.evaluate(() => window.harness.secondState())).cells[1 * 5 + 2]).toBe(0)
    expect((await page.evaluate(() => window.harness.getState())).cells[0]).toBe(0)
  })

  test('keyboard focus and shortcuts stay inside the focused instance', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => {
      window.harness.create(5)
      window.harness.createSecond(5)
    })

    // Focus A, navigate and paint with the keyboard alone.
    await page.locator('#board canvas').focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press(' ')
    expect((await page.evaluate(() => window.harness.getState())).cells[1 * 5 + 1]).toBe(1)
    const stateB = await page.evaluate(() => window.harness.secondState())
    expect([...stateB.cells].every((cell) => cell === 0)).toBe(true)
    expect(await page.evaluate(() => window.harness.secondReceivedMoves())).toEqual([])

    // Ctrl+Z while A is focused undoes A only; B has no history
    // to lose and stays empty either way.
    await page.keyboard.press('Control+z')
    expect((await page.evaluate(() => window.harness.getState())).cells[1 * 5 + 1]).toBe(0)

    // Focus B: its cell focus starts at its own origin, painting
    // lands on B, and A does not move.
    await page.locator('#board2 canvas').focus()
    await page.keyboard.press(' ')
    expect((await page.evaluate(() => window.harness.secondState())).cells[0]).toBe(1)
    const stateA = await page.evaluate(() => window.harness.getState())
    expect([...stateA.cells].every((cell) => cell === 0)).toBe(true)
    expect(await page.evaluate(() => window.harness.receivedMoves())).toHaveLength(1)
  })

  test('resizing A does not resize B, and destroying A leaves B playable', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => {
      window.harness.create(10)
      window.harness.createSecond(10)
    })
    const sizeB = await page.evaluate(() => window.harness.secondCanvasSize())
    expect(sizeB.cssWidth).toBe(640)

    // Shrink A's container; A follows, B keeps its size.
    await page.evaluate(() => {
      const board = document.getElementById('board')
      if (board !== null) {
        board.style.width = '360px'
      }
    })
    await expect
      .poll(async () => (await page.evaluate(() => window.harness.canvasSize())).cssWidth)
      .toBe(360)
    expect((await page.evaluate(() => window.harness.secondCanvasSize())).cssWidth).toBe(640)

    // Destroy A: its container empties, B keeps playing by
    // pointer and keyboard.
    await page.evaluate(() => window.harness.destroy())
    await expect(page.locator('#board canvas')).toHaveCount(0)
    await expect(page.locator('#board2 canvas')).toHaveCount(1)
    await clickCell(page, 'second', 3, 3)
    expect((await page.evaluate(() => window.harness.secondState())).cells[3 * 10 + 3]).toBe(1)
    await page.locator('#board2 canvas').focus()
    // Hover synced B's cell focus to the clicked (3, 3), so the
    // arrow lands on (4, 3).
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press(' ')
    expect((await page.evaluate(() => window.harness.secondState())).cells[3 * 10 + 4]).toBe(1)
    expect(await page.evaluate(() => window.harness.secondReceivedMoves())).toHaveLength(2)
  })

  test('nonogram and editor coexist on one page without interfering', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => {
      window.harness.create(5)
      window.harness.createEditor(5)
    })

    // Draw in the editor; the game stays empty and silent.
    const changesBefore = await page.evaluate(() => window.harness.editorChanges())
    await clickCell(page, 'editor', 1, 1)
    expect((await page.evaluate(() => window.harness.editorState())).cells[1 * 5 + 1]).toBe(1)
    expect(await page.evaluate(() => window.harness.editorChanges())).toBe(changesBefore + 1)
    const gameState = await page.evaluate(() => window.harness.getState())
    expect([...gameState.cells].every((cell) => cell === 0)).toBe(true)
    expect(await page.evaluate(() => window.harness.receivedMoves())).toEqual([])

    // Play in the game; the drawing is untouched.
    await clickCell(page, 'first', 4, 4)
    expect((await page.evaluate(() => window.harness.getState())).cells[4 * 5 + 4]).toBe(1)
    expect((await page.evaluate(() => window.harness.editorState())).cells[4 * 5 + 4]).toBe(0)
    expect(await page.evaluate(() => window.harness.editorChanges())).toBe(changesBefore + 1)

    // Destroy the editor; the game keeps playing.
    await page.evaluate(() => window.harness.editorDestroy())
    await expect(page.locator('#editor canvas')).toHaveCount(0)
    await clickCell(page, 'first', 0, 4)
    expect((await page.evaluate(() => window.harness.getState())).cells[4 * 5]).toBe(1)
  })
})
