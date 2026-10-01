# Cinnabar docs

`docs/` is the **source of truth**. The docs describe what the code does, always; tooling enforces it.

## Map

| Path | What |
|---|---|
| [product.md](product.md) | Summary, rollout, naming, principles, non-goals, open decisions |
| [phases.md](phases.md) | Repo layout, phases and exit criteria, quality gates, enforcement |
| [spec/data-model.md](spec/data-model.md) | Tables, columns, `tasks_v` projection |
| [spec/filters.md](spec/filters.md) | Filter AST, text syntax, SQL compilation, inverter table |
| [spec/views.md](spec/views.md) | Views, built-ins, drop and add rules |
| [spec/hierarchy.md](spec/hierarchy.md) | Nesting, ordering, cycle repair, completion, deletion |
| [spec/properties.md](spec/properties.md) | Custom properties: CRUD, rename, type change, delete |
| [spec/commands.md](spec/commands.md) | Command semantics (keymap is generated) |
| [spec/ui.md](spec/ui.md) | "Paper" UI spec; deviations from the mocks |
| [spec/sync-security.md](spec/sync-security.md) | Storage adapter, Evolu, relay, fallback sync |
| [spec/agent-api.md](spec/agent-api.md) | Hermes agent service and MCP tools |
| [adr/](adr/README.md) | Architecture decision records |
| [design/](design/README.md) | Exported mock PNGs and reference HTML |
| [generated/](generated/) | `keyboard.md`, `agent-tools.md`, `filter-grammar.md` — **never hand-edit** |
| [reviews/](reviews/prompt.md) | Architecture review prompt for an AI agent, and the reports it writes |
| [open-questions.md](open-questions.md) | Unresolved and resolved questions |
| [CHANGELOG.md](CHANGELOG.md) | User-visible changes |
| [status.json](status.json) | Current phase: `{"phase": N}` |
| [progress.md](progress.md) | **Where we are:** what's done, what waits on the owner, what to do next. Read at the start of a session; update at the end |
| [archive/](archive/) | The original implementation brief (frozen) |

## How to change things (every task)

1. Read `CLAUDE.md`, then the relevant `spec/*` files and ADRs.
2. If behavior changes: **edit the spec first** (add or modify IDs), then tests, then code — all in the same commit.
3. Run `npm run verify`. It must pass.
4. Update `CHANGELOG.md` (user-visible changes) and any "Deviation" notes in `spec/ui.md`.
5. Commit message lists the spec IDs touched: `feat(drop): ... [DROP-04, DROP-07]`. If code in `packages/*` changed without a spec or ADR change, add `no-spec-change: <reason>`.
6. Decisions go in a new ADR with status `proposed`. Unsure? Add to `open-questions.md` and ask; never invent behavior.

## Spec IDs

- Areas: `DATA, FILT, INV, VIEW, DROP, TREE, PROP, CMD, UI, SYNC, AGENT, EXP`.
- Each spec file starts with YAML frontmatter:
  ```yaml
  ---
  areas: [DROP, VIEW]
  phase: 3   # default phase in which this file's IDs must have tests
  ---
  ```
- An ID bullet: `- **[AREA-NN]** Rule text.` IDs may also appear as the first cell of a table row (`| **[INV-03]** | ... |`).
- Optional trailing markers on the line:
  - `(phase N)` overrides the file's default phase.
  - `(manual: how to check)` exempts the ID from the test requirement; describe the manual check.
- Tests reference IDs in their names: `it('[DROP-04] explicit rules override inferred', ...)`.
- IDs are never reused or renumbered.

`npm run spec:check` fails when an ID from an *earlier* phase than the current one (from `status.json`) has no test, when a test references an unknown ID, or when an ID is duplicated. IDs of the current phase without tests are listed as a to-do count; later phases are just counted. `npm run phase:exit` is the gate for leaving a phase: it also requires a test for every ID of the current phase. It also warns when spec and code change without each other (required `no-spec-change:` line on CI).

**Executable examples:** fenced blocks tagged `filter-example` in `spec/filters.md` list the expected matching task ids from `tests/fixtures`; a test runs them all.

## Commands

| Command | What |
|---|---|
| `npm run verify` | Everything: typecheck, lint, tests, spec:check, docs:check. The definition of done |
| `npm run spec:check` | Spec ID ↔ test linkage |
| `npm run docs:gen` | Regenerate `docs/generated/*` |
| `npm run docs:check` | Regenerate and fail on any diff |
