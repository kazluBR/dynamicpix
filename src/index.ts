// Public API barrel: the Nonogram and Editor facades plus the
// public types (Phase 3, Task 3.4). Internal code never imports
// from here; it imports directly from the source file.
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
export { assertDefined, assertNever } from './core/assert.js'
export type { InputCommand, InputCommandKind, InputHandler } from './input/pointer.js'
export type { DirtyRegion, Renderer } from './render/renderer.js'
