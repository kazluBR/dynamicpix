// E2E tests for keyboard input (Task 6.2) in a real browser
// against tests/e2e/harness.html: navigating, painting, marking,
// undo/redo and color cycling from the keyboard alone, in both
// the nonogram and the editor — including holding Space/Enter/X
// like the mouse button (preview while held, commit on release).
// Task 6.3 adds the ARIA layer: canvas role/label, live-region
// announcements for cell focus, progress and completion, and the
// textual clue fallback, in both boards.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const WHITE = [255, 255, 255, 255]
const BLACK = [0, 0, 0, 255]
const RED = [255, 0, 0, 255]

async function openHarness(page: Page): Promise<void> {
  await page.goto('/tests/e2e/harness.html')
  await page.waitForFunction(() => window.harness !== undefined)
}

/** Arrow-key navigation tracker: moves the cell focus to (i, j). */
function navigator(page: Page): { moveTo: (i: number, j: number) => Promise<void> } {
  let current = { i: 0, j: 0 }
  return {
    moveTo: async (i: number, j: number): Promise<void> => {
      while (current.i < i) {
        await page.keyboard.press('ArrowRight')
        current = { ...current, i: current.i + 1 }
      }
      while (current.i > i) {
        await page.keyboard.press('ArrowLeft')
        current = { ...current, i: current.i - 1 }
      }
      while (current.j < j) {
        await page.keyboard.press('ArrowDown')
        current = { ...current, j: current.j + 1 }
      }
      while (current.j > j) {
        await page.keyboard.press('ArrowUp')
        current = { ...current, j: current.j - 1 }
      }
    },
  }
}

