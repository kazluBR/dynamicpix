// Playwright configuration (Task 4.2): real-browser E2E tests
// against the Vite dev server serving tests/e2e/harness.html.
//
// Browser resolution mirrors bench/browser-bench.ts: the
// DYNAMICPIX_CHROME_PATH override wins, then Chrome for Testing
// under ~/.cache/puppeteer, then Playwright's own installed
// Chromium (the CI-friendly default after `playwright install`).
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { defineConfig } from '@playwright/test'

function chromeExecutablePath(): string | undefined {
  const override = process.env.DYNAMICPIX_CHROME_PATH
  if (override !== undefined && override !== '') {
    return override
  }
  const cache = `${homedir()}/.cache/puppeteer/chrome`
  if (existsSync(cache)) {
    for (const version of readdirSync(cache).sort().reverse()) {
      const candidate = `${cache}/${version}/chrome-linux64/chrome`
      if (existsSync(candidate)) {
        return candidate
      }
    }
  }
  return undefined
}

const executablePath = chromeExecutablePath()

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '**/*.spec.ts',
  timeout: 30_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    ...(executablePath !== undefined ? { launchOptions: { executablePath } } : {}),
  },
  webServer: {
    command: 'npx vite --host 127.0.0.1 --port 5173 --strictPort',
    url: 'http://127.0.0.1:5173/tests/e2e/harness.html',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
})
