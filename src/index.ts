// Public API barrel (Phase 1: domain types and assertions).
// The public API (Nonogram, Editor) is implemented in later phases.
export type {
  Brand,
  CellIndex,
  CellPosition,
  Clue,
  ClueSet,
  Move,
  MoveAction,
  MoveSquare,
  PuzzleJson,
  PuzzleParseError,
  PuzzleParseErrorCode,
  PuzzleSettings,
  PuzzleState,
  ValidationReport,
  ValidationResult,
} from './core/types.js'
export { assertDefined, assertNever } from './core/assert.js'