test.describe('keyboard input', () => {
  test('completes a 5x5 puzzle with the keyboard alone', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.create(5))
    await page.locator('#board canvas').focus()
    // Solution of the generated 5x5 (see harness generatedPuzzle):
    // rows 0-2 paint columns 0, 1 and 4; rows 3-4 paint 2 and 3.
    const solution: readonly (readonly number[])[] = [
      [1, 1, 0, 0, 1],
      [1, 1, 0, 0, 1],
      [1, 1, 0, 0, 1],
      [0, 0, 1, 1, 0],
      [0, 0, 1, 1, 0],
    ]
    const nav = navigator(page)
    for (let j = 0; j < 5; j++) {
      for (let i = 0; i < 5; i++) {
        if (solution[j]?.[i] === 1) {
          await nav.moveTo(i, j)
          await page.keyboard.press(' ')
        }
      }
    }
    expect(await page.evaluate(() => window.harness.checkResult())).toBe('valid')
    expect(await page.evaluate(() => window.harness.finishCount())).toBe(1)
    const state = await page.evaluate(() => window.harness.getState())
    expect([...state.cells]).toEqual(solution.flat())
  })

  test('navigates, paints, marks, undoes and redoes; focus ring and calculated values follow', async ({
    page,
  }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.create(5))
    // Tab reaches the canvas (past the zoom buttons, which sit
    // above it) and keyboard focus is indicated on the container.
    for (let n = 0; n < 6; n++) {
      await page.keyboard.press('Tab')
      const focused = await page.evaluate(
        () => document.activeElement === document.querySelector('#board canvas'),
      )
      if (focused) {
        break
      }
    }
    await expect(page.locator('#board canvas')).toBeFocused()
    const outline = await page.evaluate(() => document.getElementById('board')?.style.outline ?? '')
    expect(outline).toContain('solid')

    const nav = navigator(page)
    await nav.moveTo(1, 1)
    // Calculated values follow the keyboard focus like the mouse.
    const margin = await page.evaluate(() => window.harness.marginPixels())
    expect(margin.right).toBeGreaterThan(0)
    expect(margin.bottom).toBeGreaterThan(0)
    // Focus ring: dark outline just inside the focused cell.
    const ringPixel = await page.evaluate(() => {
      const border = window.harness.cellBorder(1, 1)
      const center = window.harness.cellCenter(1, 1)
      return window.harness.pixelAt(border.x + 1, center.y)
    })
    expect(ringPixel).toEqual(BLACK)

    await page.keyboard.press('Enter')
    expect(await page.evaluate(() => window.harness.cellPixel(1, 1))).toEqual(BLACK)
    await nav.moveTo(2, 1)
    await page.keyboard.press('x')
    let state = await page.evaluate(() => window.harness.getState())
    expect(state.marks[1 * 5 + 2]).toBe(true)
    expect(state.cells[1 * 5 + 1]).toBe(1)

    await page.keyboard.press('Control+z')
    state = await page.evaluate(() => window.harness.getState())
    expect(state.marks[1 * 5 + 2]).toBe(false)
    expect(state.cells[1 * 5 + 1]).toBe(1)
    await page.keyboard.press('Control+Shift+z')
    state = await page.evaluate(() => window.harness.getState())
    expect(state.marks[1 * 5 + 2]).toBe(true)
    await page.keyboard.press('Control+z')
    await page.keyboard.press('Control+z')
    state = await page.evaluate(() => window.harness.getState())
    expect(state.cells[1 * 5 + 1]).toBe(0)
    expect(await page.evaluate(() => window.harness.cellPixel(1, 1))).toEqual(WHITE)
  })

  test('keys do nothing while focus is outside the instance', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.create(5))
    await page.locator('#board canvas').focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press(' ')
    let state = await page.evaluate(() => window.harness.getState())
    expect(state.cells[1]).toBe(1)
    // Move focus out of the instance entirely.
    await page.evaluate(() => {
      const active = document.activeElement as HTMLElement | null
      active?.blur()
    })
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press(' ')
    await page.keyboard.press('x')
    await page.keyboard.press('Control+z')
    state = await page.evaluate(() => window.harness.getState())
    expect(state.cells[1]).toBe(1)
    expect(state.cells[2]).toBe(0)
    expect(state.marks[2]).toBe(false)
  })

  test('editor paints, cycles color and undoes by keyboard; X is ignored', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.createEditor(5))
    await page.locator('#editor canvas').focus()
    const nav = navigator(page)
    await nav.moveTo(1, 0)
    await page.keyboard.press(' ')
    expect(await page.evaluate(() => window.harness.editorCellPixel(1, 0))).toEqual(BLACK)
    // No mark layer in the editor: X changes nothing.
    await page.keyboard.press('x')
    let state = await page.evaluate(() => window.harness.editorState())
    expect(state.cells[1]).toBe(1)
    expect(state.marks[1]).toBe(false)
    // C cycles to red, Shift+C back to black.
    await page.keyboard.press('c')
    await nav.moveTo(2, 0)
    await page.keyboard.press('Enter')
    expect(await page.evaluate(() => window.harness.editorCellPixel(2, 0))).toEqual(RED)
    await page.keyboard.press('Shift+C')
    await nav.moveTo(3, 0)
    await page.keyboard.press(' ')
    expect(await page.evaluate(() => window.harness.editorCellPixel(3, 0))).toEqual(BLACK)
    // Calculated values follow the editor keyboard focus too.
    const margin = await page.evaluate(() => window.harness.editorMarginPixels())
    expect(margin.right).toBeGreaterThan(0)
    expect(margin.bottom).toBeGreaterThan(0)
    // Undo/redo through the same history as pointer gestures.
    await page.keyboard.press('Control+z')
    state = await page.evaluate(() => window.harness.editorState())
    expect(state.cells[3]).toBe(0)
    await page.keyboard.press('Control+y')
    state = await page.evaluate(() => window.harness.editorState())
    expect(state.cells[3]).toBe(1)
    const json = await page.evaluate(() => window.harness.editorJson())
    expect(json.points[0]).toEqual([0, 1, 2, 1, 0])
  })

  test('holding Space previews like the mouse button and commits on release', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.create(5))
    await page.locator('#board canvas').focus()
    const nav = navigator(page)
    await nav.moveTo(0, 1)
    await page.keyboard.down(' ')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    // Preview is visible on the canvas but the model is untouched.
    expect(await page.evaluate(() => window.harness.cellPixel(2, 1))).toEqual(BLACK)
    let state = await page.evaluate(() => window.harness.getState())
    expect([...state.cells].every((cell) => cell === 0)).toBe(true)
    expect(await page.evaluate(() => window.harness.receivedMoves())).toEqual([])
    // Backtracking shrinks the preview, like dragging back.
    await page.keyboard.press('ArrowLeft')
    expect(await page.evaluate(() => window.harness.cellPixel(2, 1))).toEqual(WHITE)
    await page.keyboard.press('ArrowRight')
    await page.keyboard.up(' ')
    // One commit: the whole segment, one move, one history entry.
    state = await page.evaluate(() => window.harness.getState())
    expect(state.cells.slice(5, 10)).toEqual([1, 1, 1, 0, 0])
    const moves = await page.evaluate(() => window.harness.receivedMoves())
    expect(moves).toHaveLength(1)
    expect(moves[0]?.squares).toHaveLength(3)
    await page.keyboard.press('Control+z')
    state = await page.evaluate(() => window.harness.getState())
    expect([...state.cells].every((cell) => cell === 0)).toBe(true)
  })

  test('holding X marks a segment on release; losing focus cancels the preview', async ({
    page,
  }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.create(5))
    await page.locator('#board canvas').focus()
    await page.keyboard.down('x')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    let state = await page.evaluate(() => window.harness.getState())
    expect([...state.marks].every((mark) => !mark)).toBe(true)
    await page.keyboard.up('x')
    state = await page.evaluate(() => window.harness.getState())
    expect([state.marks[0], state.marks[5], state.marks[10]]).toEqual([true, true, true])
    expect(await page.evaluate(() => window.harness.receivedMoves())).toHaveLength(1)
    // Hold Space, then focus leaves mid-gesture: preview discarded.
    await page.keyboard.down(' ')
    await page.keyboard.press('ArrowRight')
    expect(await page.evaluate(() => window.harness.cellPixel(1, 2))).toEqual(BLACK)
    await page.evaluate(() => {
      const active = document.activeElement as HTMLElement | null
      active?.blur()
    })
    expect(await page.evaluate(() => window.harness.cellPixel(1, 2))).toEqual(WHITE)
    await page.keyboard.up(' ')
    state = await page.evaluate(() => window.harness.getState())
    expect([...state.cells].every((cell) => cell === 0)).toBe(true)
    expect(await page.evaluate(() => window.harness.receivedMoves())).toHaveLength(1)
  })
})

