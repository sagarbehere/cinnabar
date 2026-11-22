# 215. A formatter, and comments that explain the code rather than its history

- Status: **accepted (by owner, 2026-11-21, in conversation: "proceed with ADR 215 (which I'm approving as written)")**; after an outside read of the code, asked for by the owner
- Date: 2026-11-21

## Context

The owner's second experiment, beside the app itself: whether code written wholly by AI agents, which he has neither written nor reviewed, can be what a seasoned team calls high quality. On 2026-11-21 a fresh agent read the code cold, as a senior engineer would (about 15 files in depth, across core, filter, the UI, the shell, the relay and the tests). It graded it C+. Correctness, layering, the write model, the sync tests and the end-to-end tests are strong. Readability is weak, for two measurable reasons.

**No formatter, and the size limits met sideways.** ESLint's formatting rules are off ("Formatting is left to the author", `eslint.config.js`) and nothing formats. Measured over the product code (479 files, 46,773 lines, tests excluded): 4,552 lines over 120 columns, 1,022 over 160, 108 over 250; the longest is 717 characters (`apps/app/src/store.ts`, a 60-line factory's return value on one line). The limits of 400 lines a file and 60 a function are met by widening lines, which CLAUDE.md rule 11 forbids ("met by splitting code, never compressing it"), but no guard sees it. Measured on a scratch copy formatted by Prettier at 120 columns: `arch:check` goes over in 15 files (`store.ts` by 510 lines, `App.vue` by 218, `tasks.ts` in core by 168, `TaskList.vue` and `into-view.ts` by 136 each) and 31 functions, and 136 counts of Vue template-style rules that a formatter would own. The Rust is unformatted too (`cargo fmt --check`: 48 diffs).

**Comments in a private dialect.** 7,761 references to spec ids, ADRs, review findings, backlog items and delegated decisions in the same 46,773 lines (about one every six lines), 138 of them of the form "review F1 of 5123375". Comments explain code by the history that produced it, in a clipped English, where a reader needs what the code does and why. Test titles carry review ids too. Nothing in the process asks for this. It is a habit the agents picked up from the docs' style.

Both are what a team inheriting the code would fix first. Both close by a guard (rule 4), not a note.

## Decision

