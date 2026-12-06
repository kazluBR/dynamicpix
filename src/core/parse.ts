// src/core/parse.ts — input validation (Task 1.2).
//
// Validates external JSON before any `init`: `parsePuzzle` either
// returns a well-formed `PuzzleJson` or throws a typed error carrying
// a `PuzzleParseError` code. The validation runs in the order the spec
// prescribes (object, colors, settings, points, clue dimensions) and
// reports the first failure only.
//
// Compatibility decision (spec Task 1.2): unknown extra fields in the
// input JSON are ignored, never an error — only the documented fields
// are validated. This keeps v1 files forward-compatible with any
// extra metadata an editor may attach later.

import type { CellIndex, PuzzleJson, PuzzleParseError, PuzzleParseErrorCode } from './types.js'

/**
 * Error thrown when external input is not a valid puzzle. It is a real
 * `Error` (stack trace included) carrying the typed `code` from
 * `PuzzleParseError`, so callers can narrow on `code` instead of
 * parsing a message string.
 */
class ParseFailure extends Error {
  readonly code: PuzzleParseErrorCode

  constructor(code: PuzzleParseErrorCode, message: string) {
    super(message)
    this.name = 'PuzzleParseError'
    this.code = code
  }
}

/** Narrows `unknown` to a plain object (not null, not an array). */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Narrows `unknown` to a positive integer (1, 2, ...). */
function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

/** Whether `value` is an integer color index for `colorCount` colors. */
function isValidColorIndex(value: unknown, colorCount: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < colorCount
}

/**
 * Validates one clue array (`horizontalNumbers` or `verticalNumbers`).
 * Returns the first error found, or `null` when the array matches the
 * dimensions declared in `settings`. Clue entries are validated here
 * too: each must be an object with a positive integer `number` and a
 * color index valid for this puzzle.
 */
function validateClues(
  value: unknown,
  rowCount: number,
  maxCluesPerRow: number,
  colorCount: number,
  field: string,
): PuzzleParseError | null {
  if (!Array.isArray(value)) {
    return {
      code: 'DIMENSION_MISMATCH',
      message: `${field} must be an array of ${rowCount} rows.`,
    }
  }
  if (value.length !== rowCount) {
    return {
      code: 'DIMENSION_MISMATCH',
      message: `${field} must have exactly ${rowCount} rows, got ${value.length}.`,
    }
  }
  for (const row of value) {
    if (!Array.isArray(row)) {
      return {
        code: 'DIMENSION_MISMATCH',
        message: `Each row of ${field} must be an array of clues.`,
      }
    }
    if (row.length > maxCluesPerRow) {
      return {
        code: 'DIMENSION_MISMATCH',
        message: `Each row of ${field} must have at most ${maxCluesPerRow} clues, got ${row.length}.`,
      }
    }
    for (const clue of row) {
      if (!isRecord(clue)) {
        return {
          code: 'DIMENSION_MISMATCH',
          message: `Each clue in ${field} must be an object with number and color.`,
        }
      }
      if (!isPositiveInteger(clue.number)) {
        return {
          code: 'DIMENSION_MISMATCH',
          message: `Each clue in ${field} must have a positive integer number.`,
        }
      }
      if (!isValidColorIndex(clue.color, colorCount)) {
        return {
          code: 'DIMENSION_MISMATCH',
          message: `Each clue in ${field} must have a color index between 0 and ${colorCount - 1}.`,
        }
      }
    }
  }
  return null
}

/**
 * Runs every check in spec order and returns the first failure, or
 * `null` when the input is a well-formed puzzle. The guards and the
 * assertion below are implemented on top of this function, so the
 * checks exist exactly once.
 */
