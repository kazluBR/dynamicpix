// DynamicPix nonogram example (Task 6.4): a playable v2 board
// using the library source through the Vite dev server
// (`npm run dev`, then open /examples/nonogram.html).
import { Nonogram } from '../src/index.ts'
import mario from '../tests/fixtures/mario.json'

const status = document.getElementById('status')
const container = document.getElementById('board')

let puzzle = mario

const game = new Nonogram({
  container,
  onFinish: () => setStatus('Puzzle finished. Well done!'),
  onMove: (move) => console.log('receiveMove', move),
})

function setStatus(text) {
  status.textContent = text
}

function loadPuzzle(data, label) {
  puzzle = data
  game.init(puzzle)
  setStatus(`${label} loaded. Paint the cells to reveal the picture.`)
}

async function readJsonFile(input) {
  const file = input.files?.[0]
  if (!file) return null
  return JSON.parse(await file.text())
}

function download(filename, text) {
  const blob = new Blob([text], { type: 'application/json' })
  const link = document.createElement('a')
  link.download = filename
  link.href = URL.createObjectURL(blob)
  link.click()
  URL.revokeObjectURL(link.href)
}

document.getElementById('puzzle-file').addEventListener('change', async (event) => {
  try {
    const data = await readJsonFile(event.target)
    if (data) loadPuzzle(data, 'Puzzle')
  } catch {
    setStatus('Could not load that file. Select a valid puzzle JSON.')
  }
  event.target.value = ''
})

document.getElementById('state-file').addEventListener('change', async (event) => {
  try {
    const state = await readJsonFile(event.target)
    if (state) {
      game.loadState(state)
      setStatus('Saved state loaded.')
    }
  } catch {
    setStatus('Could not load that file. Select a valid saved state.')
  }
  event.target.value = ''
})

document.getElementById('undo').addEventListener('click', () => game.undo())
document.getElementById('redo').addEventListener('click', () => game.redo())
document.getElementById('restart').addEventListener('click', () => {
  game.init(puzzle)
  setStatus('Puzzle restarted.')
})
document.getElementById('solve').addEventListener('click', () => game.solve())
document.getElementById('check').addEventListener('click', () => {
  const report = game.check()
  if (report.result === 'valid') {
    setStatus('Check: the board is correct.')
  } else if (report.result === 'invalid') {
    setStatus(
      `Check: ${report.invalidRows.length} row(s) and ` +
        `${report.invalidColumns.length} column(s) do not match the clues.`,
    )
  } else {
    setStatus('Check: no mistakes so far, but the puzzle is not complete yet.')
  }
})
document.getElementById('save-state').addEventListener('click', () => {
  download('dynamicpix-state.json', JSON.stringify(game.getState(), null, 2))
  setStatus('State saved as dynamicpix-state.json.')
})

loadPuzzle(mario, 'Mario puzzle')
