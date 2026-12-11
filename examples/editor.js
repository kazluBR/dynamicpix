// DynamicPix editor example (Task 6.4): draw a puzzle and export
// it as JSON in the v1 format, using the library source through
// the Vite dev server (`npm run dev`, then open
// /examples/editor.html). The exported file loads in the nonogram
// example.
import { Editor } from '../src/index.ts'

const PALETTES = [
  [
    '#ffffff',
    '#8e3179',
    '#ca3435',
    '#ff91a4',
    '#fcd667',
    '#93dfb8',
    '#b5b35c',
    '#02a4d3',
    '#00468c',
  ],
  ['#fff394', '#00083d', '#680067', '#930440', '#be0707', '#e16710', '#ffb821'],
  ['#f5efeb', '#d3473d', '#f6ad0f', '#86bcd1', '#316a96', '#2e243f'],
  ['#f7e7c6', '#331e50', '#a63725', '#d68e49'],
]

const status = document.getElementById('status')
const container = document.getElementById('editor')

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
  container,
  onChange: (json) =>
    setStatus(
      `Drawing ${json.settings.width} x ${json.settings.height}. ` +
        'Export JSON when it is ready to play.',
    ),
})

function setStatus(text) {
  status.textContent = text
}

editor.init(blankPuzzle(10, PALETTES[0]))

document.getElementById('puzzle-file').addEventListener('change', async (event) => {
  const file = event.target.files?.[0]
  if (file) {
    try {
      editor.init(JSON.parse(await file.text()))
      setStatus('Puzzle loaded into the editor.')
    } catch {
      setStatus('Could not load that file. Select a valid puzzle JSON.')
    }
  }
  event.target.value = ''
})

// The library ships no clear button (its label would be imposed
// on hosts); the page wires its own to editor.clear().
document.getElementById('clear').addEventListener('click', () => editor.clear())
document.getElementById('undo').addEventListener('click', () => editor.undo())
document.getElementById('redo').addEventListener('click', () => editor.redo())

document.getElementById('palette').addEventListener('change', (event) => {
  editor.setPalette(PALETTES[Number(event.target.value)])
})

for (const radio of document.querySelectorAll('input[name="grid-step"]')) {
  radio.addEventListener('change', () => editor.setGridStep(Number(radio.value)))
}

document.getElementById('export-json').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(editor.generateJson(), null, 2)], {
    type: 'application/json',
  })
  const link = document.createElement('a')
  link.download = 'puzzle.json'
  link.href = URL.createObjectURL(blob)
  link.click()
  URL.revokeObjectURL(link.href)
  setStatus('Exported puzzle.json. Load it in the nonogram example to play it.')
})
