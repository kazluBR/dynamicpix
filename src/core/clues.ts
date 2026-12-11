// src/core/clues.ts — clue computation (Task 1.3).
//
// Pure functions: no state, no DOM, no model dependency. `computeClues`
// turns a points grid (color index per cell, 0 = empty) into the
// horizontal and vertical clue lists of a `ClueSet`.
//
// The computation reproduces the v1 semantics exactly (verified against
// `generated jsons/mario.json` and `pikachu.json`): the editor
// (`src/legacy/editor.js`, `#getHorizontalNumbers` /
// `#getVerticalNumbers`) scans each line from the far edge —
// right-to-left for rows, bottom-to-top for columns — and appends each
// run as it completes, so the clue list of a line is in reverse run
// order: the run nearest the grid first. The v1 renderer
// (`src/legacy/nonogram.js`, `#createNumber` / `#createSquareNumber`)
// draws clue `j` at `pos - j * size`, i.e. index 0 closest to the grid,
// so this order is load-bearing for the displayed puzzle — a plain
// left-to-right list would render the clues mirrored. The implementation
// below collects runs in reading order and reverses each list, which
// yields exactly the legacy output (checked against both fixtures).

import { assertDefined } from './assert.js'
import type { CellIndex, Clue, ClueSet } from './types.js'

/**
 * Collects the runs of consecutive non-empty cells of one line, in
 * reading order (left-to-right for a row, top-to-bottom for a column).
 * A run ends when the color changes or an empty cell (0) is found;
 * two runs of the same color separated by another color or by empty
 * cells stay separate clues.
 */
function collectRuns(line: readonly CellIndex[]): Clue[] {
  const runs: Clue[] = []
  let runLength = 0
  let runColor: CellIndex | null = null
  for (const cell of line) {
    if (cell === 0) {
      if (runColor !== null) {
        runs.push({ number: runLength, color: runColor })
      }
      runLength = 0
      runColor = null
    } else if (cell === runColor) {
      runLength += 1
    } else {
      if (runColor !== null) {
        runs.push({ number: runLength, color: runColor })
      }
      runLength = 1
      runColor = cell
    }
  }
  if (runColor !== null) {
    runs.push({ number: runLength, color: runColor })
  }
  return runs
}

/**
 * Computes the horizontal and vertical clues of a puzzle from its
 * points grid. Each row of `points` is one grid row and each value the
 * color index of the cell (0 = empty). The input is not mutated and is
 * assumed rectangular (guaranteed by `parsePuzzle`, Task 1.2); an empty
 * grid yields empty clue lists.
 *
 * Extracted from src/legacy/editor.js #getHorizontalNumbers and
 * #getVerticalNumbers — the single implementation now; v1 nonogram
 * only consumed the clues stored in the JSON.
 */
export function computeClues(points: readonly (readonly CellIndex[])[]): ClueSet {
  const horizontal: Clue[][] = points.map((row) => collectRuns(row).reverse())
  const firstRow = points[0]
  const width = firstRow === undefined ? 0 : firstRow.length
  const vertical: Clue[][] = []
  for (let i = 0; i < width; i++) {
    const column: CellIndex[] = []
    for (const row of points) {
      const cell = row[i]
      assertDefined(cell, `points[][${i}]`)
      column.push(cell)
    }
    vertical.push(collectRuns(column).reverse())
  }
  return { horizontal, vertical }
}
