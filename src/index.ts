// Public API barrel: the Nonogram and Editor facades plus the
// public types a consumer needs — and nothing else (Task 7.1
// packaging review: internal helpers such as the assert utilities
// and the renderer/input contracts are not part of the package
// surface). Internal code never imports from here; it imports
// directly from the source file.
export { Editor } from './editor.js'
export type { EditorCursor, EditorOptions } from './editor.js'
export { Nonogram } from './nonogram.js'
export type { NonogramCursor, NonogramOptions } from './nonogram.js'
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
