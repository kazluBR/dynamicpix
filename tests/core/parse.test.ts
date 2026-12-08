// tests/core/parse.test.ts — Task 1.2 tests.
//
// The fixtures are the real v1 JSONs (`generated jsons/mario.json`
// and `pikachu.json`), read from disk without modification. Invalid
// variants are built from the parsed mario puzzle by spreading it and
// overriding one field, so every rejection case stays close to a real
// puzzle.
//
// The fixtures are imported with Vite's `?raw` suffix (the file as a
// string) instead of `node:fs`: the project has no `@types/node`, so
// `node:fs` has no type declarations under `tsc`. The suffix is typed
// by `src/vite-env.d.ts` (`vite/client`).
import { describe, expect, it } from 'vitest'
import marioText from '../../generated jsons/mario.json?raw'
import pikachuText from '../../generated jsons/pikachu.json?raw'
import type { PuzzleParseErrorCode, PuzzleState } from '../../src/core/types.js'
import {
  assertPuzzleJson,
  isPuzzleJson,
  parsePuzzle,
  parseState,
  serializeState,
  toCellIndex,
} from '../../src/core/parse.js'

const marioRaw: unknown = JSON.parse(marioText)
const pikachuRaw: unknown = JSON.parse(pikachuText)
const mario = parsePuzzle(marioRaw)

/** Asserts that `run` throws a typed error with the given `code`. */
function expectErrorWithCode(run: () => unknown, code: PuzzleParseErrorCode): void {
  let thrown: unknown = undefined
  try {
    run()
  } catch (error) {
    thrown = error
  }
  expect(thrown).toBeInstanceOf(Error)
  expect(thrown).toMatchObject({ code })
}

describe('parsePuzzle — valid fixtures', () => {
  it('accepts mario.json', () => {
    expect(isPuzzleJson(marioRaw)).toBe(true)
    expect(parsePuzzle(marioRaw)).toEqual(marioRaw)
    expect(mario.settings.width).toBe(12)
    expect(mario.settings.height).toBe(16)
    expect(mario.points.length).toBe(16)
  })

  it('accepts pikachu.json', () => {
    expect(isPuzzleJson(pikachuRaw)).toBe(true)
    expect(parsePuzzle(pikachuRaw)).toEqual(pikachuRaw)
    expect(parsePuzzle(pikachuRaw).settings.width).toBe(28)
    expect(parsePuzzle(pikachuRaw).settings.height).toBe(24)
  })

  it('ignores unknown extra fields', () => {
    const withExtra = {
      ...mario,
      editorVersion: '1.2.3',
      settings: { ...mario.settings, gridColor: '#000000' },
    }
    expect(isPuzzleJson(withExtra)).toBe(true)
    expect(parsePuzzle(withExtra).colors).toEqual(mario.colors)
  })
})

describe('parsePuzzle — INVALID_COLORS', () => {
  it('rejects an empty colors array', () => {
    expectErrorWithCode(() => parsePuzzle({ ...mario, colors: [] }), 'INVALID_COLORS')
  })

  it('rejects a non-string color', () => {
    expectErrorWithCode(() => parsePuzzle({ ...mario, colors: ['#ffffff', 1] }), 'INVALID_COLORS')
  })

  it('rejects missing colors', () => {
    expectErrorWithCode(() => parsePuzzle({ ...mario, colors: undefined }), 'INVALID_COLORS')
  })

  it('rejects input that is not an object', () => {
    expectErrorWithCode(() => parsePuzzle(null), 'INVALID_COLORS')
    expectErrorWithCode(() => parsePuzzle('mario'), 'INVALID_COLORS')
    expectErrorWithCode(() => parsePuzzle(42), 'INVALID_COLORS')
    expectErrorWithCode(() => parsePuzzle([]), 'INVALID_COLORS')
  })
})

