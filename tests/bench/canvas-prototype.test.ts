// tests/bench/canvas-prototype.test.ts — tests for the Canvas prototype runner (Task 2.3).
//
// The prototype itself needs a real Chrome, so these tests cover what
// runs in Node without a browser: the CLI parsing, the result
// validation and the recorded results file. The full run — the
// prototype over all 4 scenarios in Chrome — is the acceptance check
// of the task (`npm run bench:canvas`) and is recorded in
// `bench/results/canvas-prototype.json` and in ADR-001.
//
// The prototype is disposable and is not covered by production tests
// (spec Task 2.3); these tests cover the harness around it, not the
// drawing code.

import { describe, expect, it } from 'vitest'
import type { BenchmarkResult, ScenarioMetrics } from '../../bench/bench.js'
import {
  assertFiniteResult,
  isBrowserDriverName,
  listBrowserDriverNames,
  parseBrowserArgs,
} from '../../bench/browser-bench.js'
import canvasResultsRaw from '../../bench/results/canvas-prototype.json?raw'

function validCanvasMetrics(overrides: Partial<ScenarioMetrics> = {}): ScenarioMetrics {
  return {
    scenario: '20',
    driver: 'canvas',
    width: 20,
    height: 20,
    mountMs: 1.5,
    moveMs: 0.01,
    dragFps: 600,
    resizeMs: 0.5,
    domNodes: 1,
    undoMemoryBytes: 80000,
    undoMoves: 100,
    ...overrides,
  }
}

function validCanvasResult(overrides: Partial<ScenarioMetrics> = {}): BenchmarkResult {
  return { driver: 'canvas', scenarios: [validCanvasMetrics(overrides)] }
}

/** Whether `value` is a plain record (narrows `unknown` without `any`). */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** A finite number field of a record, or a thrown RangeError. */
function finiteField(record: Record<string, unknown>, key: string): number {
  const value: unknown = record[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RangeError(`Expected a finite number at ${key}.`)
  }
  return value
}

/** A string field of a record, or a thrown RangeError. */
function stringField(record: Record<string, unknown>, key: string): string {
  const value: unknown = record[key]
  if (typeof value !== 'string') {
    throw new RangeError(`Expected a string at ${key}.`)
  }
  return value
}

describe('browser benchmark CLI (canvas driver)', () => {
  it('defaults to all scenarios and the v1 driver', () => {
    expect(parseBrowserArgs([])).toEqual({ scenario: 'all', json: false, driver: 'v1' })
  })

  it('parses the canvas driver flag', () => {
    expect(parseBrowserArgs(['--driver', 'canvas'])).toEqual({
      scenario: 'all',
      json: false,
      driver: 'canvas',
    })
  })

  it('parses scenario, driver and json flags together', () => {
    expect(parseBrowserArgs(['--scenario', '50', '--driver', 'canvas', '--json'])).toEqual({
      scenario: '50',
      json: true,
      driver: 'canvas',
    })
  })
})

describe('browser driver names (canvas)', () => {
  it('lists v1 and canvas', () => {
    expect(listBrowserDriverNames()).toEqual(['v1', 'canvas', 'canvas-v2'])
    expect(isBrowserDriverName('canvas')).toBe(true)
    expect(isBrowserDriverName('v1')).toBe(true)
  })
})

describe('result validation (canvas)', () => {
  it('accepts finite, non-negative canvas metrics', () => {
    expect(() => assertFiniteResult(validCanvasResult())).not.toThrow()
  })

  it('rejects a NaN dragFps for the canvas driver', () => {
    expect(() => assertFiniteResult(validCanvasResult({ dragFps: Number.NaN }))).toThrow(RangeError)
  })
})

describe('recorded Canvas prototype results', () => {
  it('records the 4 scenarios with 1 DOM node and exact undo memory', () => {
    const parsed: unknown = JSON.parse(canvasResultsRaw)
    if (!isRecord(parsed)) {
      throw new Error('canvas-prototype.json is not an object.')
    }
    expect(stringField(parsed, 'driver')).toBe('canvas')
    const scenarios: unknown = parsed.scenarios
    expect(Array.isArray(scenarios)).toBe(true)
    if (!Array.isArray(scenarios)) {
      throw new Error('canvas-prototype.json has no scenarios array.')
    }
    expect(scenarios).toHaveLength(4)
    for (const metrics of scenarios) {
      if (!isRecord(metrics)) {
        throw new Error('Scenario entry is not an object.')
      }
      expect(stringField(metrics, 'driver')).toBe('canvas')
      const width = finiteField(metrics, 'width')
      const height = finiteField(metrics, 'height')
      expect(finiteField(metrics, 'mountMs')).toBeGreaterThanOrEqual(0)
      expect(finiteField(metrics, 'moveMs')).toBeGreaterThanOrEqual(0)
      expect(finiteField(metrics, 'dragFps')).toBeGreaterThan(0)
      expect(finiteField(metrics, 'resizeMs')).toBeGreaterThanOrEqual(0)
      expect(finiteField(metrics, 'domNodes')).toBe(1)
      expect(finiteField(metrics, 'undoMemoryBytes')).toBe(100 * width * height * 2)
      expect(finiteField(metrics, 'undoMoves')).toBe(100)
    }
    const resizeRebuild: unknown = parsed.resizeRebuild
    expect(Array.isArray(resizeRebuild)).toBe(true)
    if (!Array.isArray(resizeRebuild)) {
      throw new Error('canvas-prototype.json has no resizeRebuild array.')
    }
    expect(resizeRebuild).toHaveLength(4)
    for (const entry of resizeRebuild) {
      if (!isRecord(entry)) {
        throw new Error('resizeRebuild entry is not an object.')
      }
      expect(finiteField(entry, 'ms')).toBeGreaterThanOrEqual(0)
    }
  })
})
