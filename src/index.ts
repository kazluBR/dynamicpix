// Public API barrel: the Nonogram and Editor facades, the v1
// saved-state string pair, and the public types a consumer needs —
// and nothing else (Task 7.1 packaging review: internal helpers
// such as the assert utilities and the renderer/input contracts
// are not part of the package surface; Task 7.2 exports
// `parseState` / `serializeState` so v1 saved states have a real
// migration path, plus `toCellIndex`, the validated way for a
// consumer to build the indexed colors a v2 `Move` carries).
// Internal code never imports from here; it imports directly from
// the source file.
export { parseState, serializeState, toCellIndex } from './core/parse.js'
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
