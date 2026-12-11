// tests/bench/bench.test.ts — smoke test of the benchmark harness (Task 2.1).
//
// The harness must run one small scenario end to end and report every
// metric as a finite number. It also pins the determinism contract:
// the same seed always generates the same puzzle, and every generated
// puzzle is a valid PuzzleJson.

import { describe, expect, it } from 'vitest'
import { createDriver, ModelDriver, runBenchmark, runScenario } from '../../bench/bench.js'
import { generatePuzzle, getScenario, listScenarioNames } from '../../bench/puzzles.js'
import { isPuzzleJson } from '../../src/core/parse.js'

describe('benchmark puzzle generator', () => {
  it('generates the same puzzle for the same seed', () => {
    expect(generatePuzzle(20, 20, 20260201)).toEqual(generatePuzzle(20, 20, 20260201))
  })

  it('generates different puzzles for different seeds', () => {
    expect(generatePuzzle(20, 20, 20260201).points).not.toEqual(
      generatePuzzle(20, 20, 20260202).points,
    )
  })

  it('generates puzzles that are valid PuzzleJson', () => {
    for (const name of listScenarioNames()) {
      const scenario = getScenario(name)
      expect(isPuzzleJson(generatePuzzle(scenario.width, scenario.height, scenario.seed))).toBe(
        true,
      )
    }
  })

  it('rejects unknown scenario names', () => {
    expect(() => getScenario('nope')).toThrow(RangeError)
  })
})

describe('benchmark harness', () => {
  it('runs the 20 scenario and reports finite metrics', () => {
    const metrics = runScenario(createDriver('model'), getScenario('20'))
    expect(metrics.scenario).toBe('20')
    expect(metrics.driver).toBe('model')
    expect(metrics.width).toBe(20)
    expect(metrics.height).toBe(20)
    for (const value of [
      metrics.mountMs,
      metrics.moveMs,
      metrics.dragFps,
      metrics.resizeMs,
      metrics.undoMemoryBytes,
    ]) {
      expect(Number.isFinite(value)).toBe(true)
      expect(value).toBeGreaterThanOrEqual(0)
    }
    expect(metrics.dragFps).toBeGreaterThan(0)
    expect(metrics.domNodes).toBe(0)
    expect(metrics.undoMoves).toBe(100)
    // Deterministic payload: 100 stored states x 400 cells x 2 bytes
    // (1 byte per cell color + 1 byte per mark).
    expect(metrics.undoMemoryBytes).toBe(100 * 20 * 20 * 2)
  })

  it('runs a benchmark over one scenario', () => {
    const result = runBenchmark(createDriver('model'), [getScenario('20')])
    expect(result.driver).toBe('model')
    expect(result.scenarios).toHaveLength(1)
    expect(result.scenarios[0]?.scenario).toBe('20')
  })

  it('derives the cell size on mount and resize', () => {
    const driver = new ModelDriver()
    const puzzle = generatePuzzle(20, 20, 20260201)
    driver.mount(puzzle)
    expect(driver.getCellSizePx()).toBe(puzzle.settings.gridLength)
    driver.resize(800, 600)
    expect(driver.getCellSizePx()).toBe(30)
    driver.destroy()
  })

  it('rejects unknown drivers', () => {
    expect(() => createDriver('svg')).toThrow(RangeError)
  })
})