describe('parsePuzzle — INVALID_SETTINGS', () => {
  it('rejects a zero width', () => {
    expectErrorWithCode(
      () => parsePuzzle({ ...mario, settings: { ...mario.settings, width: 0 } }),
      'INVALID_SETTINGS',
    )
  })

  it('rejects a non-integer height', () => {
    expectErrorWithCode(
      () => parsePuzzle({ ...mario, settings: { ...mario.settings, height: 1.5 } }),
      'INVALID_SETTINGS',
    )
  })

  it('rejects a negative gridLength', () => {
    expectErrorWithCode(
      () =>
        parsePuzzle({
          ...mario,
          settings: { ...mario.settings, gridLength: -1 },
        }),
      'INVALID_SETTINGS',
    )
  })

  it('rejects missing settings', () => {
    expectErrorWithCode(() => parsePuzzle({ ...mario, settings: undefined }), 'INVALID_SETTINGS')
  })
})

describe('parsePuzzle — INVALID_POINTS', () => {
  it('rejects a color index out of range', () => {
    const points = mario.points.map((row, j) => (j === 0 ? [99, ...row.slice(1)] : row))
    expectErrorWithCode(() => parsePuzzle({ ...mario, points }), 'INVALID_POINTS')
  })

  it('rejects a non-integer point', () => {
    const points = mario.points.map((row, j) => (j === 0 ? [1.5, ...row.slice(1)] : row))
    expectErrorWithCode(() => parsePuzzle({ ...mario, points }), 'INVALID_POINTS')
  })

  it('rejects points that are not an array', () => {
    expectErrorWithCode(() => parsePuzzle({ ...mario, points: 42 }), 'INVALID_POINTS')
  })
})

describe('parsePuzzle — DIMENSION_MISMATCH', () => {
  it('rejects a points matrix with the wrong row count', () => {
    expectErrorWithCode(
      () => parsePuzzle({ ...mario, points: mario.points.slice(0, -1) }),
      'DIMENSION_MISMATCH',
    )
  })

  it('rejects a points row with the wrong length', () => {
    const points = mario.points.map((row) => row.slice(0, -1))
    expectErrorWithCode(() => parsePuzzle({ ...mario, points }), 'DIMENSION_MISMATCH')
  })

  it('rejects horizontalNumbers with the wrong row count', () => {
    expectErrorWithCode(
      () =>
        parsePuzzle({
          ...mario,
          horizontalNumbers: mario.horizontalNumbers.slice(0, -1),
        }),
      'DIMENSION_MISMATCH',
    )
  })

  it('rejects verticalNumbers with the wrong row count', () => {
    expectErrorWithCode(
      () =>
        parsePuzzle({
          ...mario,
          verticalNumbers: mario.verticalNumbers.slice(0, -1),
        }),
      'DIMENSION_MISMATCH',
    )
  })

  it('rejects a row with more clues than declared', () => {
    const tenClues = Array.from({ length: 10 }, () => ({
      number: 1,
      color: toCellIndex(1, mario.colors.length),
    }))
    const horizontalNumbers = mario.horizontalNumbers.map((row, j) => (j === 0 ? tenClues : row))
    expectErrorWithCode(() => parsePuzzle({ ...mario, horizontalNumbers }), 'DIMENSION_MISMATCH')
  })

  it('rejects a clue with number zero', () => {
    const horizontalNumbers = mario.horizontalNumbers.map((row, j) =>
      j === 0 ? [{ number: 0, color: toCellIndex(1, mario.colors.length) }] : row,
    )
    expectErrorWithCode(() => parsePuzzle({ ...mario, horizontalNumbers }), 'DIMENSION_MISMATCH')
  })

  it('rejects a clue with a color index out of range', () => {
    const horizontalNumbers = mario.horizontalNumbers.map((row, j) =>
      j === 0 ? [{ number: 1, color: 99 }] : row,
    )
    expectErrorWithCode(() => parsePuzzle({ ...mario, horizontalNumbers }), 'DIMENSION_MISMATCH')
  })

  it('rejects a clue without a color', () => {
    const horizontalNumbers = mario.horizontalNumbers.map((row, j) =>
      j === 0 ? [{ number: 1 }] : row,
    )
    expectErrorWithCode(() => parsePuzzle({ ...mario, horizontalNumbers }), 'DIMENSION_MISMATCH')
  })
})

