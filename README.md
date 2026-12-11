# DynamicPix

DynamicPix is a JavaScript/TypeScript library to create and play
nonograms (picture logic puzzles) in the browser. It ships two
embeddable components:

- **`Nonogram`** — a playable board with colored clues, marks,
  validation, undo/redo, zoom and move events for relaying games
  between players.
- **`Editor`** — a pixel editor that draws a puzzle and exports it
  as JSON in the same format the game loads.

Version 2 is a ground-up rewrite of the v1 SVG implementation:
boards render on a single Canvas element per instance, instances
are fully isolated from each other (no global IDs or document-wide
handlers), and the package ships ESM, CommonJS and UMD builds with
TypeScript types. The puzzle JSON format is unchanged from v1.

| Playable nonogram | Puzzle editor |
| --- | --- |
| ![DynamicPix nonogram example](docs/nonogram_view.png) | ![DynamicPix editor example](docs/editor_view.png) |

## Installation

```bash
npm install dynamicpix
```

Or load the UMD build from a CDN with a plain `<script>` tag — it
exposes a `DynamicPix` global with `Nonogram` and `Editor`:

```html
<script src="https://cdn.jsdelivr.net/npm/dynamicpix/dist/dynamicpix.umd.js"></script>
```

## Quick start: play a puzzle

Give the game a container element and puzzle data. This is a
complete, playable 5×5 puzzle:

```html
<div class="dynamicpix-wrapper">
  <div id="board"></div>
</div>
```

```js
import { Nonogram } from 'dynamicpix'

const puzzle = {
  colors: ['#ffffff', '#000000'],
  settings: {
    width: 5,
    height: 5,
    gridLength: 5,
    horizontalNumbersLength: 1,
    verticalNumbersLength: 1,
  },
  points: [
    [0, 0, 1, 0, 0],
    [0, 1, 1, 1, 0],
    [1, 1, 1, 1, 1],
    [0, 1, 1, 1, 0],
    [0, 0, 1, 0, 0],
  ],
  horizontalNumbers: [
    [{ number: 1, color: 1 }],
    [{ number: 3, color: 1 }],
    [{ number: 5, color: 1 }],
    [{ number: 3, color: 1 }],
    [{ number: 1, color: 1 }],
  ],
  verticalNumbers: [
    [{ number: 1, color: 1 }],
    [{ number: 3, color: 1 }],
    [{ number: 5, color: 1 }],
    [{ number: 3, color: 1 }],
    [{ number: 1, color: 1 }],
  ],
}

const game = new Nonogram({
  container: document.getElementById('board'),
  onFinish: () => console.log('Puzzle finished!'),
})
game.init(puzzle)
```

