# DynamicPix

Javascript library to generate nonograms through a pixel editor and an interface to play them

> Migrating from v1? Read the
> [v1 to v2 migration guide](docs/migration-v1-to-v2.md) before
> upgrading: the puzzle JSON format is unchanged, but importing,
> construction, saved states, move payloads and several method
> results changed deliberately in 2.0.0.

## Responsive container (v2, in development)

The v2 board canvas follows its container through a
`ResizeObserver`: the nonogram fits the container width (never
below a minimum legible cell size of 12 CSS pixels — a grid that
does not fit keeps that size and scrolls), and the editor keeps
its natural 20px cell size, growing visibly as the grid is
resized. The library imposes no global CSS; wrap the container
you pass to `Nonogram`/`Editor` so an oversized board scrolls
inside the wrapper instead of overflowing your page:

```html
<div class="dynamicpix-wrapper">
  <div id="board"></div>
</div>
```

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

The same rules ship in `examples/style.css`.

## Examples (v2, in development)

Two simple responsive pages live in `examples/`: a playable
nonogram (`examples/nonogram.html`, loads the Mario fixture) and
a puzzle editor (`examples/editor.html`, exports JSON in the v1
format that the nonogram example can load). Run them with the
Vite dev server:

```bash
npm run dev
# then open /examples/nonogram.html or /examples/editor.html
```

They import the library source directly; the polished official
demo is part of the Phase 7 release work.

## Keyboard (v2, in development)

Both the nonogram and the editor work with the keyboard alone.
Tab to the board canvas (or click it), then:

| Key                       | Action                                     |
| ------------------------- | ------------------------------------------ |
| Arrow keys                | Move the cell focus                        |
| `Space` / `Enter` (hold)  | Paint, like holding the mouse button       |
| `X` (hold)                | Mark / unmark (game only)                  |
| `C` / `Shift+C`           | Next / previous paint color                |
| `Ctrl+Z` (`Cmd+Z`)        | Undo                                       |
| `Ctrl+Shift+Z` / `Ctrl+Y` | Redo                                       |

Holding `Space`/`Enter` or `X` behaves like holding the mouse
button: a preview follows the arrow keys as a straight segment
(backtracking shrinks it) and only releasing the key commits, as
one history entry. Losing focus mid-hold discards the preview.
The focused cell shows a ring, and the row/column highlight and
calculated values follow it like they follow the mouse. Keys only
act while focus is inside the instance container, so they never
conflict with host-page shortcuts; buttons inside the container
(palette, zoom, editor controls) keep their native keyboard
behavior.

## Files

On /dist you can find the files you need

