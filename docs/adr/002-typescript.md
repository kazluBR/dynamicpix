# ADR-002: TypeScript with strict, isolatedDeclarations and type-performance rules

## Status

Accepted

## Context

The current code is plain JavaScript, with no types and no build.
The v2 needs type safety without degrading compilation performance.

## Decision

TypeScript with `strict: true`, `noUncheckedIndexedAccess: true`,
`exactOptionalPropertyTypes: true`, `isolatedDeclarations: true`,
`isolatedModules: true`, `verbatimModuleSyntax: true`,
`skipLibCheck: true`, `strictFunctionTypes: true`,
`incremental: true`, restricted `include`/`exclude` (spec § 2.6.2),
and the rules of spec § 2.6.1 (explicit return types, interfaces
instead of intersections, unions with at most 5 members, no deeply
nested generics, conditional types extracted to named aliases).

**Justified non-adoptions:**

- `erasableSyntaxOnly: false` — the skill's own reference says not
  to use it for projects with a bundler/libraries; v2 adopts only
  the discipline (no `enum`/`namespace`/parameter properties).
- No project references — that rule targets large codebases and
  monorepos; dynamicpix v2 is a single small package covered by
  `incremental` + `isolatedDeclarations`.

## Alternatives considered

- Keep plain JavaScript (rejected: no type safety for the model).
- TypeScript without `strict` (rejected: the safety gain is the main
  reason for the migration).

## Consequences

- All new code is typed; public boundaries have explicit return types.
- The v1 copy that lived in `src/legacy/` stayed outside
  compilation while it existed; it was removed in Task 7.5,
  after verifying the `v1.2.3` tag holds it byte-for-byte.

## References

- Spec § 2.6 (TypeScript Best Practices skill, version 1.1.10)
- `tsconfig.json`