describe('toCellIndex', () => {
  it('accepts indices inside the color range', () => {
    expect(toCellIndex(0, 4)).toBe(0)
    expect(toCellIndex(3, 4)).toBe(3)
  })

  it('rejects indices outside the color range', () => {
    expectErrorWithCode(() => toCellIndex(4, 4), 'INVALID_POINTS')
    expectErrorWithCode(() => toCellIndex(-1, 4), 'INVALID_POINTS')
    expectErrorWithCode(() => toCellIndex(1.5, 4), 'INVALID_POINTS')
  })
})

describe('isPuzzleJson and assertPuzzleJson', () => {
  it('the guard accepts valid input and rejects the rest', () => {
    expect(isPuzzleJson(marioRaw)).toBe(true)
    expect(isPuzzleJson(pikachuRaw)).toBe(true)
    expect(isPuzzleJson(null)).toBe(false)
    expect(isPuzzleJson({})).toBe(false)
    expect(isPuzzleJson({ ...mario, colors: [] })).toBe(false)
  })

  it('the assertion throws on invalid input and passes valid input through', () => {
    expect(() => assertPuzzleJson(marioRaw)).not.toThrow()
    expectErrorWithCode(() => assertPuzzleJson({}), 'INVALID_COLORS')
  })
})

describe('serializeState / parseState — v1 saved-state string (Task 3.1)', () => {
  const state: PuzzleState = {
    cells: [toCellIndex(0, 4), toCellIndex(1, 4), toCellIndex(2, 4), toCellIndex(0, 4)],
    marks: [false, true, false, false],
    width: 2,
    height: 2,
    historyLength: 7,
  }

  it('serializes to the exact v1 getState format, marks excluded', () => {
    expect(serializeState(state)).toBe('0,1,;2,0,;')
  })

  it('parses the v1 format back, with no marks and no history', () => {
    expect(parseState('0,1,;2,0,;', 2, 2, 4)).toEqual({
      cells: state.cells,
      marks: [false, false, false, false],
      width: 2,
      height: 2,
      historyLength: 0,
    })
  })

  it('round-trips byte-for-byte', () => {
    const text = '0,0,3,;1,2,0,;0,0,0,;'
    expect(serializeState(parseState(text, 3, 3, 4))).toBe(text)
  })

  it('accepts missing trailing separators, as v1 loadState did', () => {
    expect(parseState('0,1;2,0', 2, 2, 4).cells).toEqual(state.cells)
  })

  it('rejects malformed state strings with INVALID_STATE', () => {
    expectErrorWithCode(() => parseState('0,1,;', 2, 2, 4), 'INVALID_STATE')
    expectErrorWithCode(() => parseState('0,1,2,;2,0,1,;', 2, 2, 4), 'INVALID_STATE')
    expectErrorWithCode(() => parseState('0,x,;2,0,;', 2, 2, 4), 'INVALID_STATE')
    expectErrorWithCode(() => parseState('0,4,;2,0,;', 2, 2, 4), 'INVALID_STATE')
    expectErrorWithCode(() => parseState('0,-1,;2,0,;', 2, 2, 4), 'INVALID_STATE')
    expectErrorWithCode(() => parseState('', 2, 2, 4), 'INVALID_STATE')
    expectErrorWithCode(() => parseState('0,1,;2,0,;', 0, 2, 4), 'INVALID_STATE')
    expectErrorWithCode(() => parseState('0,1,;2,0,;', 2, 2, 0), 'INVALID_STATE')
  })
})
