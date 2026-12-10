// Package smoke test (Task 7.1): packs the library with `npm pack`
// (which builds via `prepack`), installs the tarball into a throwaway
// consumer project outside the repository, and imports it as ESM, as
// CJS, as a UMD global, and from a TypeScript consumer. Run with
// `npm run test:package`. No network: the tarball has no dependencies
// and TypeScript comes from this repository's devDependencies.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
const work = mkdtempSync(join(tmpdir(), 'dynamicpix-package-test-'))

function run(command, args, cwd) {
  return execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
}

const puzzle = {
  colors: ['#ffffff', '#000000'],
  settings: { width: 2, height: 2, gridLength: 5, horizontalNumbersLength: 1, verticalNumbersLength: 1 },
  points: [
    [1, 0],
    [0, 1],
  ],
  horizontalNumbers: [[{ number: 1, color: 1 }], [{ number: 1, color: 1 }]],
  verticalNumbers: [[{ number: 1, color: 1 }], [{ number: 1, color: 1 }]],
}

try {
  const packOutput = run('npm', ['pack', '--json', '--pack-destination', work], repoRoot)
  // The prepack build logs to stdout before the JSON report.
  const [{ filename, files }] = JSON.parse(packOutput.slice(packOutput.indexOf('[')))
  const tarball = join(work, filename)
  const packedPaths = files.map((file) => file.path)
  for (const expected of [
    'dist/dynamicpix.mjs',
    'dist/dynamicpix.cjs',
    'dist/dynamicpix.umd.js',
    'dist/index.d.ts',
    'package.json',
    'README.md',
    'LICENSE',
  ]) {
    if (!packedPaths.includes(expected)) throw new Error(`tarball is missing ${expected}`)
  }
  const leaked = packedPaths.filter(
    (path) => path.startsWith('src/') || path.startsWith('tests/') || path.startsWith('bench/'),
  )
  if (leaked.length > 0) throw new Error(`tarball leaks non-package files: ${leaked.join(', ')}`)

  const consumer = join(work, 'consumer')
  run('mkdir', ['-p', consumer], work)
  writeFileSync(join(consumer, 'package.json'), JSON.stringify({ name: 'consumer', private: true, version: '0.0.0' }))
  run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', tarball], consumer)

  const exercise = `
    const puzzle = ${JSON.stringify(puzzle)}
    const container = {}
    const game = new Nonogram({ container })
    game.init(puzzle)
    if (game.check().result !== 'incomplete') throw new Error('unexpected check() result')
    const editor = new Editor({ container })
    editor.init(puzzle)
    const json = editor.generateJson()
    if (json.settings.width !== 2 || json.points[0][0] !== 1) throw new Error('unexpected generateJson() output')
    const restored = parseState('1,0,;0,0,;', 2, 2, 2)
    if (serializeState(restored) !== '1,0,;0,0,;') throw new Error('v1 state string did not round-trip')
    if (toCellIndex(1, 2) !== 1) throw new Error('toCellIndex did not validate the index')
    console.log('consumer ok')
  `
  writeFileSync(join(consumer, 'consumer.mjs'), `import { Editor, Nonogram, parseState, serializeState, toCellIndex } from 'dynamicpix'\n${exercise}`)
  writeFileSync(join(consumer, 'consumer.cjs'), `const { Editor, Nonogram, parseState, serializeState, toCellIndex } = require('dynamicpix')\n${exercise}`)
  run('node', ['consumer.mjs'], consumer)
  run('node', ['consumer.cjs'], consumer)

  const umd = readFileSync(join(consumer, 'node_modules/dynamicpix/dist/dynamicpix.umd.js'), 'utf8')
  const sandbox = { console }
  sandbox.self = sandbox
  sandbox.globalThis = sandbox
  vm.runInNewContext(umd, sandbox)
  if (typeof sandbox.DynamicPix?.Nonogram !== 'function' || typeof sandbox.DynamicPix?.Editor !== 'function') {
    throw new Error('UMD bundle does not expose the DynamicPix global')
  }
  if (typeof sandbox.DynamicPix.parseState !== 'function' || typeof sandbox.DynamicPix.serializeState !== 'function') {
    throw new Error('UMD bundle does not expose the v1 saved-state pair')
  }
  // Task 7.2 decision: no lowercase legacy shim globals.
  if ('nonogram' in sandbox || 'editor' in sandbox) {
    throw new Error('UMD bundle must not install lowercase legacy globals')
  }

  writeFileSync(
    join(consumer, 'consumer.ts'),
    [
      "import { Editor, Nonogram, parseState, serializeState, toCellIndex } from 'dynamicpix'",
      "import type { Move, NonogramOptions, PuzzleJson, PuzzleState } from 'dynamicpix'",
      '',
      'const options: NonogramOptions = { container: document.createElement(\'div\') }',
      'const game = new Nonogram(options)',
      'const editor = new Editor({ container: options.container })',
      'const json: PuzzleJson = editor.generateJson()',
      'const state: PuzzleState = game.getState()',
      'const move: Move = { action: \'PAINT\', color: toCellIndex(1, 2), squares: [{ i: 0, j: 0, previousColor: toCellIndex(0, 2) }] }',
      'const restored: PuzzleState = parseState(serializeState(state), state.width, state.height, 2)',
      'void restored',
      'void json',
      'void state',
      'void move',
      '',
    ].join('\n'),
  )
  run(
    join(repoRoot, 'node_modules/.bin/tsc'),
    ['--noEmit', '--strict', '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext', '--lib', 'ES2022,DOM', 'consumer.ts'],
    consumer,
  )

  console.log(`package ok: ${filename} (${packedPaths.length} files)`)
} finally {
  rmSync(work, { recursive: true, force: true })
}
