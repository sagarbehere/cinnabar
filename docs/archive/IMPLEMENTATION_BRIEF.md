# CM Todo — Implementation Brief for Claude Code

> A local-first, end-to-end-encrypted, cross-platform todo app with user-defined properties, arbitrary nesting, a real query language, and saved views. Owner: Sagar Behere. Brief written 2026-09-27.

---

## 0. How to use this document

This brief is the **seed**, not the living spec. Your first job (Phase 0, step 1) is to split it into the repository's `docs/` tree (§17), then **treat `docs/` as the source of truth**. After bootstrap, this file is archived at `docs/archive/IMPLEMENTATION_BRIEF.md` and never edited again.

Rules for you, the implementing agent:

1. **Never invent behavior.** If the spec is silent or ambiguous, stop and ask, or add an entry to `docs/open-questions.md` and pick the most conservative option. Say so in your summary.
2. **Spec and code change together, in the same commit.** No exceptions. §17 explains the mechanics and the CI checks that enforce this.
3. **Verify libraries against their current docs** (Evolu, Tauri, Reka UI, Kysely). APIs named here are indicative. Where reality differs from this brief, record an ADR (§17.3) and update the spec.
4. **Phase gates are real.** Do not start a phase until the previous phase's exit criteria pass (§18).

---

## 1. Product summary

A personal todo app with the calm feel of Things 3 and the power of a database:

