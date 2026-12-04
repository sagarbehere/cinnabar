# 246. No GitHub workflow and no pull request template

- Status: **accepted (by owner, 2026-12-04, in conversation)**: "Yes", to removing the manual workflow and the pull request template
- Date: 2026-12-04
- Amends: ADR 155 (decision 1: the workflow stays manual)

## Context

ADR 155 kept `.github/workflows/ci.yml` as a manual workflow while the repository was a private backup, and named the repository going public, or someone else contributing, as the time to look again. The repository is now public. Its README says pull requests aren't accepted. Nobody ran the workflow after its three runs of 2026-09-28, all of which failed; on GitHub's Linux runners it would fail again, since the visual snapshots are macOS-only and some end-to-end tests may assume macOS. Every check it would run already runs on the owner's machines: `verify:fast` before each commit, the review before each push, and `verify:commit`'s full run (ADR 121, ADR 205). The pull request template is a checklist for contributors' pull requests.

## Decision

1. `.github/workflows/ci.yml` is removed: the repository runs no GitHub workflow.
2. `.github/pull_request_template.md` is removed.

## Sync impact

None.

## Consequences

- The repository's Actions tab stays empty, and nothing on GitHub reports a check result for a commit.
- The code only a CI runner reached is removed with the workflow: `spec:check`'s check of each pushed commit against its own message (the `commit-msg` hook already checks each commit as it is made), and the `CI` switches in `machine-reach.ts`, `scripts/visual.ts` and the two Playwright configs.
- The checks are only as strong as the hooks and the full run on the owner's machines, as they already were in practice.

## Revisit if

The owner starts accepting pull requests: then a light check on them (lint, types, unit tests; no end-to-end or visual tests), which GitHub runs free for a public repository.
