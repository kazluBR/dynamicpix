// bench/node-shims.d.ts — minimal Node.js surface for the bench tools (Task 2.2).
//
// The repository has no `@types/node` on purpose (see the local
// `process` declaration in `bench/bench.ts`), so the few `node:fs`
// members the browser runner needs are declared here instead of
// adding a dependency for a bench-only tool. Only what the runner
// uses is declared; nothing else from `node:fs` is available.
// `readFileSync` was added in Task 5.3 for the E2E round-trip
// spec, which runs in Node under Playwright and reads the puzzle
// fixtures from disk.
declare module 'node:child_process' {
  export function execFileSync(
    file: string,
    args: readonly string[],
    options: { encoding: string },
  ): string
}

declare module 'node:fs' {
  export function existsSync(path: string): boolean
  export function mkdirSync(path: string, options: { recursive: boolean }): void
  export function readdirSync(path: string): string[]
  export function readFileSync(path: URL, encoding: string): string
  export function writeFileSync(path: string, data: string): void
}
