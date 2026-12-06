// bench/node-shims.d.ts — minimal Node.js surface for the bench tools (Task 2.2).
//
// The repository has no `@types/node` on purpose (see the local
// `process` declaration in `bench/bench.ts`), so the few `node:fs`
// members the browser runner needs are declared here instead of
// adding a dependency for a bench-only tool. Only what the runner
// uses is declared; nothing else from `node:fs` is available.
declare module 'node:fs' {
  export function existsSync(path: string): boolean
  export function mkdirSync(path: string, options: { recursive: boolean }): void
  export function readdirSync(path: string): string[]
  export function writeFileSync(path: string, data: string): void
}
