// tests/core/clues.test.ts — Task 1.3 tests.
//
// The fixtures are the real v1 JSONs (`generated jsons/mario.json` and
// `pikachu.json`), read from disk without modification and validated
// with `parsePuzzle` (Task 1.2). The computed clues must reproduce
// exactly the `horizontalNumbers` / `verticalNumbers` stored in them —
// including the v1 clue order (rightmost / bottommost run first).
//
// The fixtures are imported with Vite's `?raw` suffix (the file as a
// string) instead of `node:fs`: the project has no `@types/node`, so
// `node:fs` has no type declarations under `tsc`. The suffix is typed
// by `src/vite-env.d.ts` (`vite/client`).
import { describe, expect, it } from 'vitest'
import marioText from '../../generated jsons/mario.json?raw'
import pikachuText from '../../generated jsons/pikachu.json?raw'
import { computeClues } from '../../src/core/clues.js'
import { parsePuzzle, toCellIndex } from '../../src/core/parse.js'
import type { CellIndex, Clue } from '../../src/core/types.js'

const COLOR_COUNT = 4

/** Builds a `CellIndex` grid from plain color-index literals. */
function grid(rows: readonly (readonly number[])[]): CellIndex[][] {
  return rows.map((row) => row.map((cell) => toCellIndex(cell, COLOR_COUNT)))
}

/** Converts parsed `points` (plain numbers) into `CellIndex` values. */
function toCellGrid(points: readonly (readonly number[])[], colorCount: number): CellIndex[][] {
  return points.map((row) => row.map((cell) => toCellIndex(cell, colorCount)))
}

/** Builds a `Clue` from plain literals. */
function clue(number: number, color: number): Clue {
  return { number, color: toCellIndex(color, COLOR_COUNT) }
}

describe('computeClues — example fixtures', () => {
  it('reproduces the clues of mario.json exactly', () => {
    const marioRaw: unknown = JSON.parse(marioText)
    const mario = parsePuzzle(marioRaw)
    const clues = computeClues(toCellGrid(mario.points, mario.colors.length))
    expect(clues.horizontal).toEqual(mario.horizontalNumbers)
    expect(clues.vertical).toEqual(mario.verticalNumbers)
  })

  it('reproduces the clues of pikachu.json exactly', () => {
    const pikachuRaw: unknown = JSON.parse(pikachuText)
    const pikachu = parsePuzzle(pikachuRaw)
    const clues = computeClues(toCellGrid(pikachu.points, pikachu.colors.length))
    expect(clues.horizontal).toEqual(pikachu.horizontalNumbers)
    expect(clues.vertical).toEqual(pikachu.verticalNumbers)
  })
})

describe('computeClues — edge cases', () => {
  it('returns empty clue lists for an empty grid', () => {
    const clues = computeClues(
      grid([
        [0, 0, 0],
        [0, 0, 0],
      ]),
    )
    expect(clues.horizontal).toEqual([[], []])
    expect(clues.vertical).toEqual([[], [], []])
  })

  it('returns a single clue per line for a full grid', () => {
    const clues = computeClues(
      grid([
        [2, 2, 2],
        [2, 2, 2],
      ]),
    )
    expect(clues.horizontal).toEqual([[clue(3, 2)], [clue(3, 2)]])
    expect(clues.vertical).toEqual([[clue(2, 2)], [clue(2, 2)], [clue(2, 2)]])
  })

  it('handles a 1x1 empty grid', () => {
    const clues = computeClues(grid([[0]]))
    expect(clues.horizontal).toEqual([[]])
    expect(clues.vertical).toEqual([[]])
  })

  it('handles a 1x1 painted grid', () => {
    const clues = computeClues(grid([[1]]))
    expect(clues.horizontal).toEqual([[clue(1, 1)]])
    expect(clues.vertical).toEqual([[clue(1, 1)]])
  })

  it('returns an empty clue set for an empty grid', () => {
    const clues = computeClues([])
    expect(clues.horizontal).toEqual([])
    expect(clues.vertical).toEqual([])
  })

  it('lists runs in reverse order — rightmost run first (v1 order)', () => {
    const clues = computeClues(grid([[1, 1, 2, 2]]))
    expect(clues.horizontal).toEqual([[clue(2, 2), clue(2, 1)]])
  })

  it('lists column runs in reverse order — bottommost run first (v1 order)', () => {
    const clues = computeClues(grid([[1], [1], [2], [2]]))
    expect(clues.vertical).toEqual([[clue(2, 2), clue(2, 1)]])
    expect(clues.horizontal).toEqual([[clue(1, 1)], [clue(1, 1)], [clue(1, 2)], [clue(1, 2)]])
  })

  it('keeps runs of the same color separated by empty cells as separate clues', () => {
    const clues = computeClues(grid([[1, 1, 0, 1]]))
    expect(clues.horizontal).toEqual([[clue(1, 1), clue(2, 1)]])
  })

  it('keeps runs of the same color separated by another color as separate clues', () => {
    const clues = computeClues(grid([[1, 1, 2, 1]]))
    expect(clues.horizontal).toEqual([[clue(1, 1), clue(1, 2), clue(2, 1)]])
  })

  it('handles a multi-color row with empty gaps', () => {
    const clues = computeClues(grid([[1, 2, 2, 0, 3, 3, 3]]))
    expect(clues.horizontal).toEqual([[clue(3, 3), clue(2, 2), clue(1, 1)]])
  })

  it('returns an empty list for a column with no painted cell', () => {
    const clues = computeClues(
      grid([
        [1, 0],
        [1, 0],
      ]),
    )
    expect(clues.horizontal).toEqual([[clue(1, 1)], [clue(1, 1)]])
    expect(clues.vertical).toEqual([[clue(2, 1)], []])
  })

  it('does not mutate its input', () => {
    const rows = grid([
      [1, 1, 2],
      [0, 2, 2],
    ])
    const frozen = Object.freeze(rows.map((row) => Object.freeze(row)))
    const clues = computeClues(frozen)
    expect(clues.horizontal).toEqual([[clue(1, 2), clue(2, 1)], [clue(2, 2)]])
    expect(clues.vertical).toEqual([[clue(1, 1)], [clue(1, 2), clue(1, 1)], [clue(2, 2)]])
  })
})
