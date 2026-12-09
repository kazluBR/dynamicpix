// tests/bench/canvas-v2.test.ts — tests for the final-renderer runner (Task 4.6).
//
// The gate measurement itself needs a real Chrome, so these tests
// cover what runs in Node without a browser: the CLI parsing, the
// driver registration and the recorded results file. The full run —
// the real `Nonogram` facade over all 4 scenarios in Chrome — is
// the acceptance check of the task (`npm run bench:v2`) and is
// recorded in `bench/results/canvas-v2.json` and in ADR-001.

import { describe, expect, it } from 'vitest'
import {
  isBrowserDriverName,
  listBrowserDriverNames,
  parseBrowserArgs,
} from '../../bench/browser-bench.js'
import canvasV2ResultsRaw from '../../bench/results/canvas-v2.json?raw'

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

describe('browser benchmark CLI (canvas-v2 driver)', () => {
  it('parses the canvas-v2 driver flag', () => {
    expect(parseBrowserArgs(['--driver', 'canvas-v2'])).toEqual({
      scenario: 'all',
      json: false,
      driver: 'canvas-v2',
    })
  })

  it('parses scenario, driver and json flags together', () => {
    expect(parseBrowserArgs(['--scenario', '50', '--driver', 'canvas-v2', '--json'])).toEqual({
      scenario: '50',
      json: true,
      driver: 'canvas-v2',
    })
  })
})

describe('browser driver names (canvas-v2)', () => {
  it('lists v1, canvas and canvas-v2', () => {
    expect(listBrowserDriverNames()).toEqual(['v1', 'canvas', 'canvas-v2'])
    expect(isBrowserDriverName('canvas-v2')).toBe(true)
  })
})

describe('recorded final-renderer results (Phase 4 gate)', () => {
  it('records the 4 scenarios with exact undo memory and bounded DOM nodes', () => {
    const parsed: unknown = JSON.parse(canvasV2ResultsRaw)
    if (!isRecord(parsed)) {
      throw new Error('canvas-v2.json is not an object.')
    }
    expect(stringField(parsed, 'driver')).toBe('canvas-v2')
    const scenarios: unknown = parsed.scenarios
    expect(Array.isArray(scenarios)).toBe(true)
    if (!Array.isArray(scenarios)) {
      throw new Error('canvas-v2.json has no scenarios array.')
    }
    expect(scenarios).toHaveLength(4)
    for (const metrics of scenarios) {
      if (!isRecord(metrics)) {
        throw new Error('Scenario entry is not an object.')
      }
      expect(stringField(metrics, 'driver')).toBe('canvas-v2')
      const width = finiteField(metrics, 'width')
      const height = finiteField(metrics, 'height')
      expect(finiteField(metrics, 'mountMs')).toBeGreaterThanOrEqual(0)
      expect(finiteField(metrics, 'moveMs')).toBeGreaterThanOrEqual(0)
      // The gate bar: drag paint throughput stays above 60 fps at
      // every scenario, including 30x30 and 50x50.
      expect(finiteField(metrics, 'dragFps')).toBeGreaterThan(60)
      expect(finiteField(metrics, 'resizeMs')).toBeGreaterThanOrEqual(0)
      // One canvas plus the palette and zoom buttons — bounded by
      // the controls, never by the grid.
      expect(finiteField(metrics, 'domNodes')).toBeLessThanOrEqual(20)
      expect(finiteField(metrics, 'undoMemoryBytes')).toBe(100 * width * height * 2)
      expect(finiteField(metrics, 'undoMoves')).toBe(100)
    }
    const resizeRebuild: unknown = parsed.resizeRebuild
    expect(Array.isArray(resizeRebuild)).toBe(true)
    if (!Array.isArray(resizeRebuild)) {
      throw new Error('canvas-v2.json has no resizeRebuild array.')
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
