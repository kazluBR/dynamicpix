// src/core/types.ts — domain types (no logic, no runtime imports)
//
// All public and internal domain types of the v2.0.0 model live here.
// Nothing in this file executes at runtime: it only declares types.

export interface PuzzleSettings {
  width: number
  height: number
  gridLength: number
  horizontalNumbersLength: number
  verticalNumbersLength: number
}

/** Color index into `colors`. 0 = empty. Never use a color string in the model. */
export type Brand<K, T> = K & { readonly __brand: T }

/** Branded color index (advanced-8.1): must not be confused with any other number (e.g. a coordinate or a width). The only legitimate way to create a `CellIndex` from external input is the `toCellIndex` function (in `src/core/parse.ts`, Task 1.2), which validates the range; inside the model, the `Uint8Array` index stays a plain `number` (row × width + column), converted at the boundary — never by casts scattered through the code. */
export type CellIndex = Brand<number, 'CellIndex'>

export interface CellPosition {
  readonly i: number
  readonly j: number
}

/**
 * A single clue: a run of `number` consecutive cells of color `color`.
 *
 * Divergence from spec § 2.4 (recorded): the spec declares the puzzle
 * clues as `number[][]`, but the v1 format stores one `{number, color}`
 * object per run — verified in `generated jsons/mario.json` and in
 * `src/legacy/editor.js` (`#getHorizontalNumbers` / `#getVerticalNumbers`).
 * A plain number cannot represent a v1 clue: the color is essential
 * information in a multi-color nonogram (the v1 renderer colors each
 * clue number by its run color). Keeping `number[][]` would make
 * `parsePuzzle` reject the real v1 fixtures and `computeClues` unable to
 * reproduce their clues exactly, so the v1 shape is preserved here.
 */
export interface Clue {
  readonly number: number
  readonly color: CellIndex
}

export interface PuzzleJson {
  colors: string[]
  settings: PuzzleSettings
  points: number[][]
  horizontalNumbers: Clue[][]
  verticalNumbers: Clue[][]
}

export type MoveAction = 'PAINT' | 'MARK' | 'UNMARK'

export interface MoveSquare {
  readonly i: number
  readonly j: number
  readonly previousColor: CellIndex
}

export interface Move {
  readonly action: MoveAction
  readonly color: CellIndex
  readonly squares: readonly MoveSquare[]
}

/**
 * Serializable game state. Must survive `loadState(getState())` without loss.
 *
 * Divergence from spec § 2.4 (recorded): the spec lists only
 * `cells`/`width`/`height`/`historyLength`, but the model keeps the v1
 * marks (the "this cell is empty" overlay) as a second, independent layer,
 * exactly as v1 does in the DOM. Without `marks` in the state, `loadState`
 * and undo/redo would silently drop the marks — data loss compared with
 * v1, where undo restores the whole board including marks. `historyLength`
 * is the number of undo-history entries at capture time; the model itself
 * owns no history in Phase 1, so `toState()` reports 0 until the facade
 * wires the standalone `History` (Phase 3).
 */
export interface PuzzleState {
  readonly cells: readonly CellIndex[]
  readonly marks: readonly boolean[]
  readonly width: number
  readonly height: number
  readonly historyLength: number
}

export type ValidationResult = 'valid' | 'invalid' | 'incomplete'

export interface ValidationReport {
  readonly result: ValidationResult
  readonly invalidRows: readonly number[]
  readonly invalidColumns: readonly number[]
}

/** Clue computation result: groups of consecutive cells per row and per column. */
export interface ClueSet {
  readonly horizontal: readonly (readonly Clue[])[]
  readonly vertical: readonly (readonly Clue[])[]
}

export type PuzzleParseErrorCode =
  | 'INVALID_COLORS'
  | 'INVALID_SETTINGS'
  | 'INVALID_POINTS'
  | 'DIMENSION_MISMATCH'
  // Added in Task 3.1 for the v1 saved-state string (parseState):
  // a malformed state string is neither a colors, settings nor points
  // problem, so it gets its own code instead of a misleading one.
  | 'INVALID_STATE'

/** Typed input error. Never let malformed JSON fail with a cryptic error. */
export interface PuzzleParseError {
  readonly code: PuzzleParseErrorCode
  readonly message: string
}
