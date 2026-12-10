// Instance-isolation source gate (Task 6.5): the v2 code must
// never reach for global DOM state — no global ids, no
// `document.body.on*` handlers, no `getElementsByTagName`, no
// `getElementById`, no document-wide queries. Every instance owns
// its container subtree, which is what makes two boards on one
// page independent (proven behaviorally in
// tests/e2e/multi-instance.spec.ts). The v1 copy under
// `src/legacy/` is reference only and excluded by the glob
// extension: it is plain `.js`, never `.ts`.
import { describe, expect, it } from 'vitest'

const sources = import.meta.glob<string>('../src/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
})

const FORBIDDEN: readonly { name: string; pattern: RegExp }[] = [
  { name: 'getElementsByTagName', pattern: /getElementsByTagName/ },
  { name: 'getElementById', pattern: /getElementById/ },
  { name: 'document.body.on* handler', pattern: /document\.body\.on[a-z]+\s*=/ },
  { name: 'document.on* handler', pattern: /document\.on[a-z]+\s*=/ },
  { name: 'global id assignment', pattern: /\.id\s*=|setAttribute\(\s*['"]id['"]/ },
  { name: 'document-wide query', pattern: /document\.querySelector/ },
]

describe('instance isolation source gate', () => {
  it('scans the v2 sources', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(10)
    expect(Object.keys(sources).some((path) => path.includes('/legacy/'))).toBe(false)
  })

  for (const { name, pattern } of FORBIDDEN) {
    it(`has no ${name} in src/`, () => {
      const offenders = Object.entries(sources)
        .filter(([, text]) => pattern.test(text))
        .map(([path]) => path)
      expect(offenders).toEqual([])
    })
  }
})
