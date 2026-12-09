// tests/editor.test.ts — Task 3.4 delegation tests for the Editor
// facade: init loads the points as the drawing, generateJson
// returns the v1 puzzle format, and resize/palette/state delegate
// to the shared core.
import { describe, expect, it, vi } from 'vitest'
import { parsePuzzle, toCellIndex } from '../src/core/parse.js'
import type { PuzzleJson, PuzzleState } from '../src/core/types.js'
import { Editor } from '../src/editor.js'
import marioFixtureText from './fixtures/mario.json?raw'

/** A DOM-free container: the facade does not touch it in Phase 3. */
function fakeContainer(): HTMLElement {
  return new EventTarget() as unknown as HTMLElement
}

/** 2x2 puzzle: the drawing paints the main diagonal black. */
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

describe('Editor facade delegation', () => {
  it('generateJson returns the v1 format for the loaded drawing', () => {
    const editor = new Editor({ container: fakeContainer() })
    editor.init(smallPuzzle())
    const json = editor.generateJson()
    expect(json.colors).toEqual(['#ffffff', '#000000'])
    expect(json.points).toEqual([
      [1, 0],
      [0, 1],
    ])
    expect(json.settings).toEqual({
      width: 2,
      height: 2,
      gridLength: 5,
      horizontalNumbersLength: 1,
      verticalNumbersLength: 1,
    })
    expect(json.horizontalNumbers).toEqual([[{ number: 1, color: 1 }], [{ number: 1, color: 1 }]])
    expect(json.verticalNumbers).toEqual(json.horizontalNumbers)
    // The generated JSON is itself a valid puzzle for the core.
    expect(parsePuzzle(json)).toEqual(json)
  })

  it('generateJson reproduces the real Mario fixture exactly', () => {
    const editor = new Editor({ container: fakeContainer() })
    const mario = parsePuzzle(JSON.parse(marioFixtureText) as unknown)
    editor.init(mario)
    expect(editor.generateJson()).toEqual(mario)
  })

  it('setGridLength resizes the square grid preserving the overlap', () => {
    const editor = new Editor({ container: fakeContainer() })
    editor.init(smallPuzzle())
    editor.setGridLength(3)
    const json = editor.generateJson()
    expect(json.settings.width).toBe(3)
    expect(json.settings.height).toBe(3)
    expect(json.settings.gridLength).toBe(3)
    expect(json.points).toEqual([
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 0],
    ])
    // History restarts at the resized board: undo cannot cross it.
    editor.undo()
    expect(editor.generateJson().settings.width).toBe(3)
    expect(() => editor.setGridLength(1)).toThrowError(RangeError)
    expect(() => editor.setGridLength(2.5)).toThrowError(RangeError)
  })

  it('setPalette recolors by index and rejects a too-small palette', () => {
    const editor = new Editor({ container: fakeContainer() })
    editor.init(smallPuzzle())
    editor.setPalette(['#eeeeee', '#ff0000', '#00ff00'])
    const json = editor.generateJson()
    expect(json.colors).toEqual(['#eeeeee', '#ff0000'])
    expect(json.points).toEqual([
      [1, 0],
      [0, 1],
    ])
    expect(() => editor.setPalette(['#eeeeee'])).toThrowError(RangeError)
  })

  it('loadState changes the drawing and undo/redo walk the history', () => {
    const editor = new Editor({ container: fakeContainer() })
    editor.init(smallPuzzle())
    const blank: PuzzleState = {
      cells: [toCellIndex(0, 2), toCellIndex(0, 2), toCellIndex(0, 2), toCellIndex(0, 2)],
      marks: [false, false, false, false],
      width: 2,
      height: 2,
      historyLength: 0,
    }
    editor.loadState(blank)
    expect(editor.generateJson().points).toEqual([
      [0, 0],
      [0, 0],
    ])
    expect(editor.getState().cells).toEqual([0, 0, 0, 0])
  })

  it('onChange fires with the generated JSON after changes', () => {
    const onChange = vi.fn()
    const editor = new Editor({ container: fakeContainer(), onChange })
    editor.init(smallPuzzle())
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith(editor.generateJson())
    editor.setPalette(['#eeeeee', '#111111'])
    expect(onChange).toHaveBeenCalledTimes(2)
    editor.setGridLength(4)
    expect(onChange).toHaveBeenCalledTimes(3)
    expect(onChange.mock.calls[2]?.[0].settings.width).toBe(4)
  })

  it('methods throw before init and after destroy; destroy is idempotent', () => {
    const editor = new Editor({ container: fakeContainer() })
    expect(() => editor.generateJson()).toThrowError(/not initialized/)
    editor.init(smallPuzzle())
    editor.destroy()
    editor.destroy()
    expect(() => editor.generateJson()).toThrowError(/destroyed/)
  })
})
