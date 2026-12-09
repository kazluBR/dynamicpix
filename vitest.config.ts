import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    passWithNoTests: true,
    // Playwright specs live in tests/e2e and run via `npm run
    // test:e2e`, never under Vitest (Task 4.2).
    exclude: [...configDefaults.exclude, 'tests/e2e/**'],
  },
})
