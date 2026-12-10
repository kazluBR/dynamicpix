// tests/compatibility.test.ts — Task 7.2 compatibility contract.
//
// These tests exercise the public package surface (src/index.ts)
// against the real v1 fixtures and deliberately pin both sides of
// the migration: what is preserved byte-for-byte (puzzle JSON and
// the saved-state string) and what changed on purpose (object
// state, structured check report, indexed move colors, lifecycle
// errors). The prose version is docs/migration-v1-to-v2.md.
import { describe, expect, it, vi } from 'vitest'
import { Editor, Nonogram, parseState, serializeState, toCellIndex } from '../src/index.js'
import type { Move, PuzzleJson } from '../src/index.js'
import marioFixtureText from './fixtures/mario.json?raw'
import pikachuFixtureText from './fixtures/pikachu.json?raw'
import stateFixtureText from './fixtures/state-v1.json?raw'

function fakeContainer(): HTMLElement {
  return new EventTarget() as unknown as HTMLElement
}

function fixture(text: string): PuzzleJson {
  return JSON.parse(text) as PuzzleJson
}

function blankPuzzle(width: number, height: number, colors: string[]): PuzzleJson {
  return {
    colors,
    settings: {
      width,
      height,
      gridLength: 5,
      horizontalNumbersLength: 1,
      verticalNumbersLength: 1,
    },
    points: Array.from({ length: height }, () => new Array<number>(width).fill(0)),
    horizontalNumbers: Array.from({ length: height }, () => []),
    verticalNumbers: Array.from({ length: width }, () => []),
  }
}

describe('v1 puzzle JSON compatibility', () => {
  it.each([
    ['Mario', marioFixtureText],
    ['Pikachu', pikachuFixtureText],
  ])('loads and solves the v1 %s fixture without format changes', (_name, text) => {
    const puzzle = fixture(text)
    const game = new Nonogram({ container: fakeContainer() })
    game.init(puzzle)
    expect(game.getState().width).toBe(puzzle.settings.width)
    expect(game.getState().height).toBe(puzzle.settings.height)
    expect(game.check().result).toBe('incomplete')
    game.solve()
    expect(game.check()).toEqual({ result: 'valid', invalidRows: [], invalidColumns: [] })
  })

  it.each([
    ['Mario', marioFixtureText],
    ['Pikachu', pikachuFixtureText],
  ])(
    'editor generateJson reproduces the v1 %s object; stringifying is now explicit',
    (_name, text) => {
      const puzzle = fixture(text)
      const editor = new Editor({ container: fakeContainer() })
      editor.init(puzzle)
      const generated = editor.generateJson()
      // Deliberate break: v1 returned a JSON string. v2 returns the
      // object, so callers stringify only when they need text.
      expect(typeof generated).toBe('object')
      expect(generated).toEqual(puzzle)
      expect(JSON.parse(JSON.stringify(generated, null, 2)) as PuzzleJson).toEqual(puzzle)
    },
  )

  it('rejects malformed puzzle data with a typed error instead of trusting it', () => {
    const game = new Nonogram({ container: fakeContainer() })
    const broken = { ...fixture(marioFixtureText), colors: [] }
    expect(() => game.init(broken)).toThrowError(
      expect.objectContaining({ code: 'INVALID_COLORS' }),
    )
  })
})

describe('v1 saved-state compatibility', () => {
  it('loads the v1 state string and writes it back byte-for-byte', () => {
    const mario = fixture(marioFixtureText)
    const saved = JSON.parse(stateFixtureText) as { state: string }
    const parsed = parseState(
      saved.state,
      mario.settings.width,
      mario.settings.height,
      mario.colors.length,
    )
    const game = new Nonogram({ container: fakeContainer() })
    game.init(mario, parsed)

    // Deliberate break: getState() is an object in v2, not the v1
    // string. serializeState is the exact v1 string form.
    expect(typeof game.getState()).toBe('object')
    expect(serializeState(game.getState())).toBe(saved.state)
    expect(game.getState().marks.every((mark) => !mark)).toBe(true)

    game.loadState(
      parseState(saved.state, mario.settings.width, mario.settings.height, mario.colors.length),
    )
    expect(serializeState(game.getState())).toBe(saved.state)
  })

  it('object state preserves marks that the v1 string cannot represent', () => {
    const puzzle = blankPuzzle(2, 2, ['#ffffff', '#000000'])
    puzzle.points = [
      [1, 0],
      [0, 1],
    ]
    puzzle.horizontalNumbers = [
      [{ number: 1, color: toCellIndex(1, 2) }],
      [{ number: 1, color: toCellIndex(1, 2) }],
    ]
    puzzle.verticalNumbers = [
      [{ number: 1, color: toCellIndex(1, 2) }],
      [{ number: 1, color: toCellIndex(1, 2) }],
    ]
    const game = new Nonogram({ container: fakeContainer() })
    game.init(puzzle)
    const mark: Move = {
      action: 'MARK',
      color: toCellIndex(0, 2),
      squares: [{ i: 1, j: 0, previousColor: toCellIndex(0, 2) }],
    }
    game.makeMove(mark)
    const objectState = game.getState()
    expect(objectState.marks).toEqual([false, true, false, false])
    expect(serializeState(objectState)).toBe('0,0,;0,0,;')
    game.undoMove(mark)
    game.loadState(objectState)
    expect(game.getState().marks).toEqual(objectState.marks)
  })
})

