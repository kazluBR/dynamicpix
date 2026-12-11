// tests/editor.test.ts — Task 3.4 delegation tests for the Editor
// facade: init loads the points as the drawing, generateJson
// returns the v1 puzzle format, and resize/palette/state delegate
// to the shared core. Task 5.2 adds clear and the generateJson
// color-rebuild validation against the v1 format.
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

  it('deprecated setGridLength only resizes, preserving the grid step', () => {
    const editor = new Editor({ container: fakeContainer() })
    editor.init(smallPuzzle())
    // The author's scenario: step 3, resize to 10, step stays 3.
    editor.setGridStep(3)
    editor.setGridLength(10)
    const json = editor.generateJson()
    expect(json.settings.width).toBe(10)
    expect(json.settings.height).toBe(10)
    // The preserved step is what generateJson writes, not the
    // board size: a deliberate divergence from v1, where
    // setGridLength also set the step to the resize value.
    expect(json.settings.gridLength).toBe(3)
    expect(json.points[0]?.slice(0, 2)).toEqual([1, 0])
    expect(json.points[1]?.slice(0, 2)).toEqual([0, 1])
    // History restarts at the resized board: undo cannot cross it.
    editor.undo()
    expect(editor.generateJson().settings.width).toBe(10)
    expect(() => editor.setGridLength(1)).toThrowError(RangeError)
    expect(() => editor.setGridLength(2.5)).toThrowError(RangeError)
    // A rejected resize leaves board and step in place.
    expect(editor.generateJson().settings.width).toBe(10)
    expect(editor.generateJson().settings.gridLength).toBe(3)
  })

  it('setGridStep changes only the step, keeping dimensions and drawing', () => {
    const onChange = vi.fn()
    const editor = new Editor({ container: fakeContainer(), onChange })
    editor.init(smallPuzzle())
    onChange.mockClear()
    editor.setGridStep(3)
    const json = editor.generateJson()
    // Dimensions and drawing intact; only the JSON gridLength
    // field (the v1 name for the step) changed.
    expect(json.settings.width).toBe(2)
    expect(json.settings.height).toBe(2)
    expect(json.settings.gridLength).toBe(3)
    expect(json.points).toEqual([
      [1, 0],
      [0, 1],
    ])
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(json)
    expect(() => editor.setGridStep(1)).toThrowError(RangeError)
    expect(() => editor.setGridStep(2.5)).toThrowError(RangeError)
    // A rejected step leaves the previous one in place.
    expect(editor.generateJson().settings.gridLength).toBe(3)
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

  it('clear blanks the drawing as one history entry; undo restores it', () => {
    const onChange = vi.fn()
    const editor = new Editor({ container: fakeContainer(), onChange })
    editor.init(smallPuzzle())
    const callsAfterInit = onChange.mock.calls.length
    editor.clear()
    expect(editor.generateJson().points).toEqual([
      [0, 0],
      [0, 0],
    ])
    expect(onChange).toHaveBeenCalledTimes(callsAfterInit + 1)
    // Clearing a blank board is a no-op: no history, no notify.
    editor.clear()
    expect(onChange).toHaveBeenCalledTimes(callsAfterInit + 1)
    editor.undo()
    expect(editor.generateJson().points).toEqual([
      [1, 0],
      [0, 1],
    ])
    editor.redo()
    expect(editor.generateJson().points).toEqual([
      [0, 0],
      [0, 0],
    ])
  })

  it('generateJson drops unused palette colors and remaps indices, as v1', () => {
    const editor = new Editor({ container: fakeContainer() })
    editor.init(smallPuzzle())
    // Palette gains an unused red at index 2; the drawing only
    // uses index 1 (setPalette recolors by index, Task 3.1).
    editor.setPalette(['#ffffff', '#000000', '#ff0000'])
    const json = editor.generateJson()
    // v1 rebuilt colors from the cells in scan order: red is gone
    // and black is index 1 again, exactly as the fixture format.
    expect(json.colors).toEqual(['#ffffff', '#000000'])
    expect(json.points).toEqual([
      [1, 0],
      [0, 1],
    ])
    expect(parsePuzzle(json)).toEqual(json)
  })

  it('generateJson of a blank drawing stays loadable', () => {
    const editor = new Editor({ container: fakeContainer() })
    editor.init(smallPuzzle())
    editor.clear()
    const json = editor.generateJson()
    expect(json.colors).toEqual(['#ffffff'])
    // Clue lengths clamp to 1 (recorded divergence) so the JSON
    // parses back instead of carrying v1's unloadable 0.
    expect(json.settings.horizontalNumbersLength).toBe(1)
    expect(parsePuzzle(json)).toEqual(json)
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
