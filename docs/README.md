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
| [spec/agent-api.md](spec/agent-api.md) | The agent: its service and MCP tools |
| [adr/](adr/README.md) | Architecture decision records |
| [design/](design/README.md) | Exported mock PNGs and reference HTML |
| [generated/](generated/) | `keyboard.md`, `agent-tools.md`, `filter-grammar.md` — **never hand-edit** |
| [architecture.md](architecture.md) | **Where things live and how they're done:** who owns each concept, what each layer may contain, one way per job, rules for every write, recipes (binding, like the spec) |
| [lessons.md](lessons.md) | The mistakes that keep happening: how to spot each, what to do, what guards it (ADR 134) |
| [process.md](process.md) | How work is done: units, the sweep, tests, review, checks, hooks, the reviews of the code as a whole (ADR 134, ADR 170) |
| [backlog.md](backlog.md) | Known work not yet done: deferred findings, guards to build, deferred features |
| [reviews/](reviews/prompt.md) | The architecture review prompt (at a phase exit, and scoped every 6 product commits, ADR 170) and their reports; the review checklist used before each push ([commit-review.md](reviews/commit-review.md)); decisions on review questions |
| [open-questions.md](open-questions.md) | Unresolved and resolved questions |
| [CHANGELOG.md](CHANGELOG.md) | User-visible changes |
| [status.json](status.json) | Current phase: `{"phase": N}` |
| [progress.md](progress.md) | **Where we are:** what's done, what waits on the owner, what to do next. Read at the start of a session; update at the end |
| [archive/](archive/) | History, not required reading: the original brief, the guidance log and progress to 2026-10-17 |

## How to change things (every task)

Read `CLAUDE.md` first; the rules are there, and how work is done step by step is [process.md](process.md).

## Spec IDs

- Areas: each spec file names its own in its frontmatter (`AREAS` in `scripts/lib/spec-ids.ts` is held to them by a test).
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

`npm run spec:check` fails when an ID from an *earlier* phase than the current one (from `status.json`) has no test, when a test references an unknown ID, or when an ID is duplicated. IDs of the current phase without tests are listed as a to-do count; later phases are just counted. `npm run phase:exit` is the gate for leaving a phase: it also requires a test for every ID of the current phase. The `commit-msg` hook requires spec and code to change together, or a `no-spec-change:` line (ADR 046).

**Executable examples:** fenced blocks tagged `filter-example` in `spec/filters.md` list the expected matching task ids from the fixture dataset (`seedFixture`, `packages/core/src/seed/`); a test runs them all.

## Commands

| Command | What |
|---|---|
| `npm run verify` | Everything: typecheck, lint, tests, spec:check, docs:check. The definition of done |
| `npm run spec:check` | Spec ID ↔ test linkage |
| `npm run docs:gen` | Regenerate `docs/generated/*` |
| `npm run docs:check` | Regenerate and fail on any diff |
| `npm run dev` | The development server on `localhost:1420`; to reach it under another host name, list it in `CINNABAR_DEV_HOSTS` (comma-separated, `.example.net` for a domain's every host) |