Paint with the mouse or touch, mark cells that must stay empty
with the right button (or a long press), and switch colors with
the palette buttons, the middle button or the `C` key. In real
projects the puzzle usually comes from a JSON file produced by
the editor — see [Puzzle JSON format](#puzzle-json-format).

With the CDN build the same code works without a bundler:

```html
<div class="dynamicpix-wrapper">
  <div id="board"></div>
</div>
<script src="https://cdn.jsdelivr.net/npm/dynamicpix/dist/dynamicpix.umd.js"></script>
<script>
  const game = new DynamicPix.Nonogram({
    container: document.getElementById('board'),
    onFinish: () => console.log('Puzzle finished!'),
  })
  game.init(puzzle) // puzzle data as above
</script>
```

## Quick start: create a puzzle

The editor starts from puzzle data too — pass a blank puzzle to
draw from scratch, then export with `generateJson()`:

```html
<div class="dynamicpix-wrapper">
  <div id="editor"></div>
</div>
```

```js
import { Editor } from 'dynamicpix'

function blankPuzzle(size, colors) {
  return {
    colors,
    settings: {
      width: size,
      height: size,
      gridLength: 5,
      horizontalNumbersLength: 1,
      verticalNumbersLength: 1,
    },
    points: Array.from({ length: size }, () => new Array(size).fill(0)),
    horizontalNumbers: Array.from({ length: size }, () => []),
    verticalNumbers: Array.from({ length: size }, () => []),
  }
}

const editor = new Editor({
  container: document.getElementById('editor'),
  onChange: (json) => console.log('drawing changed', json.settings),
})
editor.init(blankPuzzle(10, ['#ffffff', '#000000', '#ca3435', '#00468c']))

// When the drawing is ready, export it. The result loads directly
// into Nonogram.init() and can be saved as a .json file.
const puzzleJson = editor.generateJson()
```

The editor includes palette buttons and size arrows around the
board (width, height or both, stepping by the grid step, from 3
up to 125×50). There is no built-in clear button — wire your own
control to `editor.clear()`, with your own label. `generateJson()`
drops palette colors
the drawing does not use and remaps the indices, recomputing the
clues from the drawing.

## Responsive container

The library imposes no global CSS. Wrap the container you pass to
`Nonogram`/`Editor` so an oversized board scrolls inside the
wrapper instead of overflowing your page:

```css
.dynamicpix-wrapper {
  width: 100%;
  max-width: 100%;
  overflow: auto;
}

.dynamicpix-wrapper canvas {
  display: block;
  max-width: none;
}
```

The nonogram canvas follows its container through a
`ResizeObserver` and fits the container width, never below a
minimum legible cell size of 12 CSS pixels — a grid that does not
fit at that size keeps it and scrolls inside the wrapper. The
editor keeps its natural 20px cell size, growing visibly as the
grid is resized. Both compose with `devicePixelRatio`, so boards
stay sharp on high-density displays and when a window moves
between monitors.

## Controls

| Input | Action |
| --- | --- |
| Left button / touch / pen | Paint; drag to paint a straight segment (preview commits on release) |
| Right button, `Ctrl`/`Cmd` + click, long press | Mark / unmark a cell as empty (game only) |
| Middle button, palette buttons, `C` / `Shift+C` | Switch the selected color |
| Arrow keys | Move the cell focus |
| Hold `Space` / `Enter` | Paint like holding the mouse button; release commits |
| Hold `X` | Mark / unmark like the right button (game only) |
| `Ctrl+Z` (`Cmd+Z`) | Undo |
| `Ctrl+Shift+Z` / `Ctrl+Y` | Redo |

Both boards work with the keyboard alone: tab to the board, move
with the arrows and hold `Space`/`Enter` or `X` while extending
the segment with the arrows — backtracking shrinks the preview
and only releasing the key commits, as one history entry. The
focused cell shows a ring, and the row/column highlight and
calculated run-length values follow it like they follow the
mouse. Keys only act while focus is inside the instance
container, so they never conflict with host-page shortcuts, and
the buttons inside the container (palette, zoom, editor controls)
keep their native keyboard behavior.

## API

### `new Nonogram(options)`

| Option | Type | Description |
| --- | --- | --- |
| `container` | `HTMLElement` (required) | Element the board renders into. Any element works; there are no fixed IDs. |
| `onFinish` | `() => void` | Called once each time the board transitions into the solved state. There is no default `alert`. |
| `onMove` | `(move: Move) => void` | Called with every locally originated move (see [Move events](#move-events)). |
| `showLiveErrors` | `boolean`, default `false` | Cross wrongly painted cells as soon as they are painted. |
| `lockCorrectCells` | `boolean`, default `false` | Lock cells painted with their solution color against local pointer/keyboard input: they cannot be erased, repainted or marked, and a drag segment skips them. Undo/redo, `solve()`, `loadState()` and remote `makeMove()` still change locked cells. Blank cells are never locked. |
| `maxHistory` | `number`, default `100` | Maximum undo history entries kept. |
| `cursor` | `string \| (selectedColor: string) => string` | Custom CSS cursor over the board. Defaults to a pencil filled with the selected color. |

### Nonogram methods

| Method | Description |
| --- | --- |
| `init(data, saveState?)` | Start a game from puzzle JSON; the board starts empty (`points` is the solution). An optional saved state restores a game in progress. Invalid data throws a typed `PuzzleParseError` with a `code`. |
| `check()` | Validate the board; returns `{ result, invalidRows, invalidColumns }` where `result` is `'valid'`, `'invalid'` or `'incomplete'`. |
| `solve()` | Paint every cell with its solution color (recorded in history, so undo brings the game back). |
| `undo()` / `redo()` | Walk the bounded history. One drag or key-hold is one entry. |
| `getState()` | Current state as a `PuzzleState` object (`cells`, `marks`, `width`, `height`, `historyLength`). |
| `loadState(state)` | Restore a state object from `getState()`. |
| `makeMove(move)` | Apply a move received from elsewhere (see [Move events](#move-events)). Never re-emits it. |
| `undoMove(move)` | Revert a move previously applied with `makeMove()`. Never re-emits it. |
| `freeze()` / `unfreeze()` | Block / release local play input. |
| `setZoom(factor)` / `getZoom()` | Scale the board. `1` is the base size (container fit, or the natural 20px cell); the factor is clamped to `[0.05, 8]` and non-positive or non-finite factors throw `RangeError`. Zoom buttons are rendered next to the board. |
| `maximize(value)` / `minimize(value)` | Deprecated v1 wrappers over `setZoom`; prefer `setZoom`. |
| `destroy()` | Release input, palette, zoom controls and renderer. The instance cannot be reused. |

Calling methods before `init()` or after `destroy()` throws
instead of failing silently.

### `new Editor(options)`

| Option | Type | Description |
| --- | --- | --- |
| `container` | `HTMLElement` (required) | Element the editor renders into. |
| `onChange` | `(json: PuzzleJson) => void` | Called with the generated puzzle JSON after every change to the drawing. |
| `maxHistory` | `number`, default `100` | Maximum undo history entries kept. |
| `cursor` | `string \| (selectedColor: string) => string` | Custom CSS cursor; defaults to the pencil. |

### Editor methods

| Method | Description |
| --- | --- |
| `init(data, saveState?)` | Load puzzle data as the current drawing (pass a blank puzzle to start from scratch). |
| `generateJson()` | Export the drawing as a `PuzzleJson` object, ready for `Nonogram.init()` or `JSON.stringify`. |
| `setPalette(colors)` | Replace the palette (hex strings; index 0 is the background). Cells keep their indices, so the drawing recolors by index. |
| `setGridStep(value)` | Set the size-arrow step and thick-line interval, without resizing the board or the drawing. Must be an integer greater than 1. |
| `setGridLength(value)` | Deprecated: resizes the board to `value` × `value`, preserving the drawing overlap and the current grid step. |
| `clear()` | Erase the drawing back to the background color (one history entry; clearing a blank board is a no-op). Wire it to your own button — the library ships none, so no label is imposed on your page. |
| `undo()` / `redo()` | Walk the bounded history. Resizing the board restarts the history. |
| `getState()` / `loadState(state)` | Capture / restore the drawing state object. |
| `destroy()` | Release input, controls and renderer. The instance cannot be reused. |

### Move events

Every locally originated move is reported twice, with the same
payload: through the `onMove` option and as a `receiveMove`
`CustomEvent` dispatched on the instance container. That is the
building block for multiplayer or spectating: relay the move to
another instance and apply it with `makeMove()` — applied moves
are never re-emitted, so two instances can relay to each other
without an echo loop.

```js
const game = new Nonogram({
  container: document.getElementById('board'),
  onMove: (move) => sendToOtherPlayer(move),
})
game.init(puzzle)

// Or listen for the DOM event on the container:
document.getElementById('board').addEventListener('receiveMove', (event) => {
  console.log(event.detail)
})

// On the receiving side:
otherGame.makeMove(move)
```

A move looks like this — colors are indices into the puzzle
`colors` array, and `previousColor` is always present:

```json
{
  "action": "PAINT",
  "color": 1,
  "squares": [{ "i": 2, "j": 0, "previousColor": 0 }]
}
```

`action` is `'PAINT'`, `'MARK'` or `'UNMARK'`; `i` is the column
and `j` is the row. To build a move yourself with correct types,
use the exported `toCellIndex(value, colorCount)` helper for the
color fields.

### Saving and restoring state

`getState()` returns a plain object you can store as JSON:

```js
localStorage.setItem('dynamicpix-state', JSON.stringify(game.getState()))

const saved = JSON.parse(localStorage.getItem('dynamicpix-state'))
if (saved) game.loadState(saved)
```

States saved by v1 (the old `getState()` string) keep working
through the exported `parseState` / `serializeState` pair, which
reads and writes that exact string format:

```js
import { parseState, serializeState } from 'dynamicpix'

// parseState needs the puzzle dimensions and palette size:
game.loadState(
  parseState(v1SavedString, puzzle.settings.width, puzzle.settings.height, puzzle.colors.length),
)
const asV1String = serializeState(game.getState())
```

The v1 string records only cell colors, so marks are lost in
that form; the object form preserves them.

### TypeScript

Types ship with the package. The public surface is the two
facades, the state helpers and the consumer types:

```ts
import { Nonogram, Editor, parseState, serializeState, toCellIndex } from 'dynamicpix'
import type {
  Move,
  NonogramOptions,
  EditorOptions,
  PuzzleJson,
  PuzzleState,
  ValidationReport,
} from 'dynamicpix'
```

## Puzzle JSON format

The format is unchanged from v1, so existing puzzle files load
as they are:

```json
{
  "colors": ["#ffffff", "#000000"],
  "settings": {
    "width": 5,
    "height": 1,
    "gridLength": 5,
    "horizontalNumbersLength": 1,
    "verticalNumbersLength": 1
  },
  "points": [[0, 0, 1, 0, 0]],
  "horizontalNumbers": [[{ "number": 1, "color": 1 }]],
  "verticalNumbers": [[], [], [{ "number": 1, "color": 1 }], [], []]
}
```

| Field | Meaning |
| --- | --- |
| `colors` | Palette of CSS color strings. Index 0 is the background/empty color; every other index is paintable. |
| `settings.width` / `settings.height` | Board size in cells. |
| `settings.gridLength` | Grid step: thick lines are drawn every `gridLength` cells, and the editor size arrows step by it. |
| `settings.horizontalNumbersLength` | Maximum number of clues in any row; reserves the clue area on the left. |
| `settings.verticalNumbersLength` | Maximum number of clues in any column; reserves the clue area on top. |
| `points` | The solution (in the editor, the drawing): `height` rows of `width` color indices. |
| `horizontalNumbers` | One array per row of clues, each `{ number, color }`: a run of `number` consecutive cells of that color index. Rows without painted cells have an empty array. |
| `verticalNumbers` | Same, one array per column. |

You rarely write this by hand: draw in the editor and export with
`generateJson()`, which computes the clues and the reserved clue
lengths for you. Malformed data is rejected by `init()` with a
typed `PuzzleParseError` (`code` is one of `INVALID_COLORS`,
`INVALID_SETTINGS`, `INVALID_POINTS`, `DIMENSION_MISMATCH`,
`INVALID_STATE`) instead of failing cryptically.

## Examples

Two simple responsive pages live in [`examples/`](examples/): a
playable nonogram (loads a Mario puzzle, can load puzzle/state
files, check, restart, show the solution and save state) and the
editor (blank 10×10, four palettes, export JSON that the nonogram
example can load). From a clone of this repository:

```bash
npm ci
npm run dev
# then open /examples/nonogram.html or /examples/editor.html
```

They import the library source through the Vite dev server, so
they always exercise the current code.

## Migrating from v1

The puzzle JSON format is unchanged, but importing, construction,
saved states, move payloads and several method results changed
deliberately in 2.0.0. Read the
[v1 to v2 migration guide](docs/migration-v1-to-v2.md) before
upgrading — it covers every break with before/after examples,
including the renamed options (`showErrorsImmediately` →
`showLiveErrors`, `keepCorrectPaintedSquares` →
`lockCorrectCells`) and the script-tag path through the UMD
`DynamicPix` global.

## Accessibility

2.0.0 includes full keyboard play and editing, a visible cell
focus ring, real HTML buttons for palette/zoom/editor controls,
and clue numbers and validated lines adjusted for readable
contrast over any palette color. A screen-reader (ARIA) layer was
built and tested during development but removed before release
because its announcements were too verbose to be genuinely
usable; whether it is implemented in a future version is
undecided, with no committed release. The decision and its
history are recorded in
[ADR-001](docs/adr/001-canvas-2d.md).

## Development

```bash
npm ci
npm test          # unit tests (Vitest)
npm run test:e2e  # browser tests (Playwright)
npm run build     # ESM + CJS + UMD + types into dist/
npm run lint
```

Node 24 is required for development (see `.nvmrc`); the published
package itself has no runtime dependencies.

## License

[MIT](LICENSE) © Lucas Rollemberg
