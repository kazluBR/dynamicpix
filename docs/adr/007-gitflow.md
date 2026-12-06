# ADR-007: Gitflow — PRs to development, official release only via development to master

## Status

Accepted

## Context

Single-author project, with CI as the "second reviewer" and releases
on npm. Without branch rules, a direct push to `master` could publish
an unstable version as official.

## Decision

Gitflow as defined in spec § 1.9:

- All work on `feature/*` branches created from `development`;
  PRs to `development`; never commit directly to `development`
  or `master`.
- Pre-releases from `development` (dist-tag `next`).
- Official release only via the merged PR `development` → `master`
  plus a tag on `master` (dist-tag `latest`).
- Branch protection on GitHub (require PR, require green CI,
  require up-to-date branches) from Task 0.4. If it cannot be
  configured with the available tools, the pending manual setup is
  recorded in `CHANGELOG.md` and the flow is followed by discipline.
- Delete the feature branch after the merge (local and remote).
  Never delete `development` or `master`.

## Alternatives considered

- Direct commits to `development` (rejected: bypasses CI review).
- Releasing from `development` (rejected: `latest` would expose
  users to unstable code).

## Consequences

- No official release leaves `development` or a direct push.
- Pre-releases let the library be tested before the official
  release without exposing `latest` users to unstable code.

## References

- Spec § 1.9 (Gitflow)
- Spec § 5 (CI/CD)
