# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

In v1, the nonogram and the editor were versioned separately: the
nonogram is at 1.2.3 and the editor is at 1.0.0. The repository tag
`v1.2.3` is a snapshot of the whole repository at that HEAD, containing
both files together (nonogram 1.2.3 + editor 1.0.0); it does not mean
the editor is at 1.2.3.

## [Unreleased]

### Added

- TypeScript tooling and build (Task 0.2, PR #33): `package.json`
  (`dynamicpix` 2.0.0-alpha.0), `tsconfig.json` with the strict values
  from the spec, Vite in library mode (ESM + CJS + UMD), Vitest,
  `vitest.config.ts` with `passWithNoTests`, placeholder `src/index.ts`
  entry point, `.gitignore`, and the ADR-004 skeleton.
- ESLint and Prettier (Task 0.3, PR #34): `.eslintrc.cjs` with the
  spec rules and `.prettierrc` (2 spaces, no semicolons, single quotes).
- CI workflow `.github/workflows/ci.yml` (Task 0.4): GitHub Actions
  runs `npm ci && npm run lint && npm test && npm run build` on
  `pull_request` to `development` and `master` and on `push` to
  `feature/*`, `release/*` and `hotfix/*`, with Node 20.
- Changelog and ADR skeletons (Task 0.6): this file and
  `docs/adr/001-canvas-2d.md`, `docs/adr/002-typescript.md`,
  `docs/adr/007-gitflow.md`.
- v1 code preserved as a working copy (Task 0.5): `dist/nonogram.js`
  and `dist/editor.js` copied byte-for-byte to `src/legacy/`, plus
  the empty target structure in `src/`, `tests/` and `bench/`.
- Agent guide (Task 0.7, PR #38): `AGENTS.md` at the repository
  root, in English, with the complete content from spec section 6
  (vision, how to run/test/build, Gitflow, structure, TypeScript
  conventions, architecture patterns, do and do-not, validation,
  recorded decisions).

### Changed

- Lint and format scripts gained `--no-error-on-unmatched-pattern`:
  ESLint 8 and Prettier fail when `tests/` or `bench/` contain no
  `.ts` files yet, so the spec scripts could not pass in Phase 0
  without this flag (Task 0.3).

### Notes

- Task 0.1 baseline: `master` HEAD
  `cef8cd3a748a519d91f28ea6b7b4a783fff2f4a2` (merge of PR #32,
  "Nonogram Version 1.2.3", 2023-03-21). Tag `v1.2.3` was created
  on that HEAD and verified on the remote on 2026-12-06:
  `git ls-remote --tags origin` returns `v1.2.3` →
  `cef8cd3a748a519d91f28ea6b7b4a783fff2f4a2`, and
  `dist/nonogram.js` (nonogram 1.2.3) and `dist/editor.js`
  (editor 1.0.0) are browsable at that tag on GitHub. The tag was
  created by the repository owner, because the local git has no
  push credential and the GitHub connector has no tag-creation
  operation.
- Task 0.4 exception (owner action, not a new pattern): the
  `.github/workflows/ci.yml` file was added to `development` by a
  direct commit from the repository owner (Lucas, commit
  `e48f813`, "Add CI workflow for Node.js project", 2026-12-06),
  because the GitHub App installation has no Workflows permission
  to create or alter workflow files (its permissions are read
  access to metadata and read/write access to code, issues and
  pull requests). The pattern remains unchanged: work goes through
  PRs to `development`, never through direct commits.
- Task 0.4 CI validation: the workflow was verified green in
  GitHub Actions run
  [#47672238658](https://github.com/kazluBR/dynamicpix/actions/runs/47672238658)
  (PR #35, commit `3e1412d`, status Success, 56s), after local
  validation with `npm ci && npm run lint && npm test && npm run build`.
  PR #35 carried only a throwaway validation file and was closed
  without merging. The run shows one warning: Node.js 20 is
  deprecated on the runners and the actions are forced to run on
  Node.js 24; the workflow keeps Node 20 as specified until a
  decision to upgrade is recorded.
- Branch protection is not configured: there is no available tool
  to configure it (the GitHub connector has no branch-protection
  operation), so manual setup by the owner is pending. Until then
  the gitflow is followed by discipline. `development` is currently
  unprotected, which is what made the owner's direct commit above
  possible; `master` is protected.
- Merged branches `feature/0.2-tooling`, `feature/0.3-lint`,
  `feature/0.6-changelog`, `feature/0.5-legacy` and
  `feature/0.7-agents` and the validation branch `feature/0.4-ci`
  remain on the remote: the GitHub connector has no delete-branch
  operation and the local git has no push credential, so remote
  branches cannot be deleted with the available tools.
- Phase 0 gate (Task 0.8): the foundation is complete and verified.
  Local validation passes on `development` at `58b1b1b` (merge of
  PR #38): `npx tsc --noEmit`, `npm ci`, `npm run lint`, `npm test`
  (no test files yet, `passWithNoTests`) and `npm run build`
  (empty placeholder entry, as expected in Phase 0). The CI of
  PR #38 was confirmed green by the repository owner in the GitHub
  UI. The examples are unchanged from v1 (`examples/` and `dist/`
  identical to `master`); `dist/nonogram.js` and `dist/editor.js`
  are byte-identical to the copies in `src/legacy/` and to the
  files at tag `v1.2.3`, so the examples behave as in v1. During
  this session the execution-risk check fired again on local git
  commands; the owner re-authorized proceeding with local commands
  (2026-12-06), as on the first occurrence.

## [1.2.3] - 2023-03-21 (Nonogram)

- Bug fix on mark squares when the `keepCorrectPaintedSquares`
  configuration is enabled.
- Improvement on the freeze functionality.
- PR #32 ("Nonogram Version 1.2.3").

## [1.0.0] (Editor)

- First version of the editor.
