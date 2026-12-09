// E2E round-trip tests (Task 5.3, Checkpoint 3): the editor and
// the nonogram talk to each other through the puzzle JSON, in a
// real browser against tests/e2e/harness.html.
//
// Three cases prove the checkpoint: a puzzle drawn by hand in the
// editor (real pointer gestures, not API calls), and the Mario and
// Pikachu fixtures loaded into the editor. In each case the JSON
// from `generateJson()` is loaded into the nonogram and played to
// completion with real pointer drags, one horizontal run at a
// time, ending in a valid `check()` and exactly one `onFinish`.
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { PuzzleJson } from '../../src/core/types.js'

async function openHarness(page: Page): Promise<void> {
  await page.goto('/tests/e2e/harness.html')
  await page.waitForFunction(() => window.harness !== undefined)
}

function loadFixture(name: string): PuzzleJson {
  // This spec runs in Node under Playwright, so fixtures load from
  // disk; `readFileSync` is declared in bench/node-shims.d.ts
  // because the project has no `@types/node`.
  const text = readFileSync(new URL(`../fixtures/${name}.json`, import.meta.url), 'utf8')
  return JSON.parse(text) as PuzzleJson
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

/** Drags the mouse in a straight line between two page points. */
async function drag(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
): Promise<void> {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 5 })
  await page.mouse.up()
}

interface Run {
  color: number
  j: number
  from: number
  to: number
}

/** Horizontal runs of painted cells, grouped by color for palette use. */
function solutionRuns(puzzle: PuzzleJson): Run[] {
  const runs: Run[] = []
  puzzle.points.forEach((row, j) => {
    let start = -1
    let color = 0
    row.forEach((value, i) => {
      if (value !== color) {
        if (color !== 0) {
          runs.push({ color, j, from: start, to: i - 1 })
        }
        start = i
        color = value
      }
    })
    if (color !== 0) {
      runs.push({ color, j, from: start, to: row.length - 1 })
    }
  })
  return runs.sort((a, b) => a.color - b.color || a.j - b.j || a.from - b.from)
}

/**
 * Plays the full solution with real pointer drags: selects each
 * color on the palette, then drags every horizontal run of that
 * color, exactly as a player painting the picture would.
 */
async function playSolution(page: Page, puzzle: PuzzleJson): Promise<void> {
  await page.locator('#board canvas').scrollIntoViewIfNeeded()
  const palette = page.locator('#board [aria-label="Color palette"] button')
  const paletteCount = await palette.count()
  // Board geometry measured once per scroll position: cell centers
  // derive from the canvas box plus the clue-area offsets, the same
  // math the harness uses, without a round-trip per run.
  const measure = async (): Promise<{ x: number; y: number; cell: number }> => {
    const box = await page.locator('#board canvas').boundingBox()
    if (box === null) {
      throw new Error('board canvas bounding box missing')
    }
    const cell = box.width / (puzzle.settings.horizontalNumbersLength + puzzle.settings.width + 1)
    return {
      x: box.x + puzzle.settings.horizontalNumbersLength * cell,
      y: box.y + puzzle.settings.verticalNumbersLength * cell,
      cell,
    }
  }
  let geometry = await measure()
  let selected = 1
  for (const run of solutionRuns(puzzle)) {
    if (run.color !== selected) {
      if (paletteCount === 0) {
        throw new Error('multi-color solution but no palette rendered')
      }
      await palette.nth(run.color - 1).click()
      selected = run.color
      await page.locator('#board canvas').scrollIntoViewIfNeeded()
      geometry = await measure()
    }
    const { x, y, cell } = geometry
    await drag(
      page,
      { x: x + (run.from + 0.5) * cell, y: y + (run.j + 0.5) * cell },
      { x: x + (run.to + 0.5) * cell, y: y + (run.j + 0.5) * cell },
    )
  }
}

/** Loads generated JSON into the nonogram and plays it to the end. */
async function playGeneratedJson(page: Page, json: PuzzleJson): Promise<void> {
  await page.evaluate((puzzle) => window.harness.loadPuzzleJson(puzzle), json)
  expect(await page.evaluate(() => window.harness.checkResult())).not.toBe('valid')
  await playSolution(page, json)
  expect(await page.evaluate(() => window.harness.checkResult())).toBe('valid')
  expect(await page.evaluate(() => window.harness.finishCount())).toBe(1)
  const state = await page.evaluate(() => window.harness.getState())
  expect(state.cells).toEqual(json.points.flat())
}

test.describe('editor to nonogram round-trip (Checkpoint 3)', () => {
  test('a puzzle drawn by hand in the editor plays to completion', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.harness.createEditor(5))
    await page.locator('#editor canvas').scrollIntoViewIfNeeded()

    // Draw with real pointer gestures: a black bar across the top
    // row, a black stem below its center and a red cell at the
    // bottom of the stem.
    await drag(page, await editorCellPoint(page, 1, 0), await editorCellPoint(page, 3, 0))
    await drag(page, await editorCellPoint(page, 2, 1), await editorCellPoint(page, 2, 2))
    const palette = page.locator('#editor [aria-label="Color palette"] button')
    await palette.nth(1).click()
    await page.locator('#editor canvas').scrollIntoViewIfNeeded()
    const redCell = await editorCellPoint(page, 2, 3)
    await page.mouse.click(redCell.x, redCell.y)

    const json = await page.evaluate(() => window.harness.editorJson())
    expect(json.points).toEqual([
      [0, 1, 1, 1, 0],
      [0, 0, 1, 0, 0],
      [0, 0, 1, 0, 0],
      [0, 0, 2, 0, 0],
      [0, 0, 0, 0, 0],
    ])

    await playGeneratedJson(page, json)
  })

  for (const name of ['mario', 'pikachu']) {
    test(`the ${name} fixture round-trips through the editor and plays`, async ({ page }) => {
      await openHarness(page)
      const fixture = loadFixture(name)
      await page.evaluate((puzzle) => window.harness.loadEditorJson(puzzle), fixture)
      await expect(page.locator('#editor canvas')).toHaveCount(1)

      // Regenerating the JSON from the loaded drawing reproduces
      // the fixture exactly: same colors, settings, points and
      // clue lists.
      const json = await page.evaluate(() => window.harness.editorJson())
      expect(json).toEqual(fixture)

      await playGeneratedJson(page, json)
    })
  }
})