- **Offline-first, local-first.** Every device holds the full dataset in SQLite and works without a network.
- **Platforms:** macOS, Linux, Windows (desktop via Tauri 2); iOS and Android (Tauri 2 mobile); web/PWA (nice to have).
- **Rollout order (owner's decision):** 1) **macOS, local-only**, until it works well; 2) the **Linux VPS** (relay and the Hermes agent service); 3) **iPhone**. Windows, Android and web come later or never. Don't build for later targets early, but don't make choices that block them. That's why the Phase 0 spike still checks iOS (in the simulator) and headless Node.
- **Sync** through a self-hosted relay that only ever sees ciphertext.
- **Multi-user** means separate users, each with their own data. No shared lists.
- **An AI agent (Hermes, on the owner's VPS)** fully manages tasks through an MCP server: read, CRUD, run views, create views.
- **Keyboard-first.** Everything is doable without a mouse.

### Naming (working name, final name later)

- Display name: **CM Todo** (working name). It must appear in exactly one place: `APP_DISPLAY_NAME` in `packages/core/src/app-info.ts`, which `tauri.conf.json` `productName` and window titles read at build time. Renaming later is then a one-line change.
- **Permanent, never rename:** bundle identifier `com.codemastery.todos`. It decides the macOS/iOS data and keychain locations and the App Store identity.
- Other permanent internal identifiers stay neutral and must not contain the display name: the storage/database name `todos`, the export format `codemastery-todos-export`, the MCP server name `todos`, and the agent's system user `todos-agent`.
- Repo and package names: `cm-todo` repo, `@cmtodo/*` packages. These can be renamed later at low cost.

### Principles (use these to break ties)

1. **One concept per job.** Filter = which tasks. View = filter + presentation. Task = the only unit of work; "projects" are just tasks with children.
2. **Nothing magic, nothing hidden.** Every view shows its filter. Every drop shows what changed, with Undo.
3. **Core logic outside the UI.** The UI renders and dispatches commands. All rules live in `packages/core` and are unit-tested.
4. **Boring storage.** SQLite. Plain columns and one JSON column for custom properties. No derived data is ever synced.
5. **Calm UI.** Whitespace, a serif display face, few colors. Density is not a goal.

### Non-goals for v1

- Shared or collaborative lists, permissions, or teams.
- Board and Calendar layouts. The data model must support them (§7), but only List ships in v1.
- Attachments, rich-text notes (plain text or Markdown only), time tracking.
- Import from other apps. JSON export/import of our own format **is** in scope.
- Property inheritance from parent to children.

---

## 2. Decisions already made (seed ADRs)

Create one ADR per row in `docs/adr/` during bootstrap.

| # | Decision | Why | Revisit if |
|---|---|---|---|
| 001 | Tauri 2 shell, one Vue 3 + TS codebase for desktop, mobile and web | One UI; Windows nearly free | Tauri mobile blocks a gate in Phase 0 |
| 002 | Vue 3 (not React) | The owner reads Vue | A critical library is React-only |
| 003 | Storage: SQLite on every device | Mature engine; queries are free | — |
| 004 | Sync: **Evolu** (MIT; SQLite + CRDT + E2EE + self-hostable relay), subject to Phase 0 gates. Fallback: DIY encrypted op-log sync (§14.4) | Least code for single-owner E2EE sync | Any Phase 0 gate fails |
| 005 | No app backend. Server side = relay + headless agent service only | Local-first | — |
| 006 | Filters are stored as a JSON AST and compiled to SQL. SQLite evaluates. Raw read-only SQL is an escape hatch | Don't build an evaluation engine; keep filters invertible | — |
| 007 | No Project entity. A project is a task with children; its sidebar link is a view `under(task)` | One concept | — |
| 008 | View = filter + layout + display + drop rules. Layout enum is extensible; v1 ships `list` only | Future Board/Calendar without migration | — |
| 009 | Details open in a right-hand pane on desktop, full screen on phone. Inline edit only for the title | Inline expansion caused reflow and focus bugs in the previous attempt | — |
| 010 | Hermes runs as a full replica on the VPS, using its own device identity. It holds the owner's keys | Needs full read/write | — |
| 011 | Relay sits on its own hostname behind the Cloudflare tunnel with an Access *Bypass* policy; everything else stays behind Access | Webview WebSockets can't carry Access headers; relay only sees ciphertext | — |
| 012 | Visual direction "Paper" (§13) | Chosen by owner | — |
| 013 | Keyboard: a single command registry drives shortcuts, the ⌘K palette and menus | Nothing can be mouse-only | — |

---

## 3. Repository layout (pnpm monorepo)

```
/
├─ CLAUDE.md                 # agent rules (template in §20)
├─ docs/                     # SOURCE OF TRUTH (see §17)
├─ packages/
│  ├─ core/                  # domain: schema, mutations, hierarchy, ordering, drop rules, commands (no UI, no platform APIs)
│  ├─ filter/                # AST types, text parser, SQL compiler, inverter, formatter
│  ├─ storage/               # adapter interface + Evolu adapter (+ fallback adapter if needed)
│  └─ ui/                    # Vue components, tokens.css, composables (no business rules)
├─ apps/
│  ├─ app/                   # Tauri 2 app (desktop + mobile) + web build
│  └─ agent/                 # Node service: headless replica + MCP server for Hermes
├─ infra/
│  └─ relay/                 # docker-compose for the relay, Cloudflare tunnel notes
├─ tests/
│  ├─ e2e/                   # Playwright (web build), keyboard-only flows
│  └─ fixtures/              # canonical sample dataset used by tests and docs examples
└─ scripts/                  # spec-check, doc generators
```

Dependency rule, enforced with eslint `import/no-restricted-paths` or dependency-cruiser:
`ui → core, filter` · `app → ui, core, filter, storage` · `agent → core, filter, storage` · `core → filter, storage (interface only)` · `filter → nothing`.

---

## 4. Data model

All synced tables live in the storage layer. Never sync derived data: `depth`, `ancestors`, `root_id` and child counts are computed at query time.

### 4.1 `task`

| column | type | notes |
|---|---|---|
| id | id | generated by storage layer |
| parent_id | id \| null | null = top level |
| order_key | text | fractional index among siblings (`fractional-indexing` package) |
| title | text | required, non-empty |
| notes | text \| null | plain text / Markdown |
| status | `open` \| `done` \| `cancelled` | |
| completed_at | timestamp \| null | set when status leaves `open` |
| do_date | date string `YYYY-MM-DD` \| null | "when I intend to do it". Floating local date |
| do_time | `HH:MM` \| null | optional |
| due_date | date \| null | soft target |
| deadline | date \| null | hard; shown in red |
| tags | JSON array of strings | lowercase, no `#` stored |
| props | JSON object | custom property values keyed by property **key** |
| recurrence | JSON \| null | RRULE + mode (§11). Phase 6 |
| created_at, updated_at | timestamp | |
| created_by, updated_by | text | device label, e.g. `mac-studio`, `iphone`, `hermes` |
| is_deleted | bool | soft delete (Evolu convention) |

**Dates.** Date-only fields are floating local dates, never converted to UTC. "Today" is computed in the device's local timezone and passed to queries as a bound parameter.

### 4.2 `property_def`

`id, key (stable, [a-z][a-z0-9_]*), name, type, options (JSON), default (JSON|null), show_as_chip (bool), order_key, is_deleted`

Types: `text`, `long_text`, `number`, `duration` (minutes), `date`, `boolean`, `select` (ordered options), `multi_select`, `url`.
Options for select types are `[{id, label, color}]`, in order. Order defines comparison (`priority >= P2`). Values store option **ids**, so renaming a label is safe.

### 4.3 `view`

`id, name, icon, color, filter (JSON AST), layout ("list"), layout_opts (JSON), sort (JSON), group_by (JSON|null), hierarchy_mode ("context" | "flat"), chip_props (JSON array of keys), drop_rules (JSON), pinned (bool), sidebar_group_id (id|null), order_key, is_builtin (bool), is_deleted`

### 4.4 `sidebar_group`

`id, name, order_key, is_deleted`. Headings such as "Projects" and "Saved views" are cosmetic.

### 4.5 Local-only (not synced)

UI state: expanded nodes, pane width, last view, theme override.

### 4.6 `tasks_v` (query-time projection)

A Kysely builder (a CTE if `CREATE VIEW` isn't possible in the storage layer) that exposes:

- every `task` column,
- **one column per `property_def`**, extracted from `props` and typed. For selects, add a sibling `<key>__rank` column for ordering,
- `depth`, `root_id`, `ancestor_ids`, `child_count`, `open_child_count`, `is_leaf`, computed with a recursive CTE.

This is what filters compile against, and what raw SQL views query.

---

## 5. Filter language

### 5.1 AST (`packages/filter`)

```ts
type Filter =
  | { all: Filter[] } | { any: Filter[] } | { not: Filter }
  | { field: FieldRef; op: Op; value?: Value }
  | { under: TaskId; includeSelf?: boolean }        // descendants of a task
  | { sql: string };                                // read-only WHERE fragment over tasks_v (escape hatch)
type FieldRef = string;                              // built-in name or property key
type Op = 'eq'|'neq'|'lt'|'lte'|'gt'|'gte'|'in'|'nin'|'contains'|'has_any'|'has_all'|'has_none'|'is_empty'|'not_empty'|'within';
type Value = literal | { rel: RelDate } | { rel: RelRange };
type RelDate  = 'today'|'tomorrow'|'yesterday'|'start_of_week'|'end_of_week'|'start_of_month'|'end_of_month'|{ offsetDays: number };
type RelRange = 'this_week'|'next_week'|'this_month'|{ nextDays: number }|{ pastDays: number };
```

The week start is a setting (default Monday).

### 5.2 Text syntax (Todoist-flavoured; parser with Peggy)

```
do <= today & open
do in this_week & open & (#work | #vps | priority >= P2)
under:"Todo app" & !done
deadline within next 7d
estimate < 60m & energy = high
no do & no parent            # Inbox
```

Must hold: `format(parse(text))` is canonical, and `parse(format(ast)) == ast`. Property tests cover both.

### 5.3 SQL compilation

- Compile to a parameterized WHERE clause over `tasks_v`. Never splice user values into SQL.
- Relative dates are resolved to bound parameters at query time, in the local timezone.
- `under` compiles to `id IN (recursive CTE over parent_id)`.
- The raw `sql` node is validated read-only: a single expression, no `;`, no DDL/DML keywords. It runs on a **read-only connection** where the platform allows, and parse errors surface in the editor.

### 5.4 Hierarchy display (`hierarchy_mode`)

- `context` (default): matching tasks appear under their ancestors. Non-matching ancestors are shown dimmed and non-counting.
- `flat`: matches only, with a breadcrumb under each title.

### 5.5 Inversion (used by drop and add rules)

`invert(filter, task, now) → Change[] | Uninvertible(reason)` computes the minimal change that makes `task` match.

- `all` → invert each child and merge. A conflict makes the filter uninvertible.
- `eq` → set. `has_any` or `contains` on tags → add one tag, uninvertible if there are several choices. `not` + tag → remove the tag. `within this_week` → set to today if today is in range, otherwise the start of the range. `under X` → reparent to X, appended last. `is_empty` → clear.
- `any` → uninvertible unless exactly one branch is already satisfied or the view defines an explicit rule. Numeric or date ranges without a natural point (`deadline within next 7d`) → uninvertible. Fields that can't be set (`created_by`) → uninvertible.
- Raw `sql` → always uninvertible.

The inverter has its own test table in `docs/spec/filters.md`. Every row is a spec ID (§17.2).

---

## 6. Views

- Built-in views are ordinary `view` rows with `is_builtin = true`. They can be edited but not deleted, and "Reset to default" restores them. **Built-in views must be expressible in the filter language, with no special-casing in code.**

| View | Filter | Sort / group | Drop rules (inferred unless stated) |
|---|---|---|---|
| Inbox | `open & no parent & no do & no tags` | created ↓ | clear do; move to top level |
| Today | `open & do <= today` (overdue included, marked) | group by root; manual | do → today |
| Upcoming | `open & do > today` | group by do date | do → tomorrow (explicit rule) |
| This week | `open & do within this_week` | group by do date | do → today |
| Anytime | `open & no do & !#someday` | group by root | clear do; remove #someday |
| Someday | `open & #someday` | group by root | add #someday; clear do |
| Logbook | `done | cancelled` | completed_at ↓ | status → done |

- A **project link** is created with "Pin as view" on any task. It creates `{ under: task.id }`, named after the task and grouped under the chosen sidebar group.
- `layout_opts` must be validated against the layout: `list` has none required; the future `board` requires `column_prop`; `calendar` requires `date_field`.

---

## 7. Drop and add rules

The same rules apply to (a) a task dropped onto a sidebar view, (b) a task created while that view is open, and (c) the keyboard "Move to…" command targeting a view.

- A rule is `{ field, action, value }` where `action ∈ set | set_if_empty | add | remove | clear` and `value` may be relative (`end_of_week`, `{offsetDays: 3}`), resolved at drop time.
- **Effective rules** = the inverter's output, overridden or extended by the view's explicit `drop_rules`. Explicit rules win when they touch the same field.
- **Validation (editor):** after applying the effective rules to a blank task and to the fixture tasks, the task must match the view's filter. If not, the editor shows a blocking warning.
- If a view is uninvertible and has no explicit rules, it can't be a drop target. It is faded during drag and hidden from "Move to…".
- **Feedback:** every applied drop shows a toast listing the changes, e.g. `do → Mon 28 Sep · deadline → Sun 4 Oct · Undo`. Undo is a single transaction.
- Multi-select drops apply the rules per task, in one undo step.

---

## 8. Hierarchy and ordering

- Arbitrary depth. Moving a task moves its whole subtree. Dropping a task into its own subtree is rejected.
- **Cycle safety under sync:** concurrent reparenting on two devices can create a cycle. On read, detect cycles in the recursive CTE (depth cap plus visited set). Repair deterministically: the task with the lowest id in the cycle is re-parented to its last known non-cyclic parent, or to top level. Log a warning. Write a test with two simulated replicas.
- Sibling order uses `order_key` (fractional indexing). Reordering siblings is only allowed when the view's sort is `manual`. In other sorts, dragging only changes the parent.
- **Completing a parent that has open children** asks: "Complete all 3 subtasks?" (Yes / Only this one). Default: complete all. Completing the last open child does **not** auto-complete the parent.
- **Deleting** a task soft-deletes its subtree. Undo toast. The Logbook has no trash view in v1; a JSON export is the escape hatch.

---

## 9. Properties

- CRUD in Settings → Properties (mock: "Paper — Properties"). Built-ins are listed but locked.
- The key is set at creation and editable only with a rename migration that rewrites `props` keys and every view AST that references it. That operation is atomic and has its own tests.
- **Type change:** allowed only along safe paths (text ↔ long_text, select ↔ multi_select, number ↔ duration). Other changes need "convert values" with a preview of how many values fail. Failed values are kept in `props.__orphaned` so data is never silently lost.
- **Delete:** shows how many tasks have values and which views reference the property. Views that reference it are flagged "needs repair" (red dot in the sidebar) rather than silently changed.
- The per-view `chip_props` controls which properties appear on rows.

---

## 10. Commands and keyboard

- `packages/core/commands`: every user action is a `Command {id, title, keys?, when(ctx), run(ctx, args)}`. The palette, menus, context menus and shortcuts all come from this registry. **No UI element may call a mutation directly.** It calls a command.
- `docs/generated/keyboard.md` is generated from the registry. CI fails if it's stale.
- Default keymap (macOS shown; `Ctrl` on Linux and Windows):

| Keys | Command |
|---|---|
| `⌘K` | Command palette / quick find (tasks, views, commands) |
| `N` / `⌘N` | New task below / in current view (applies add rules) |
| `⇧N` | New subtask |
| `↑ ↓` or `J K` | Move selection |
| `⇧↑ ⇧↓` | Extend selection |
| `Enter` | Rename title inline |
| `Space` or `⌘↓` | Open detail pane · `Esc` closes |
| `⌘]` / `⌘[` or `Tab` / `⇧Tab` (when not editing) | Indent / outdent |
| `⌥↑ ⌥↓` | Move among siblings (manual sort only) |
| `→ ←` | Expand / collapse |
| `X` or `⌘.` | Complete / reopen |
| `M` | Move to… (fuzzy: tasks = reparent, views = apply drop rules) |
| `D` | Set do date (natural language, chrono-node) |
| `⇧D` / `⇧L` | Due date / deadline |
| `#` | Tags |
| `P` | Priority (or any property marked with a hotkey in its def) |
| `.` | Set any property… |
| `/` | Edit current view's filter (text mode) |
| `⌘1…9` | Jump to pinned views |
| `⌘Z / ⇧⌘Z` | Undo / redo |
| `?` | Shortcut sheet |

- Pickers (date, tag, property, move) are fully keyboard-operable comboboxes, built with Reka UI primitives.
- **Undo/redo:** a command-level undo stack (inverse operations), local only.

---

## 11. Recurrence (Phase 6)

- Store `recurrence = { rrule: RFC 5545 string, mode: "fixed" | "after_completion", anchor: "do"|"due"|"deadline" }`. Use `rrule` (rrule.js).
- On completion, create the next instance: a new task that copies the title, notes, tags, props and subtree template, then shift the anchor dates. The completed instance stays in the Logbook.
- Never pre-generate a series.

## 12. Notifications (Phase 6, nice to have)

- Local notifications only, via `tauri-plugin-notification`, scheduled from `do_date + do_time` and from deadlines (morning of). Reschedule on app start and on sync.
- There is no push server. iOS background limits mean reminders fire only for tasks the device has already synced. Document this in the user-facing docs.

---

## 13. UI spec — "Paper"

The mockups live in the owner's design canvas ("Todo App Directions", row A). Export PNGs of each Paper artboard into `docs/design/` during bootstrap; the owner will provide them. Treat them as reference, and this section as normative.

### 13.1 Tokens (`packages/ui/tokens.css`, the single source)

```css
:root{
  --bg:#FBFAF7; --side:#F3F1EC; --pane:#FFFFFF; --ink:#1D1C1A; --mute:#6B675F;
  --line:#E6E2DA; --acc:#2E5BBA; --acc-soft:#E7EDF9; --row-sel:#E9EFFA; --nav-sel:#E6E2DA;
  --red:#AD3F28; --chip:#EFECE6; --star:#C98A12; --ok:#2F7D6D;
  --font-display:'Newsreader',Georgia,serif; --font-body:'Instrument Sans',system-ui,sans-serif;
  --font-mono:'JetBrains Mono',ui-monospace,monospace;
  --radius-row:8px; --radius-control:7px; --row-h:38px; --indent:28px;
}
[data-theme=dark]{ --bg:#1B1A18; --side:#151412; --pane:#201F1C; --ink:#ECE9E3; --mute:#A29D93;
  --line:#2D2B28; --acc:#86A6EE; --acc-soft:#24314F; --row-sel:#232C3D; --nav-sel:#2A2825;
  --red:#E58A73; --chip:#2A2825; --star:#E0A93A; --ok:#6FC2AE; }
```

Tailwind v4 is configured to read these variables. **No hex values in components.** Lint for it (a stylelint rule, or a grep in CI). Theme follows the system setting, with a manual override.

### 13.2 Layout (desktop)

- Sidebar 248px: Quick find, built-in views, then user sidebar groups, then "New view" and sync status.
- Main list: view title in the display serif at 38px, a date subtitle, a filter summary pill (click → view editor), and a view options button.
- Detail pane 408px, collapsible. Contents: breadcrumb, title (serif 26px), notes, When/Due/Deadline/Tags rows, a Properties section ("Edit fields"), and a footer showing the last editor ("rescheduled by Hermes 2h ago").
- Rows: circle checkbox, title, then right-aligned chips (tags in accent, deadline in red with a flag icon, `chip_props` as pills). Indent is 28px per level with a disclosure chevron in the gutter. Selected row uses `--row-sel`.
- Drag: a dashed placeholder at the origin, a floating ghost, a blue drop line at the target depth, and the target parent highlighted. While dragging over the sidebar: valid views get an outline and a callout listing the effective changes; invalid views fade to 38% with a ⊘ icon; a bottom hint pill is shown.

### 13.3 Screens for v1

1. **Main list.** Any view; mocks "Paper — Today (desktop)", "Drop a task on a view", "Drag to re-nest".
2. **Detail pane.**
3. **View editor.** Builder / Text / SQL tabs editing the same view; a Filter section, a Layout section (List active; Board and Calendar shown disabled as "later"), a Display section (group, sort, hierarchy mode, row chips), and drop/add rules with validation and a live preview. Mock: "Paper — View builder".
4. **Settings → Properties.** Mock: "Paper — Properties".
5. **Settings:** general (week start, theme), sync and devices (mnemonic, linked devices, relay URL), export/import, shortcuts.
6. **Onboarding:** create a new account (show the mnemonic and require confirmation) or restore from a mnemonic, then relay URL.
7. **Phone:** a view list screen, a view screen (large serif title, 46px rows, floating + button), task detail full screen, and a quick-add sheet with live token parsing (`tmrw 5pm #calls !p2 ~15m`). Swipe right to complete, swipe left for "Move to…", long-press to drag.

### 13.4 Component inventory (`packages/ui`)

AppShell, Sidebar, SidebarLink (drop target), ViewHeader, FilterPill, TaskList (virtualized with TanStack Virtual), TaskRow, Checkbox, Chip, DisclosureChevron, DragGhost, DropLine, DetailPane, FieldRow, PropertyEditor (one per type), DatePicker, TagInput, Combobox, CommandPalette, Toast (with Undo), ViewEditor (+ ConditionRow, ConditionGroup, RuleRow), PropertySettings, QuickAddSheet.

Every component has a Histoire story in light and dark.

### 13.5 Accessibility

The list uses the ARIA `tree` pattern (`role=tree`, `treeitem`, `aria-level`, `aria-expanded`). Focus is always visible. Hit targets are at least 44px on touch. Text contrast is at least 4.5:1.

---

## 14. Sync, security, deployment

### 14.1 Evolu integration (behind `packages/storage` interface)

- `StorageAdapter` interface: `query(kysely) → live result`, `mutate(ops[])` (one transaction), `subscribe`, `owner/mnemonic`, `export/import`. **`core` depends only on this interface.**
- Custom property values live in `task.props` (JSON). Evolu merges per column with last-writer-wins, so concurrent edits to two different custom properties on the same task conflict. Consider storing props in a separate `task_prop(task_id, key, value)` table to get per-property merging. **Decide during the Phase 0 spike and write an ADR.** Recommended: separate table.
- Encryption, key derivation and the mnemonic are Evolu's. Never log decrypted data on the agent.

### 14.2 Relay

- Self-hosted on the VPS with Docker, following Evolu's relay docs.
- Cloudflare tunnel on hostname `sync.<domain>` with an Access **Bypass** policy, plus a WAF rate limit. Everything else on the VPS stays behind Access.
- WebSockets need keepalive or reconnect (Cloudflare drops idle connections after about 100s). Verify in Phase 0.

### 14.3 Agent service (`apps/agent`)

- Node LTS with a headless storage replica (native SQLite) using the owner's mnemonic from a file readable only by a dedicated system user. Device label: `hermes`.
- Exposes MCP over stdio (preferred) or localhost HTTP. Nothing is exposed through the tunnel.
- MCP tools (thin wrappers over `core` commands):
  - `list_views`, `run_view(view, limit?)`, `query(filter_text | filter_ast | read_only_sql, limit?)`
  - `get_task(id)`, `create_task({...})`, `update_task(id, patch)`, `move_task(id, parent_id|null, position?)`, `complete_task(id)`, `delete_task(id)`
  - `create_view`, `update_view`, `delete_view`, `list_properties`
- Writes go only through `core` mutations. There is no write SQL.
- Every mutation sets `updated_by = "hermes"`, so the UI can show who changed what.
- Keep an audit log (JSON lines) of every tool call with its arguments and resulting ids.

### 14.4 Fallback sync (only if Evolu fails a gate)

- Per-field last-writer-wins op-log with hybrid logical clocks.
- Ops are encrypted client-side with libsodium (XChaCha20-Poly1305). The key is derived from the mnemonic (Argon2id).
- The relay is a dumb append-only blob store (`POST /ops`, `GET /ops?since=`) with a per-account token.
- Same `StorageAdapter` interface. About 1k lines plus tests.

---

## 15. Export and import

- JSON export of all synced tables, versioned `{format: "codemastery-todos-export", version: 1, ...}`. Import into an empty account or merge, keeping ids.
- Export is always available offline. It is the backup story alongside the relay.

---

## 16. Quality gates

- **Unit tests (Vitest)** for `filter`: parser, formatter, compiler, inverter. Include property tests (fast-check) for round-trip and for compile-then-execute against the fixture DB. Also for `core`: mutations, hierarchy, cycle repair, drop rules, commands, undo.
- **Integration tests:** two in-memory replicas syncing, covering concurrent edits, reparent races and property renames.
- **E2E (Playwright, web build):** the core flows in **keyboard-only mode**, meaning a test helper that fails if the mouse is used. Also tests for drag and drop.
- **Visual regression:** Playwright screenshots of Histoire stories in light and dark. Diffs need explicit approval (update snapshots in a separate commit with a reason).
- **Performance budget:** 10,000 tasks, depth 8. Opening a view takes under 100ms and typing into the filter box re-queries in under 50ms on an M-series Mac. There's a benchmark script, and CI warns on a >20% regression.
- **Static checks:** `tsc --noEmit` strict, eslint (with the dependency rules from §3), stylelint (no raw colors), `pnpm spec:check`, `pnpm docs:check`.
- `pnpm verify` runs all of the above and is the single definition of done.

---

## 17. Anti-drift workflow (mandatory)

The goal: **the docs describe what the code does, always.** This is enforced by tooling, not goodwill.

### 17.1 `docs/` structure

```
docs/
├─ README.md               # map of the docs; how to change them
├─ product.md              # summary, principles, non-goals (from §1)
├─ spec/
│  ├─ data-model.md        # §4
│  ├─ filters.md           # §5, including the inverter table
│  ├─ views.md             # §6, §7
│  ├─ hierarchy.md         # §8
│  ├─ properties.md        # §9
│  ├─ commands.md          # §10 (hand-written semantics; keymap is generated)
│  ├─ ui.md                # §13
│  ├─ sync-security.md     # §14
│  └─ agent-api.md         # §14.3 (tool schemas generated, prose hand-written)
├─ adr/NNN-title.md        # decisions (Context / Decision / Consequences / Status)
├─ design/                 # exported mock PNGs + notes; tokens live in code only
├─ generated/              # keyboard.md, agent-tools.md, filter-grammar.md — never hand-edit
├─ open-questions.md
├─ CHANGELOG.md            # user-visible changes, Keep a Changelog format
└─ archive/IMPLEMENTATION_BRIEF.md
```

### 17.2 Spec IDs linked to tests

- Every testable rule in `docs/spec/*.md` gets an ID written as `**[AREA-NN]**` at the start of its bullet, e.g. `**[DROP-04]** Explicit rules override inferred rules on the same field.` Areas: `DATA, FILT, INV, VIEW, DROP, TREE, PROP, CMD, UI, SYNC, AGENT, EXP`.
- Tests reference IDs in their names: `it('[DROP-04] explicit rules override inferred', ...)`.
- `scripts/spec-check.ts` (run as `pnpm spec:check`) fails when:
  1. a spec ID has no test referencing it, unless tagged `(manual)` with a line describing the manual check,
  2. a test references an ID that doesn't exist in the spec,
  3. an ID is duplicated,
  4. a spec file changed in the diff but no test changed, or code in `packages/*` changed without any spec or ADR change. This is a **warning** locally and **requires** a `no-spec-change: <reason>` line in the commit message on CI.
- **Executable doc examples:** fenced blocks tagged `filter-example` in `filters.md` include the expected matching task ids from `tests/fixtures`. A test executes all of them, so examples in the docs can't go stale.

### 17.3 ADRs

Any change to a decision in §2, any new dependency beyond a devDependency, and any deviation from the spec because of library reality → a new ADR (or supersede an old one). Status: `proposed` or `accepted` or `superseded by NNN`. **The agent may write ADRs with status `proposed` only.** The owner flips them to `accepted`.

### 17.4 Generated docs

The keymap (from the command registry), agent tool schemas (from MCP tool definitions) and the filter grammar (from the Peggy grammar with examples) are generated into `docs/generated/`. `pnpm docs:check` regenerates them and fails on any diff.

### 17.5 Design drift

- `tokens.css` is the only place colors, fonts, radii and spacing scales are defined. Lint forbids raw values in components.
- Histoire stories plus visual regression snapshots are the living visual spec. A snapshot update needs a commit message line `visual-change: <what and why>`.
- When a UI change departs from the mocks in `docs/design/`, note it in `docs/spec/ui.md` with a short "Deviation" entry. The owner updates the mock or accepts the deviation.

### 17.6 Working loop for the agent (every task)

1. Read `CLAUDE.md`, then the relevant `docs/spec/*` files and ADRs.
2. If the task changes behavior: **edit the spec first** (add or modify IDs), then tests, then code.
3. Run `pnpm verify`. It must pass.
4. Update `CHANGELOG.md` (user-visible changes) and any "Deviation" notes.
5. The commit message lists the spec IDs touched: `feat(drop): ... [DROP-04, DROP-07]`.
6. Summarize for the owner: what changed, spec IDs, open questions added.

### 17.7 Enforcement hooks

- **Git:** `lefthook` pre-commit runs typecheck, lint, `spec:check` and `docs:check` on staged scope. Pre-push runs `pnpm verify`.
- **Claude Code hook** in `.claude/settings.json` runs checks when the agent finishes a turn. Verify the exact hook schema against current Claude Code docs.

```json
{
  "hooks": {
    "Stop": [
      { "hooks": [ { "type": "command", "command": "pnpm -s spec:check && pnpm -s docs:check" } ] }
    ]
  }
}
```

- **CI (GitHub Actions):** `pnpm verify` on every push. A macOS Tauri build on tags. Add the Linux agent build in Phase 4 and iOS in Phase 5. Don't set up Windows or Android jobs.
- **PR/commit template checklist:** spec updated or `no-spec-change` given · tests reference IDs · CHANGELOG updated · ADR added if a decision changed · snapshots reviewed.

---

## 18. Phases and exit criteria

### Phase 0 — Bootstrap and spike (1–3 days)

1. Create the monorepo, `docs/` tree (§17.1), ADRs 001–013, CLAUDE.md (§20), hooks, CI skeleton, `spec:check`, `docs:check`.
2. **Evolu spike** in `spikes/evolu/`, which is thrown away afterwards. Everything runs on the owner's Mac. The point is to avoid building a macOS app on a storage layer that later fails on iPhone or the VPS. Record each gate pass/fail in ADR 014:
   - G1: works from Vue 3 inside a Tauri macOS window (reactive live query composable, about 30 lines).
   - G2: a Kysely query with a recursive CTE and a raw read-only WHERE fragment runs through Evolu's query API and re-runs live on change.
   - G3: data persists in the **iOS Simulator** (Tauri iOS) across app kill and relaunch, and restore from the mnemonic works. The real-device and storage-pressure checks move to Phase 5.
   - G4: the relay runs in Docker **on localhost** and two app instances sync through it. The Cloudflare tunnel and idle-keepalive check move to Phase 4.
   - G5: a **headless Node replica** (plain Node process on the Mac, native SQLite) syncs bidirectionally with the app using the same mnemonic. This proves the Hermes path.
   - G6: per-property merge approach decided (`props` JSON vs a `task_prop` table).
   - **Exit:** all gates pass (use Evolu), or ADR 014 says which failed and switches to the fallback (§14.4).
   - Until Phase 4, the macOS app runs **local-only**: sync is disabled by config, but data is still stored through the Evolu adapter, so turning sync on later needs no migration.

### Phase 1 — Core and filter, no UI

`packages/filter` (AST, parser, formatter, compiler, inverter) and `packages/core` (mutations, hierarchy, ordering, cycle repair, drop rules, command registry, undo) against an in-memory SQLite adapter, plus fixtures.
**Exit:** all FILT, INV, TREE, DROP and CMD IDs tested; the round-trip property tests pass; the perf benchmark meets budget.

### Phase 2 — macOS app: list, detail, keyboard

Tauri shell, tokens, AppShell, Sidebar, TaskList (virtualized, tree, context and flat modes), TaskRow, DetailPane, property editors, CommandPalette, the full keymap, undo toasts, built-in views.
**Exit:** keyboard-only E2E covers create / nest / complete / edit properties / switch views / undo. Histoire stories and snapshots exist for all components.

### Phase 3 — Views, drag and drop, properties settings

View editor (Builder / Text / SQL), Pin as view, sidebar groups, drag to re-nest, drop onto views with a callout and fading, Move to…, Settings → Properties including rename, type change and delete flows.
**Exit:** all VIEW, DROP and PROP IDs tested; drag E2E passes; drop behavior matches the mocks. JSON export/import works. **The owner uses the macOS app daily for two weeks before Phase 4 starts.** Fix what hurts first.

### Phase 4 — Linux VPS: relay and Hermes agent

Enable sync in the app: onboarding, devices screen, relay URL. Deploy the relay on the VPS behind the Cloudflare tunnel (bypassed hostname, WAF rate limit, keepalive verified with 10+ minutes idle). Build `apps/agent` with its MCP tools, audit log and systemd unit, running as a dedicated user. Add conflict and reparent-race integration tests.
**Exit:** Mac plus agent converge under a scripted chaos test (random offline periods, concurrent edits). Hermes can run `run_view("Today")`, `create_task` and `move_task` end to end.

### Phase 5 — iPhone

Phone layouts, quick-add parser, swipe actions, long-press drag, iOS build on a real device. Run the real-device storage-pressure check deferred from G3.
**Exit:** daily use on the owner's iPhone for a week alongside the Mac and Hermes, without data loss. Android is not planned.

### Phase 6 — Recurrence and notifications

§11 and §12.

---

## 19. Open decisions (defaults chosen; owner to confirm)

1. **iOS distribution cost.** Installing on your own iPhone beyond 7-day free provisioning, or using TestFlight, needs the Apple Developer Program (US$99/year). That conflicts with "everything free". Options: pay; re-sign weekly from Xcode; or use the PWA on iOS (weaker storage guarantees). **Default: free provisioning during development; decide before Phase 5.**
2. macOS builds are unsigned (Gatekeeper override on first launch) until the same decision.
3. Week starts Monday. **Default: Monday.**
4. Completing a parent: complete all subtasks by default (§8).
5. Inbox definition: `no parent & no do & no tags` (§6).
6. License. **Default: AGPL-3.0 for the app, MIT for `packages/filter`.** The owner decides.
7. Per-property merge table (G6).

---

## 20. `CLAUDE.md` template (create at repo root in Phase 0)

```md
# CLAUDE.md

## What this is
Local-first E2EE todo app. Source of truth: `docs/`. Start at docs/README.md.

## Non-negotiables
- Spec first: behavior changes edit docs/spec/* (with [AREA-NN] IDs) BEFORE code, in the same commit.
- Tests name the spec IDs they cover: it('[DROP-04] ...').
- `pnpm verify` must pass before you say you're done.
- Never hand-edit docs/generated/*. Run `pnpm docs:gen`.
- No colors/fonts/radii outside packages/ui/tokens.css.
- UI never calls mutations directly — only commands from packages/core/commands.
- `core` and `filter` never import Vue, Tauri, DOM, or Evolu (only the StorageAdapter interface).
- Every user action has a command and a keyboard path.
- Decisions: write an ADR with status `proposed`; never mark ADRs accepted.
- Unsure? Add to docs/open-questions.md and ask. Do not invent behavior.

## Commands
pnpm dev | pnpm test | pnpm e2e | pnpm story | pnpm verify | pnpm spec:check | pnpm docs:gen | pnpm docs:check | pnpm bench

## Done checklist (put in every summary)
Spec IDs touched · tests added/changed · CHANGELOG entry · ADRs · deviations from docs/design · open questions.
```