describe('move relay compatibility and deliberate payload change', () => {
  it('keeps the receiveMove shape, uses color indices, and dispatches on the container', () => {
    const container = fakeContainer()
    const onMove = vi.fn()
    class LocalMoveNonogram extends Nonogram {
      emitLocalMove(move: Move): void {
        this.emitMove(move)
      }
    }
    const game = new LocalMoveNonogram({ container, onMove })
    const puzzle = blankPuzzle(2, 2, ['#ffffff', '#000000'])
    puzzle.points = [
      [1, 0],
      [0, 1],
    ]
    puzzle.horizontalNumbers = [
      [{ number: 1, color: toCellIndex(1, 2) }],
      [{ number: 1, color: toCellIndex(1, 2) }],
    ]
    puzzle.verticalNumbers = [
      [{ number: 1, color: toCellIndex(1, 2) }],
      [{ number: 1, color: toCellIndex(1, 2) }],
    ]
    game.init(puzzle)

    const received: Move[] = []
    container.addEventListener('receiveMove', (event) => {
      received.push((event as CustomEvent<Move>).detail)
    })
    // Real local gestures are covered end-to-end in the browser
    // suite; exposing the protected emission point pins the exact
    // container target and payload here.
    const move: Move = {
      action: 'PAINT',
      color: toCellIndex(1, 2),
      squares: [{ i: 0, j: 0, previousColor: toCellIndex(0, 2) }],
    }
    game.makeMove(move)
    expect(game.getState().cells[0]).toBe(1)
    expect(received).toEqual([])
    expect(onMove).not.toHaveBeenCalled()
    game.undoMove(move)
    expect(game.getState().cells[0]).toBe(0)
    expect(received).toEqual([])
    game.emitLocalMove(move)
    expect(received).toEqual([
      { action: 'PAINT', color: 1, squares: [{ i: 0, j: 0, previousColor: 0 }] },
    ])
    expect(onMove).toHaveBeenCalledWith(move)
  })
})

describe('deliberate v2 divergences pinned for the migration guide', () => {
  it('check returns a structured report instead of the v1 error count', () => {
    const puzzle = blankPuzzle(2, 2, ['#ffffff', '#000000'])
    puzzle.points = [
      [1, 0],
      [0, 1],
    ]
    puzzle.horizontalNumbers = [
      [{ number: 1, color: toCellIndex(1, 2) }],
      [{ number: 1, color: toCellIndex(1, 2) }],
    ]
    puzzle.verticalNumbers = [
      [{ number: 1, color: toCellIndex(1, 2) }],
      [{ number: 1, color: toCellIndex(1, 2) }],
    ]
    const game = new Nonogram({ container: fakeContainer() })
    game.init(puzzle)
    game.makeMove({
      action: 'PAINT',
      color: toCellIndex(1, 2),
      squares: [{ i: 1, j: 0, previousColor: toCellIndex(0, 2) }],
    })
    const report = game.check()
    expect(typeof report).toBe('object')
    expect(report.result).toBe('invalid')
    expect(report.invalidRows).toContain(0)
    expect(report.invalidColumns).toContain(1)
  })

  it('solve records history, so undo crosses a solve', () => {
    const game = new Nonogram({ container: fakeContainer() })
    game.init(fixture(marioFixtureText))
    game.solve()
    expect(game.check().result).toBe('valid')
    game.undo()
    expect(game.check().result).toBe('incomplete')
  })

  it('editor setGridLength only resizes and preserves the step; setGridStep only sets the step', () => {
    const editor = new Editor({ container: fakeContainer() })
    editor.init(blankPuzzle(5, 5, ['#ffffff', '#000000']))
    editor.setGridStep(3)
    expect(editor.generateJson().settings).toMatchObject({ width: 5, height: 5, gridLength: 3 })
    editor.setGridLength(10)
    expect(editor.generateJson().settings).toMatchObject({ width: 10, height: 10, gridLength: 3 })
  })

  it('editor has no maximize/minimize; nonogram keeps deprecated wrappers', () => {
    const editor = new Editor({ container: fakeContainer() }) as unknown as Record<string, unknown>
    expect(editor.maximize).toBeUndefined()
    expect(editor.minimize).toBeUndefined()

    const game = new Nonogram({ container: fakeContainer() })
    game.init(fixture(marioFixtureText))
    game.maximize(5)
    expect(game.getZoom()).toBeCloseTo(1.25)
    game.minimize(5)
    expect(game.getZoom()).toBeCloseTo(1)
  })

  it('setPalette recolors existing cells by index', () => {
    const editor = new Editor({ container: fakeContainer() })
    const puzzle = blankPuzzle(2, 2, ['#ffffff', '#000000'])
    puzzle.points = [
      [1, 0],
      [0, 0],
    ]
    editor.init(puzzle)
    editor.setPalette(['#eeeeee', '#ff0000'])
    expect(editor.generateJson().colors).toEqual(['#eeeeee', '#ff0000'])
    expect(editor.generateJson().points[0]?.[0]).toBe(1)
  })

  it('blank editor JSON clamps clue lengths to 1 so it can load back', () => {
    const editor = new Editor({ container: fakeContainer() })
    editor.init(blankPuzzle(3, 3, ['#ffffff', '#000000']))
    const generated = editor.generateJson()
    expect(generated.settings.horizontalNumbersLength).toBe(1)
    expect(generated.settings.verticalNumbersLength).toBe(1)
    const game = new Nonogram({ container: fakeContainer() })
    expect(() => game.init(generated)).not.toThrow()
  })

  it('methods throw before init and after destroy instead of silently doing nothing', () => {
    const game = new Nonogram({ container: fakeContainer() })
    expect(() => game.check()).toThrowError(/not initialized/)
    game.init(fixture(marioFixtureText))
    game.destroy()
    expect(() => game.check()).toThrowError(/destroyed/)
    expect(() => game.init(fixture(marioFixtureText))).toThrowError(/destroyed/)
  })
})
