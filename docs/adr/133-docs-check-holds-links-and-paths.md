# 133. docs:check holds ADR back-links and the paths the docs name

- Status: the guard is **accepted (by owner, 2026-10-16, in conversation)**: Q64 option 1 of `docs/reviews/2026-10-16-decisions.md`. Its details (what counts as a back-link, which paths are checked, where the rule lives) are **accepted (by owner's delegation, 2026-10-17)**: `docs/reviews/2026-10-17-delegated-decisions.md`, D12.; superseded by ADR 134 (the process is in `docs/process.md`)
- Date: 2026-10-17
- Amends: ADR 046 (decision 8: a new guard rail, the owner's yes, Q64)

## Context

The ADR index's rule "Links both ways" (`docs/adr/README.md`) was kept by hand: R-89 found about 20 Status lines and 30 index rows without the back-link an amending ADR requires. The owner map named code that had gone (`ICON_NAMES`, `isValidPropertyKey`) and paths that had moved (`tests/fixtures`). Nothing checked either; each was found by a periodic review months later.

## Decision

1. **`npm run docs:check` refuses a missing back-link.** An ADR whose header names another in a `- Amends:` or `- Supersedes:` line ("ADR NNN") must be named back, by its number, in that ADR's `- Status:` line and in the index's Status column for it (`docs/adr/README.md`). A number written in the text of a status line counts ("amended by ADR 126", "amended by 087, 090, 126"); the check doesn't judge an amendment's wording, but a superseded ADR's back-link says "superseded". An `Amends:` line that starts with "none" amends nothing, whatever it names ("none (extends ADR 046)").
2. **`npm run docs:check` refuses a path that doesn't exist**, among the backticked repo paths (under `apps/`, `packages/`, `scripts/`, `tests/` or `docs/`) in `docs/architecture.md` §1 and in the "Where this lives" section of every accepted ADR not superseded, however its acceptance is written (in bold, after a few words). A glob or a placeholder (`*`, `<…>`, `{…}`, `…`) isn't a path; a line reference (`file.ts:12`) is checked as its file. A superseded or proposed ADR's paths are history and aren't checked.
3. **Every ADR has a row in the index** (ADR 132 had none, found while building this).
4. **The rules live in `scripts/docs-check/links.ts`**, pure functions with unit tests (§2's scripts rule); `scripts/docs-links.ts` only reads the files and prints. `docs:check` runs it after the generated docs' comparison, so the commit hook (`lefthook.yml`) and every run of `verify:fast` that checks docs apply it.
5. **`npm run docs:check` refuses an owner-map entry point declared in none of its row's files** (Q84 of `docs/reviews/2026-10-20-decisions.md`, the owner's yes; R-186: four rows named functions that had moved). Each backticked name in a row of `docs/architecture.md` §1's Entry points must be declared in a file or folder that row names: a function, variable, class, interface, type or enum at a statement's start, a member or property whose line ends in `;`, a method whose body opens on its line, or an export list (an import, an object's key or a call isn't). A name written as a call or a generic (`useCommand().run`, `Changed<T>`) is read by the name it starts with; a command's id, a path, a package and TypeScript's own words aren't names. Every path a row names must match a file git tracks: a full path, a folder (anywhere in a path), the `core/…` short form, or a bare file name standing for each file of that name. The rule is `scripts/docs-check/owners.ts`, with its tests. (Added 2026-10-21, **accepted (by owner's delegation, 2026-10-20)**: the wording.)

## Where this lives

`scripts/docs-check/links.ts`, `scripts/docs-check/owners.ts` (decision 5) and their tests; `scripts/docs-links.ts`; `package.json`'s `docs:check`; `docs/adr/README.md` (the rule it holds).

## Sync impact

None.

## Consequences

- Every existing gap was fixed in the commit that turned the check on (R-89).
- An ADR that names a code symbol rather than a path (a function's name) isn't checked. The owner map's symbols were left to the reviewer until R-186 found four rows naming functions that had moved; decision 5 (2026-10-21) checks them, by declaration in the row's own files rather than by each package's exports, and every path a row names, short forms included. Names in the Owner and Guard columns, and a removed command id (read as a name), stay the reviewer's.
