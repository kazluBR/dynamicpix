// tests/nonogram.test.ts — Task 3.4 delegation tests for the
// Nonogram facade: init builds the core model, moves/history/
// validation delegate to src/core/, and the preserved receiveMove
// contract is emitted only for locally originated moves.
import { describe, expect, it, vi } from 'vitest'
import { parsePuzzle, toCellIndex } from '../src/core/parse.js'
import type { Move, PuzzleJson, PuzzleState } from '../src/core/types.js'
import { Nonogram } from '../src/nonogram.js'
import marioFixtureText from './fixtures/mario.json?raw'

/** A DOM-free container: the facade only dispatches events on it in Phase 3. */
function fakeContainer(): HTMLElement {
  return new EventTarget() as unknown as HTMLElement
}

/** 2x2 puzzle: solution paints the main diagonal black. */
function smallPuzzle(): PuzzleJson {
  const clue = [{ number: 1, color: toCellIndex(1, 2) }]
  return {
    colors: ['#ffffff', '#000000'],
    settings: {
      width: 2,
      height: 2,
      gridLength: 5,
      horizontalNumbersLength: 1,
      verticalNumbersLength: 1,
    },
    points: [
      [1, 0],
      [0, 1],
    ],
    horizontalNumbers: [clue, clue],
    verticalNumbers: [clue, clue],
  }
}

function paintMove(i: number, j: number): Move {
  return {
    action: 'PAINT',
    color: toCellIndex(1, 2),
    squares: [{ i, j, previousColor: toCellIndex(0, 2) }],
  }
}

/** Exposes the protected local-move emission point for the contract test. */
class TestNonogram extends Nonogram {
  emitLocalMove(move: Move): void {
    this.emitMove(move)
  }
}

