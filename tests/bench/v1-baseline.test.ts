// tests/bench/v1-baseline.test.ts — tests for the browser benchmark runner (Task 2.2).
//
// The runner itself needs a real Chrome, so these tests cover what
// runs in Node without a browser: the CLI parsing, the Chrome
// resolution and the result validation. The full run — the harness
// over all 4 scenarios in Chrome — is the acceptance check of the
// task (`npm run bench:v1`) and is recorded in
// `bench/results/v1-baseline.json` and in ADR-001.

import { describe, expect, it } from 'vitest'
import type { BenchmarkResult, ScenarioMetrics } from '../../bench/bench.js'
import {
  assertFiniteResult,
  isBrowserDriverName,
  listBrowserDriverNames,
  parseBrowserArgs,
  resolveChromePath,
} from '../../bench/browser-bench.js'

function validMetrics(overrides: Partial<ScenarioMetrics> = {}): ScenarioMetrics {
  return {
    scenario: '20',
    driver: 'v1',
    width: 20,
    height: 20,
    mountMs: 1.5,
    moveMs: 0.01,
    dragFps: 60,
    resizeMs: 0.5,
    domNodes: 1234,
    undoMemoryBytes: 80000,
    undoMoves: 100,
    ...overrides,
  }
}

function validResult(overrides: Partial<ScenarioMetrics> = {}): BenchmarkResult {
  return { driver: 'v1', scenarios: [validMetrics(overrides)] }
}

describe('browser benchmark CLI', () => {
  it('defaults to all scenarios and the v1 driver', () => {
    expect(parseBrowserArgs([])).toEqual({ scenario: 'all', json: false, driver: 'v1' })
  })

  it('parses scenario, driver and json flags', () => {
    expect(parseBrowserArgs(['--scenario', 'editor-max', '--driver', 'v1', '--json'])).toEqual({
      scenario: 'editor-max',
      json: true,
      driver: 'v1',
    })
  })

  it('rejects unknown flags', () => {
    expect(() => parseBrowserArgs(['--bogus'])).toThrow(RangeError)
  })

  it('rejects a flag without a value', () => {
    expect(() => parseBrowserArgs(['--scenario'])).toThrow(RangeError)
  })
})

describe('browser driver names', () => {
  it('knows the v1 driver', () => {
    expect(listBrowserDriverNames()).toEqual(['v1', 'canvas', 'canvas-v2'])
    expect(isBrowserDriverName('v1')).toBe(true)
  })

  it('knows the canvas driver (Task 2.3)', () => {
    expect(isBrowserDriverName('canvas')).toBe(true)
  })
})

describe('Chrome resolution', () => {
  it('prefers DYNAMICPIX_CHROME_PATH', () => {
    expect(resolveChromePath({ DYNAMICPIX_CHROME_PATH: '/opt/chrome', HOME: '' })).toBe(
      '/opt/chrome',
    )
  })

  it('throws a clear error when no Chrome is installed', () => {
    expect(() => resolveChromePath({ HOME: '/nonexistent-home-2-2' })).toThrow(
      /Chrome for Testing not found/,
    )
    expect(() => resolveChromePath({ HOME: '/nonexistent-home-2-2' })).toThrow(
      /@puppeteer\/browsers install chrome@stable/,
    )
  })

  it('throws a clear error when HOME is missing', () => {
    expect(() => resolveChromePath({})).toThrow(/Chrome for Testing not found/)
  })
})

describe('result validation', () => {
  it('accepts finite, non-negative metrics', () => {
    expect(() => assertFiniteResult(validResult())).not.toThrow()
  })

  it('rejects a NaN metric', () => {
    expect(() => assertFiniteResult(validResult({ mountMs: Number.NaN }))).toThrow(RangeError)
  })

  it('rejects an infinite metric', () => {
    expect(() => assertFiniteResult(validResult({ dragFps: Number.POSITIVE_INFINITY }))).toThrow(
      RangeError,
    )
  })

  it('rejects a negative metric', () => {
    expect(() => assertFiniteResult(validResult({ moveMs: -1 }))).toThrow(RangeError)
  })
})
