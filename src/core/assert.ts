// src/core/assert.ts — shared assertions (safety-5.4, safety-5.6).
// Every module uses these instead of duplicating null checks or
// exhaustive-switch fallthroughs. No domain validation lives here.

/** Exhaustiveness check for switches over discriminated unions. */
export function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${String(value)}`)
}

/** Narrows `null | undefined` away with a clear error. */
export function assertDefined<T>(value: T | null | undefined, name: string): asserts value is T {
  if (value === null || value === undefined) {
    throw new Error(`${name} must be defined`)
  }
}