function findError(input: unknown): PuzzleParseError | null {
  if (!isRecord(input)) {
    return {
      code: 'INVALID_COLORS',
      message:
        'Input must be an object with colors, settings, points, horizontalNumbers and verticalNumbers.',
    }
  }

  const colors = input.colors
  if (!Array.isArray(colors)) {
    return {
      code: 'INVALID_COLORS',
      message: 'colors must be an array of color strings.',
    }
  }
  const colorList: unknown[] = colors
  if (colorList.length === 0 || colorList.some((color) => typeof color !== 'string')) {
    return {
      code: 'INVALID_COLORS',
      message: 'colors must be a non-empty array of strings.',
    }
  }
  const colorCount = colorList.length

  const settings = input.settings
  if (!isRecord(settings)) {
    return {
      code: 'INVALID_SETTINGS',
      message:
        'settings must be an object with width, height, gridLength, horizontalNumbersLength and verticalNumbersLength.',
    }
  }
  const width = settings.width
  const height = settings.height
  const gridLength = settings.gridLength
  const horizontalNumbersLength = settings.horizontalNumbersLength
  const verticalNumbersLength = settings.verticalNumbersLength
  if (
    !isPositiveInteger(width) ||
    !isPositiveInteger(height) ||
    !isPositiveInteger(gridLength) ||
    !isPositiveInteger(horizontalNumbersLength) ||
    !isPositiveInteger(verticalNumbersLength)
  ) {
    return {
      code: 'INVALID_SETTINGS',
      message:
        'settings must have width, height, gridLength, horizontalNumbersLength and verticalNumbersLength as positive integers.',
    }
  }

  const points = input.points
  if (!Array.isArray(points)) {
    return {
      code: 'INVALID_POINTS',
      message: `points must be an array of ${height} rows.`,
    }
  }
  if (points.length !== height) {
    return {
      code: 'DIMENSION_MISMATCH',
      message: `points must have exactly ${height} rows, got ${points.length}.`,
    }
  }
  for (const row of points) {
    if (!Array.isArray(row)) {
      return {
        code: 'INVALID_POINTS',
        message: 'Each row of points must be an array.',
      }
    }
    if (row.length !== width) {
      return {
        code: 'DIMENSION_MISMATCH',
        message: `Each row of points must have exactly ${width} values, got ${row.length}.`,
      }
    }
    for (const value of row) {
      if (!isValidColorIndex(value, colorCount)) {
        return {
          code: 'INVALID_POINTS',
          message: `Each point must be an integer color index between 0 and ${colorCount - 1}.`,
        }
      }
    }
  }

  const horizontalError = validateClues(
    input.horizontalNumbers,
    height,
    horizontalNumbersLength,
    colorCount,
    'horizontalNumbers',
  )
  if (horizontalError !== null) {
    return horizontalError
  }
  const verticalError = validateClues(
    input.verticalNumbers,
    width,
    verticalNumbersLength,
    colorCount,
    'verticalNumbers',
  )
  if (verticalError !== null) {
    return verticalError
  }

  return null
}

/** Type guard: `true` only when `input` is a well-formed puzzle. */
export function isPuzzleJson(input: unknown): input is PuzzleJson {
  return findError(input) === null
}

/**
 * Assertion variant of the guard (safety-5.4). Throws a typed
 * `PuzzleParseError` on the first invalid field.
 */
export function assertPuzzleJson(input: unknown): asserts input is PuzzleJson {
  const error = findError(input)
  if (error !== null) {
    throw new ParseFailure(error.code, error.message)
  }
}

/**
 * Validates external input and returns it as a `PuzzleJson`. Never
 * throws a cryptic error: every failure is a `PuzzleParseError` with a
 * `code` and a clear, actionable message in English.
 */
export function parsePuzzle(input: unknown): PuzzleJson {
  assertPuzzleJson(input)
  return input
}

/**
 * The only way to create a `CellIndex` from external input: validates
 * the range first and rejects anything outside it with a typed
 * `PuzzleParseError` (`INVALID_POINTS`).
 *
 * The cast below is the single sanctioned construction point of the
 * branded type — the brand exists precisely so that a plain number
 * becomes a `CellIndex` only here, after validation. Production code
 * must never cast a number to `CellIndex` anywhere else.
 */
export function toCellIndex(value: number, colorCount: number): CellIndex {
  if (!isValidColorIndex(value, colorCount)) {
    throw new ParseFailure(
      'INVALID_POINTS',
      `Color index must be an integer between 0 and ${colorCount - 1}, got ${value}.`,
    )
  }
  return value as CellIndex
}
