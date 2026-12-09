// src/core/history.ts — undo/redo history by snapshot (Task 1.6).
//
// `History` is a plain class (the spec allows a class or an interface +
// factory; a class keeps the stored states and the current position in
// one encapsulated place, and the facade holds one instance per game
// in Phase 3). It owns no model: the caller pushes the state after
// each move (`model.toState()`) and loads back what `undo()` /
// `redo()` return (`model.loadState(state)`).
//
// Contract: push the state *after* each move. To be able to undo back
// to the start, push the initial state first. `undo()` walks back one
// pushed state at a time and returns `null` when there is nothing
// left to undo; `redo()` walks forward and returns `null` when there
// is nothing to redo. A new push discards any redoable future — the
// standard undo semantics (a new move after undoing forgets the
// undone states).
//
// Snapshots are defensive copies of `PuzzleState` (`Uint8Array` copies
// in spirit: the model's `toState()` already materializes fresh
// arrays, and `History` copies them again so a caller mutating a
// state it pushed — or one it got back — can never corrupt the stored
// history). The v1 undo serialized the whole SVG with
// `XMLSerializer` / `DOMParser`; that is exactly the bottleneck v2
// removes, and those APIs are forbidden here. Marks are part of the
// state, so undo restores them together with the cells, as in v1.
//
// Memory is bounded: at most `maxHistory` states are kept (default
// 100). Pushing past the limit drops the oldest state (FIFO) — the
// history never grows without bound, even after thousands of moves.

import { assertDefined } from './assert.js'
import { createPuzzleState } from './state.js'
import type { PuzzleState } from './types.js'

// Extracted from src/legacy/nonogram.js #states/#addState/#recoverState
// and the identical copy in src/legacy/editor.js — duplicated in v1,
// a single implementation now, by model snapshot instead of serialized
// SVG.
export class History {
  readonly maxHistory: number
  private states: PuzzleState[] = []
  private index = -1

  constructor(maxHistory = 100) {
    if (!Number.isInteger(maxHistory) || maxHistory <= 0) {
      throw new RangeError(`maxHistory must be a positive integer, got ${maxHistory}.`)
    }
    this.maxHistory = maxHistory
  }

  /** Number of states currently stored (at most `maxHistory`). */
  get length(): number {
    return this.states.length
  }

  /**
   * Records the state after a move. Any redoable future is discarded:
   * a new move after undoing forgets the undone states.
   */
  push(state: PuzzleState): void {
    // Drop the redoable tail (everything after the current position).
    this.states.length = this.index + 1
    this.states.push(copyState(state))
    // FIFO at the limit: the oldest state leaves when a new one enters,
    // so the history never grows past `maxHistory`.
    if (this.states.length > this.maxHistory) {
      this.states.shift()
    }
    this.index = this.states.length - 1
  }

  /** Steps one state back and returns it, or `null` when nothing is left to undo. */
  undo(): PuzzleState | null {
    if (this.index <= 0) {
      return null
    }
    this.index -= 1
    return this.current()
  }

  /** Steps one state forward and returns it, or `null` when nothing is left to redo. */
  redo(): PuzzleState | null {
    if (this.index >= this.states.length - 1) {
      return null
    }
    this.index += 1
    return this.current()
  }

  /** Drops every stored state. `undo()` and `redo()` return `null` afterwards. */
  clear(): void {
    this.states = []
    this.index = -1
  }

  /** The state at the current position, defensively copied. */
  private current(): PuzzleState {
    const state = this.states[this.index]
    assertDefined(state, `history state at index ${this.index}`)
    return copyState(state)
  }
}

/** Defensive copy: the stored history must never share arrays with the caller. */
function copyState(state: PuzzleState): PuzzleState {
  return createPuzzleState(
    [...state.cells],
    state.width,
    state.height,
    [...state.marks],
    state.historyLength,
  )
}