| File                                                                                                  | Description         |
| ----------------------------------------------------------------------------------------------------- | ------------------- |
| [editor.js](/dist/editor.js)                                                                          | javascript es6 file |
| [editor-min.js](https://cdn.jsdelivr.net/gh/kazluBR/dynamicpix/dist/editor/1.0.0/editor-min.js)       | javascript minified |
| [nonogram.js](/dist/nonogram.js)                                                                      | javascript es6 file |
| [nonogram-min.js](https://cdn.jsdelivr.net/gh/kazluBR/dynamicpix/dist/nonogram/1.2.3/nonogram-min.js) | javascript minified |

## Editor

Try online on [CodePen](https://codepen.io/kazluBR/full/WNpvEJz).

![alt text](/docs/editor_view.png)

### Documentation

To use the default config of editor you need a div with name "editor" and then load the script as following:

```html
<div id="editor"></div>
<script src="editor.js"></script>
<script>
  const edt = new editor()
  edt.init()
</script>
```

You can configure this settings to customize your editor:

```javascript
const config = {
  size: int, // defaults to 20
  width: int, // defaults to 5
  height: int, // defaults to 5
  gridLength: int, // defaults to 5
  palette: list, // defaults to fixed palette with black and white colors
}
const edt = new editor(config)
```

| Method               | Description                                                                                         |
| -------------------- | --------------------------------------------------------------------------------------------------- |
| init(data)           | Initialize editor with the settings and optionally load the drawing when passing the data parameter |
| maximize(value)      | Increases the editor area                                                                           |
| minimize(value)      | Decreases the editor area                                                                           |
| undo()               | Undo the last modification                                                                          |
| redo()               | Redo the next modification                                                                          |
| setGridLength(value) | Sets the size of the editor grid                                                                    |
| setPalette(list)     | Sets the palette passing a list of colors in hexadecimal                                            |
| generateJson()       | Exports the drawing to json string format compatible with the game view                             |

### Controls

| Mouse         | Action                                                              |
| ------------- | ------------------------------------------------------------------- |
| Left Click    | Paint square with the selected color                                |
| Left Pressing | Paint the squares with the selected color while you hover over them |
| Left Release  | Stop painting squares                                               |
| Middle Click  | Switch color to paint (or you can select directly from the palette) |

## Nonogram

Try online on [CodePen](https://codepen.io/kazluBR/full/pJqrgY).

![alt text](/docs/nonogram_view.png)

### Documentation

To use the default config of nonogram you need a div with name "nonogram" and a input file to get the generate json data as following:

```html
<input type="file" onchange="loadJson(event)" />
<div id="nonogram"></div>
<script src="nonogram.js"></script>
<script>
  const nng = new nonogram()
  function loadJson(event) {
    let files = event.target.files
    if (files.length <= 0) {
      return false
    }
    let fr = new FileReader()
    fr.onload = function (e) {
      let data = JSON.parse(e.target.result)
      nng.init(data)
    }
    fr.readAsText(files.item(0))
  }
</script>
```

You can configure this settings to customize your nonogram:

```javascript
const config = {
  size: int, // defaults to 20
  showErrorsOnCheck: bool, // defaults to false
  showErrorsImmediately: bool, // defaults to false
  keepCorrectPaintedSquares: bool, // defaults to false
  finishCallback: () => {}, // defaults to alert('Puzzle Finished!')
}
const nng = new nonogram(config)
```

> In v2 (in development), `keepCorrectPaintedSquares` is renamed to
> `lockCorrectCells` and `showErrorsImmediately` to `showLiveErrors`;
> see `docs/migration-v1-to-v2.md` for these and the other
> configuration changes. The full README rewrite lands with the
> 2.0.0 documentation task.

| Method                | Description                                                                           |
| --------------------- | ------------------------------------------------------------------------------------- |
| init(data, saveState) | Initialize the nonogram with the json data passed and optionally load the saved state |
| maximize(value)       | Increases the editor area                                                             |
| minimize(value)       | Decreases the editor area                                                             |
| undo()                | Undo the last modification                                                            |
| redo()                | Redo the next modification                                                            |
| check()               | Checks for current errors in the puzzle                                               |
| solve()               | Reveals the solution of the puzzle                                                    |
| getState()            | Exports the current state to a string                                                 |
| loadState(state)      | Load the nonogram state through string                                                |
| makeMove(move)        | Makes move through Move Object                                                        |
| undoMove(move)        | Undo move through Move Object                                                         |
| freeze()              | Prevents play moves                                                                   |
| unfreeze()            | Releases play moves                                                                   |

### Controls

| Mouse          | Action                                                              |
| -------------- | ------------------------------------------------------------------- |
| Left Click     | Paint the square with the selected color                            |
| Left Pressing  | Paint the squares with the selected color while you hover over them |
| Left Release   | Stop painting squares                                               |
| Right Click    | Mark the square to indicate that it should not be painted           |
| Right Pressing | Mark the squares while you hover over them                          |
| Right Release  | Stop marking squares                                                |
| Middle Click   | Switch color to paint (or you can select directly from the palette) |

### Events

You can configure an event listener to show the moves made:

```javascript
document.addEventListener('receiveMove', (e) => {
  console.log(e.detail) // Move Object
})
```

Move Object:

```json
{
  "action": "str", // PAINT | MARK | UNMARK
  "color": "str", // Hex color
  "squares": [
    {
      "i": 0,
      "j": 0,
      "previousColor": "str" // Hex color
    }
  ]
}
```

## Change Logs

### Editor

- 1.0.0: First version - [javascript minified](https://cdn.jsdelivr.net/gh/kazluBR/dynamicpix/dist/editor/1.0.0/editor-min.js)

### Nonogram

- 1.0.0: First version - [javascript minified](https://cdn.jsdelivr.net/gh/kazluBR/dynamicpix/dist/nonogram/1.0.0/nonogram-min.js)

- 1.1.0: [Pull Request](https://github.com/kazluBR/dynamicpix/pull/28) - [javascript minified](https://cdn.jsdelivr.net/gh/kazluBR/dynamicpix/dist/nonogram/1.1.0/nonogram-min.js)

- 1.2.0: [Pull Request](https://github.com/kazluBR/dynamicpix/pull/29) - [javascript minified](https://cdn.jsdelivr.net/gh/kazluBR/dynamicpix/dist/nonogram/1.2.0/nonogram-min.js)

- 1.2.1: [Pull Request](https://github.com/kazluBR/dynamicpix/pull/30) - [javascript minified](https://cdn.jsdelivr.net/gh/kazluBR/dynamicpix/dist/nonogram/1.2.1/nonogram-min.js)

- 1.2.2: [Pull Request](https://github.com/kazluBR/dynamicpix/pull/31) - [javascript minified](https://cdn.jsdelivr.net/gh/kazluBR/dynamicpix/dist/nonogram/1.2.2/nonogram-min.js)

- 1.2.3: [Pull Request](https://github.com/kazluBR/dynamicpix/pull/32) - [javascript minified](https://cdn.jsdelivr.net/gh/kazluBR/dynamicpix/dist/nonogram/1.2.3/nonogram-min.js)
