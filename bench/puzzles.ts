// bench/puzzles.ts — deterministic puzzle generator for the benchmark harness (Task 2.1).
//
// Every scenario puzzle is generated from a fixed seed, so the same
// scenario always produces the same puzzle on every machine and every
// run. There is no `Math.random()` here on purpose: a benchmark whose
// input changes between runs cannot be compared across runs, and the
// v1 baseline (Task 2.2) and the Canvas prototype (Task 2.3) must be
// measured on exactly the same puzzles.
//
// The generated puzzles are well-formed `PuzzleJson`: the clues are
// computed with the production `computeClues` (Task 1.3) and the
// result is self-checked with `parsePuzzle` (Task 1.2) before it is
// returned, so a generator bug fails loudly here instead of inside a
// measurement.

import { computeClues } from '../src/core/clues.js'
import { parsePuzzle, toCellIndex } from '../src/core/parse.js'
import type { CellIndex, PuzzleJson } from '../src/core/types.js'

/** One fixed benchmark scenario: a grid size bound to a fixed seed. */
export interface ScenarioDefinition {
  readonly name: string
  readonly width: number
  readonly height: number
  readonly seed: number
}

/**
 * The four scenarios of the spec. `editor-max` is the largest grid
 * the v1 editor allows (125x50); the other three are square play grids.
 */
export const SCENARIOS: readonly ScenarioDefinition[] = [
  { name: '20', width: 20, height: 20, seed: 20260201 },
  { name: '30', width: 30, height: 30, seed: 20260202 },
  { name: '50', width: 50, height: 50, seed: 20260203 },
  { name: 'editor-max', width: 125, height: 50, seed: 20260204 },
]

/** The scenario names, in order, for `--help` and for error messages. */
export function listScenarioNames(): readonly string[] {
  return SCENARIOS.map((scenario) => scenario.name)
}

/** Looks a scenario up by name. Throws `RangeError` on an unknown name. */
export function getScenario(name: string): ScenarioDefinition {
  const scenario = SCENARIOS.find((candidate) => candidate.name === name)
  if (scenario === undefined) {
    throw new RangeError(
      `Unknown scenario "${name}". Available scenarios: ${listScenarioNames().join(', ')}.`,
    )
  }
  return scenario
}

/** Seeded PRNG (mulberry32): the same seed always yields the same stream. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return (): number => {
    state = (state + 0x6d2b79f5) | 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// The v1 example palette (see `tests/fixtures/mario.json`): index 0 is
// the empty cell, the others are the paint colors.
const PALETTE: readonly string[] = ['#ffffff', '#ca3435', '#00468c', '#fcd667']

// Fraction of cells that carry a color (the rest stay empty). 0.45
// keeps the puzzles picture-like instead of solid noise, while still
// exercising multi-color runs in the clues.
const PAINT_DENSITY = 0.45

// Cell side in pixels, as stored in `settings.gridLength`. The model
// driver does not draw, but the v1 and Canvas drivers (Tasks 2.2-2.3)
// size their grids from it, so it is part of the fixed scenario.
const CELL_SIZE_PX = 10

/**
 * Generates a deterministic puzzle of `width` x `height` from `seed`.
 * Two calls with the same arguments return deeply equal puzzles.
 */
export function generatePuzzle(width: number, height: number, seed: number): PuzzleJson {
  if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) {
    throw new RangeError(`Puzzle dimensions must be positive integers, got ${width}x${height}.`)
  }
  const random = mulberry32(seed)
  const points: number[][] = []
  for (let j = 0; j < height; j++) {
    const row: number[] = []
    for (let i = 0; i < width; i++) {
      if (random() < PAINT_DENSITY) {
        // A painted cell takes one of the paint colors (never 0).
        row.push(1 + Math.floor(random() * (PALETTE.length - 1)))
      } else {
        row.push(0)
      }
    }
    points.push(row)
  }
  // Clues come from the production computation, so the generated
  // puzzle reproduces the v1 clue format exactly (including the
  // reverse run order recorded in Task 1.3).
  const cellPoints: CellIndex[][] = points.map((row) =>
    row.map((point) => toCellIndex(point, PALETTE.length)),
  )
  const clues = computeClues(cellPoints)
  const horizontalNumbersLength = Math.max(1, ...clues.horizontal.map((row) => row.length))
  const verticalNumbersLength = Math.max(1, ...clues.vertical.map((column) => column.length))
  const puzzle: PuzzleJson = {
    colors: [...PALETTE],
    settings: {
      width,
      height,
      gridLength: CELL_SIZE_PX,
      horizontalNumbersLength,
      verticalNumbersLength,
    },
    points,
    horizontalNumbers: clues.horizontal.map((row) => [...row]),
    verticalNumbers: clues.vertical.map((column) => [...column]),
  }
  // Self-check: a malformed generated puzzle must fail here, never
  // inside a measurement.
  return parsePuzzle(puzzle)
}