describe('Nonogram facade delegation', () => {
  it('init delegates to the core: empty board, initial history, incomplete check', () => {
    const game = new Nonogram({ container: fakeContainer() })
    game.init(smallPuzzle())
    const state = game.getState()
    expect(state.cells).toEqual([0, 0, 0, 0])
    expect(state.historyLength).toBe(1)
    expect(game.check().result).toBe('incomplete')
  })

  it('init with the real Mario fixture builds the core model', () => {
    const game = new Nonogram({ container: fakeContainer() })
    const mario = parsePuzzle(JSON.parse(marioFixtureText) as unknown)
    game.init(mario)
    expect(game.getState().width).toBe(mario.settings.width)
    expect(game.check().result).toBe('incomplete')
    game.solve()
    expect(game.check().result).toBe('valid')
  })

  it('init rejects malformed data with a typed parse error', () => {
    const game = new Nonogram({ container: fakeContainer() })
    const broken = { ...smallPuzzle(), colors: [] }
    expect(() => game.init(broken)).toThrowError(
      expect.objectContaining({ code: 'INVALID_COLORS' }),
    )
  })

  it('makeMove applies through the core and undo/redo walk the history', () => {
    const game = new Nonogram({ container: fakeContainer() })
    game.init(smallPuzzle())
    game.makeMove(paintMove(0, 0))
    expect(game.getState().cells).toEqual([1, 0, 0, 0])
    expect(game.getState().historyLength).toBe(2)
    game.undo()
    expect(game.getState().cells).toEqual([0, 0, 0, 0])
    game.redo()
    expect(game.getState().cells).toEqual([1, 0, 0, 0])
  })

  it('undoMove reverts a move and marks survive getState/loadState', () => {
    const game = new Nonogram({ container: fakeContainer() })
    game.init(smallPuzzle())
    const mark: Move = {
      action: 'MARK',
      color: toCellIndex(0, 2),
      squares: [{ i: 1, j: 0, previousColor: toCellIndex(0, 2) }],
    }
    game.makeMove(mark)
    const saved = game.getState()
    expect(saved.marks).toEqual([false, true, false, false])
    game.undoMove(mark)
    expect(game.getState().marks).toEqual([false, false, false, false])
    game.loadState(saved)
    expect(game.getState().marks).toEqual([false, true, false, false])
    expect(game.getState().cells).toEqual(saved.cells)
  })

  it('solve fires onFinish once per transition into the solved state', () => {
    const onFinish = vi.fn()
    const game = new Nonogram({ container: fakeContainer(), onFinish })
    game.init(smallPuzzle())
    game.solve()
    expect(game.check().result).toBe('valid')
    expect(onFinish).toHaveBeenCalledTimes(1)
    game.solve()
    expect(onFinish).toHaveBeenCalledTimes(1)
    // Each solve records a state, so two undos return to the start.
    game.undo()
    game.undo()
    expect(game.check().result).toBe('incomplete')
    game.redo()
    expect(onFinish).toHaveBeenCalledTimes(2)
  })

  it('init with a solved saveState fires onFinish', () => {
    const onFinish = vi.fn()
    const game = new Nonogram({ container: fakeContainer(), onFinish })
    const solved: PuzzleState = {
      cells: [toCellIndex(1, 2), toCellIndex(0, 2), toCellIndex(0, 2), toCellIndex(1, 2)],
      marks: [false, false, false, false],
      width: 2,
      height: 2,
      historyLength: 0,
    }
    game.init(smallPuzzle(), solved)
    expect(onFinish).toHaveBeenCalledTimes(1)
  })

  it('local moves emit onMove and the receiveMove event; makeMove never echoes', () => {
    const container = fakeContainer()
    const onMove = vi.fn()
    const game = new TestNonogram({ container, onMove })
    game.init(smallPuzzle())
    const received: Move[] = []
    container.addEventListener('receiveMove', (event) => {
      received.push((event as CustomEvent<Move>).detail)
    })
    const move = paintMove(0, 0)
    game.makeMove(move)
    expect(onMove).not.toHaveBeenCalled()
    expect(received).toEqual([])
    game.emitLocalMove(move)
    expect(onMove).toHaveBeenCalledWith(move)
    expect(received).toEqual([move])
  })

  it('freeze gates input only: programmatic moves still apply', () => {
    const game = new Nonogram({ container: fakeContainer() })
    game.init(smallPuzzle())
    game.freeze()
    game.makeMove(paintMove(0, 0))
    expect(game.getState().cells[0]).toBe(1)
    game.unfreeze()
  })

  it('setZoom validates the factor; maximize/minimize wrap it', () => {
    const game = new Nonogram({ container: fakeContainer() })
    game.init(smallPuzzle())
    expect(() => game.setZoom(0)).toThrowError(RangeError)
    expect(() => game.setZoom(Number.NaN)).toThrowError(RangeError)
    game.setZoom(2)
    expect(game.getZoom()).toBe(2)
    game.maximize(1)
    expect(game.getZoom()).toBeCloseTo(2.05)
    game.minimize(1)
    expect(game.getZoom()).toBeCloseTo(2)
    game.minimize(1000)
    expect(game.getZoom()).toBeCloseTo(2)
  })

  it('zoom factor is clamped to [0.05, 8] (Task 4.4)', () => {
    const game = new Nonogram({ container: fakeContainer() })
    game.init(smallPuzzle())
    game.setZoom(100)
    expect(game.getZoom()).toBe(8)
    game.setZoom(0.001)
    expect(game.getZoom()).toBe(0.05)
    // v1 example values: maximize(5)/minimize(5) step by 5/20.
    game.setZoom(1)
    game.maximize(5)
    expect(game.getZoom()).toBeCloseTo(1.25)
    game.minimize(5)
    expect(game.getZoom()).toBeCloseTo(1)
  })

  it('lockCorrectCells is a local-input rule: undo, solve, loadState and makeMove still apply', () => {
    const game = new Nonogram({ container: fakeContainer(), lockCorrectCells: true })
    game.init(smallPuzzle())
    // Remote move paints a cell correctly; a remote erase of that
    // same cell is not blocked by the lock.
    game.makeMove(paintMove(0, 0))
    expect(game.getState().cells).toEqual([1, 0, 0, 0])
    game.makeMove({
      action: 'PAINT',
      color: toCellIndex(0, 2),
      squares: [{ i: 0, j: 0, previousColor: toCellIndex(1, 2) }],
    })
    expect(game.getState().cells).toEqual([0, 0, 0, 0])
    // Undo/redo cross correctly painted cells freely.
    game.undo()
    expect(game.getState().cells).toEqual([1, 0, 0, 0])
    game.redo()
    expect(game.getState().cells).toEqual([0, 0, 0, 0])
    // solve and loadState are unaffected too.
    game.solve()
    expect(game.check().result).toBe('valid')
    const blank = toCellIndex(0, 2)
    game.loadState({ ...game.getState(), cells: [blank, blank, blank, blank] })
    expect(game.getState().cells).toEqual([0, 0, 0, 0])
  })

  it('methods throw before init and after destroy; destroy is idempotent', () => {
    const game = new Nonogram({ container: fakeContainer() })
    expect(() => game.getState()).toThrowError(/not initialized/)
    game.init(smallPuzzle())
    game.destroy()
    game.destroy()
    expect(() => game.getState()).toThrowError(/destroyed/)
    expect(() => game.init(smallPuzzle())).toThrowError(/destroyed/)
  })
})