test.describe('ARIA layer', () => {
  test('nonogram canvas is labeled, clues are text, focus and progress announce', async ({
    page,
  }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.create(5))
    const canvas = page.locator('#board canvas')
    await expect(canvas).toHaveAttribute('role', 'application')
    await expect(canvas).toHaveAttribute('aria-label', /Nonogram puzzle, 5 columns by 5 rows/)
    const describedBy = await canvas.getAttribute('aria-describedby')
    expect(describedBy).toBeTruthy()
    // Textual clue fallback, in solving order (stored clues are
    // reverse order): generated 5x5 rows solve as 2 + 1, 2 + 1,
    // 2 + 1, 2, 2.
    const clues = page.locator(`#${describedBy ?? ''}`)
    await expect(clues).toHaveAttribute('aria-label', 'Puzzle clues')
    await expect(clues.locator('ul[aria-label="Row clues"] li')).toHaveText([
      'Row 1: 2 black, 1 black',
      'Row 2: 2 black, 1 black',
      'Row 3: 2 black, 1 black',
      'Row 4: 2 black',
      'Row 5: 2 black',
    ])
    await expect(clues.locator('ul[aria-label="Column clues"] li').first()).toHaveText(
      'Column 1: 3 black',
    )
    // No node per cell: live regions + clue lists only.
    const nodes = await page.evaluate(() => document.querySelectorAll('#board *').length)
    expect(nodes).toBeLessThan(40)

    const polite = page.locator('#board [data-dynamicpix-live="polite"]')
    await expect(polite).toHaveAttribute('aria-live', 'polite')
    await canvas.focus()
    await page.keyboard.press('ArrowRight')
    await expect(polite).toHaveText('row 1, column 2, empty')
    await page.keyboard.press('ArrowLeft')
    await expect(polite).toHaveText('row 1, column 1, empty')
    // Painting announces progress (13 solution cells in the 5x5).
    await page.keyboard.press(' ')
    await expect(polite).toHaveText(
      '1 of 13 solution cells painted (8%). 0 of 5 rows and 0 of 5 columns complete.',
    )
    // Navigating back over the painted cell announces its color.
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowLeft')
    await expect(polite).toHaveText('row 1, column 1, painted, black')
    // Completion is assertive.
    await page.evaluate(() => window.harness.solve())
    await expect(page.locator('#board [data-dynamicpix-live="assertive"]')).toHaveText(
      'Puzzle complete. Well done!',
    )
  })

  test('editor announces cells, color and drawing; clue fallback follows the drawing', async ({
    page,
  }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.createEditor(5))
    const canvas = page.locator('#editor canvas')
    await expect(canvas).toHaveAttribute('role', 'application')
    await expect(canvas).toHaveAttribute('aria-label', /Nonogram editor, 5 columns by 5 rows/)
    const describedBy = await canvas.getAttribute('aria-describedby')
    const clues = page.locator(`#${describedBy ?? ''}`)
    await expect(clues.locator('ul[aria-label="Row clues"] li').first()).toHaveText('Row 1: empty')

    const polite = page.locator('#editor [data-dynamicpix-live="polite"]')
    await canvas.focus()
    await page.keyboard.press('ArrowDown')
    await expect(polite).toHaveText('row 2, column 1, empty')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press(' ')
    await expect(polite).toHaveText('Drawing updated: 1 painted cells.')
    await expect(clues.locator('ul[aria-label="Row clues"] li').first()).toHaveText(
      'Row 1: 1 black',
    )
    await expect(clues.locator('ul[aria-label="Column clues"] li').first()).toHaveText(
      'Column 1: 1 black',
    )
    await page.keyboard.press('c')
    await expect(polite).toHaveText('Color red selected.')
  })
})