1. **Prettier formats the TypeScript, Vue, CSS and JSON**, at 120 columns, single quotes, otherwise Prettier's defaults; pinned in `package.json`. Markdown is left alone (the docs keep one paragraph per line, which `docs:check` reads). **rustfmt formats the Rust**, at `max_width = 120` (`rustfmt.toml`).
2. **The guard:** `prettier --check` and `cargo fmt --check` in `verify:fast` and the pre-commit hook. `eslint-config-prettier` turns off the lint rules that are about layout (the Vue template-style rules, already off or now the formatter's). That replaces a rule with the formatter rather than weakening a guard (rule 7). Size limits stay as they are.
3. **Split before formatting, so no baseline rises.** The 15 files and 31 functions the formatter would push over the limits are split first, in the current style, a few files per unit, each unit's split checked by formatting a scratch copy and running `arch:check` on it (a script, `npm run fmt:preview`). When the copy passes, one commit formats everything, its hash in `.git-blame-ignore-revs`, and the check is turned on in the same commit. A regex check that counts formatted lines differently is fixed first: on the scratch copy, the unused-exports count rose by 47 from formatting alone, so it counts lines, not exports.
4. **Comments explain the code.** A comment says what the code does, when that isn't plain, and why: the constraint, the trap, the reason for an odd choice. It is written in plain English for a reader who hasn't seen the docs. It may name the one spec id or ADR the code implements, where the reader would go next. It names no review findings, commit hashes, or backlog, review, question or delegation numbers (`R-`, `B-`, `D`, `Q`, `OQ-`). Those live in git, the ADRs and `docs/backlog.md`. Test titles keep their spec ids (rule 8) and drop review ids.
5. **The guard for comments:** a lint rule in `eslint.arch.config.js` (a local rule over comments and test titles) refuses review references, commit hashes and those numbers, and more than one spec or ADR reference in a comment. The reviewer's checklist (`docs/reviews/commit-review.md`, item 9) gains "a comment that explains history rather than the code".
6. **The sweep, in two passes.** First, mechanically, in one unit with the guard: the review references, hashes and numbers removed by a script, each change checked to leave a sentence that still reads. Then the prose: the comments rewritten for a reader, one package per unit (core, filter, ui, the app, the shell, the relay, then the tests), each reviewed as any unit. No code changes in these units.
7. **Checked afterwards** by a fresh agent's read like the one of 2026-11-21, with the same brief, recorded beside this ADR.
8. **Not part of this decision** (the read's other points, each its own later choice): prop drilling into `App.vue` and `TaskList.vue` (view models per screen), the relay's patch of `http.createServer`, raw SQL in filters, and how much process tooling to keep.

## Where this lives

`package.json` (Prettier, `eslint-config-prettier`, the scripts), `.prettierrc.json`, `.prettierignore`, `apps/app/src-tauri/rustfmt.toml`, `lefthook.yml`, `scripts/` (`verify:fast`, `fmt:preview`), `eslint.config.js` and `eslint.arch.config.js` (the comment rule), `.git-blame-ignore-revs`, `docs/architecture.md` (the comment rule, beside the layer rules), `docs/reviews/commit-review.md` item 9. No spec ID changes: behaviour is untouched, and the units are refactors (`no-spec-change:`).

## Sync impact

None.

## Consequences

- Splitting the 15 files and 31 functions is real work, about a session, and it is where the code gets better: `store.ts` and `App.vue` hold most of it.
- The format commit touches nearly every file once. Blame skips it through `.git-blame-ignore-revs` (`git config blame.ignoreRevsFile`).
- An agent writes in the new style only if the rule refuses the old one. The guard does that, not this ADR.
- The first pass is cheap. The rewrite of the prose is the larger part, and the one a reader notices.

## Revisit if

The rule refuses a reference a reader needs (widen it then, by a reasoned exception); or the second read still finds the comments hard to follow.

## Amendment (2026-11-22): the readers are agents; the second half narrowed

Accepted (by owner, 2026-11-22, in conversation: "I agree", to the points below as put to him). The owner set the measure: Cinnabar is developed by AI agents, and no person is expected to read the whole codebase; what he cares about is correctness and sound architecture and design (one write path per job, no copied owners), with readable code an asset beside it. Every agent session is still a cold reader, so a comment must say why at the place an agent could break it; the polish of the prose matters less.

1. **Decision 4, narrowed.** Comments and test titles name no review findings, commit hashes, or backlog, review, question or delegation numbers (`R-`, `B-`, `D`, `Q`, `OQ-`). Spec ids and ADRs stay, as many as a comment needs: they are an agent's links from the code to its rule. The one-reference cap is dropped.
2. **Decision 5's lint rule** refuses only what point 1 names. Item 9 of the reviewer's checklist gains it as written.
3. **Decision 6's first pass** stays, with one condition: where a reference is the only reason a comment gives ("see R-123"), the reason is written in, or the ADR or spec id that holds it; a comment is never left without its why.
4. **Decision 6's second pass is dropped** as a sweep. A comment is rewritten when its code is touched (the reviewer's item 9), plus one targeted pass where an unstated reason is likeliest to be broken: the write paths, sync and the queue.
5. **Decision 7 is re-briefed:** the fresh agent's read grades what the owner cares about: a second write path or copied owner, a layer that leaks, an invariant not stated where code could break it, whether a cold agent can find where a feature goes; and it judges decision 8's items (prop drilling into `App.vue` and `TaskList.vue`, the relay's patch of `http.createServer`, raw SQL in filters) as architecture questions.

## As built

- **Unit 1, the tooling** (2026-11-21): Prettier 3.9.10 and `eslint-config-prettier` 10.1.8, pinned; `.prettierrc.json`, `.prettierignore` (Markdown, HTML, YAML, `docs/`, `package.json` and the files tools write are left alone), `rustfmt.toml`; `eslint-config-prettier` last in `eslint.config.js`, which drops the hand-picked layout rules it covers; `npm run format`; `npm run fmt:preview`, which formats a scratch worktree of the checkout and reports only the counts formatting raises (arch:check there before and after, compared with each other). The check isn't on yet (decision 3).
- **Decision 3's measure, corrected.** The unused-exports rise was an artefact of the first scratch copy, whose workspace packages resolved to the checkout's: knip counts exports, not lines, and a copy compared with itself shows none. What formatting raises, measured by `fmt:preview` at unit 1: 16 files and 31 functions over the size limits (`store.ts`'s factory alone 522 lines over); 24 duplicated-code counts, almost all in tests, blocks of 60 tokens that were under jscpd's 8 lines while compressed; and 8 ownership-signature hits, each an `arch-exception` comment that formatting leaves more than a line above the code it excuses.
- **How each is met.** The files and functions are split, a few per unit. The duplicated test blocks become helpers. The 8 exception comments move beside their lines in the format commit itself. Two files are catalogues, data rather than logic (`scripts/arch/signatures.ts`, the signature list; `packages/filter/src/fields.ts`, the field catalogue): splitting a table to meet a line count would scatter it, so each gets a reasoned size exception at its formatted count (§7), which the reviewer judges.
- **Review R-514 of the 2026-11-21 scoped review:** `eslint-config-prettier` also turned off `no-unexpected-multiline`, which catches a bug (a line running on into the next as one expression), not a layout. It is on again, after `prettier` in `eslint.config.js`, for `.ts` and `.vue` alike; safe beside Prettier, which keeps semicolons. Until the format commit turns the check on, the Vue layout rules are off with no formatter checking in their place: a gap of a few units, accepted.
- **Unit 7, the format and the check** (2026-11-22): `a6ec084` prepared it: stylelint's `custom-property-empty-line-before` and `declaration-empty-line-before` off (Prettier owns the layout; no maintained `stylelint-config-prettier` exists for stylelint 17, so listed by hand), the two catalogues' size limits at their formatted counts (`fields.ts` 542, `signatures.ts` 758, §7), and the `command-id-list` signature reading an `offeredOf(…)` call the formatter breaks over lines as one. `bb9ee0a` formatted 964 files (820 `.ts`, 119 `.vue`, 6 `.rs`, the rest CSS, JS and JSON) with `npm run format` and a second Prettier pass (one file was stable only on the second), and turned the check on: `npm run format:check` (`prettier --check .`, `cargo fmt --check`) in `verify:quick`, so in `verify:fast` and the full run, and `format` and `format-rust` in the `pre-commit` hook. `.prettierignore` gained the Tauri configs `npm run gen` writes and Tailwind's reset; stylelint's `comment-empty-line-before` went off too. The hand edits, each named in its commit: 7 `arch-exception` and 4 `@ts-expect-error` comments moved to the line above the one they cover; 21 CSS declarations whose trailing comment pushed them past 120 columns, which Prettier wrapped inside the value, have the comment on the line above; 5 tests that read source a line at a time read the formatter's line breaks. `arch:check` unchanged (14 violations, 85 lines or points over the size limits, 0 duplicated lines). The hash is in `.git-blame-ignore-revs`. The gap R-514 accepted is closed.
