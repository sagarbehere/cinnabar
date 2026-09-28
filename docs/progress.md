# Progress and handoff

Where development stands, what is waiting on whom, and what to do next. Keep this file current: update it at the end of every session that changes the state below. The rules themselves live in `spec/`, the reasons in `adr/`; this file only says where we are.

_Last updated: 2026-09-28, after the linger time went to 5 s (one definition: `LINGER_MS` in `packages/ui/src/logic/timing.ts`)._

## Phases

| Phase | State |
|---|---|
| 0 — Bootstrap and Evolu spike | **Done.** All six gates passed (ADR 014); G3 checked on the owner's iPhone as a PWA. |
| 1 — Core and filter, no UI | **Done.** `phase:exit` passed. Perf budget met (open a view ≈ 57 ms, re-query while typing ≈ 30 ms; baseline in `tests/perf/baseline.json`). |
| 2 — macOS app: list, detail, keyboard | **Done.** Keyboard-only E2E, Histoire stories and visual snapshots for every component; the macOS `.app` builds and runs. |
| 3 — Views, drag and drop, properties settings | **Code complete; waiting on the owner's daily use** (see below). `docs/status.json` = `{"phase": 3}`. |
| 4 — VPS relay and Hermes agent | Not started. |
| 5 — iPhone (PWA) | Not started. |
| 6 — Recurrence and notifications | Not started. |

## Phase 3: what's done

- **The view editor.** Builder, Text and SQL tabs; layout and display settings; drop/add rules with their validation check; live preview.
- **Settings.** Week start and theme; properties, with rename, type change, delete and "Inherited by subtasks"; JSON export and import; the shortcut list.
- **Sidebar views.** Pin as view, sidebar groups, and the All tasks view.
- **Drag and drop.** Re-nesting in the list, and dropping onto sidebar views with a callout and fading.
- **Changes from the owner's daily-use feedback** (all spec-first, accepted):
  - `689c933`: reopening a just-completed task removes its strikethrough ([UI-17]).
  - `52b43bc`, ADR 019:
    - the Inbox became an explicit flag;
    - Today includes due and deadline;
    - completed or misfiled tasks linger with a countdown ring (10 s at first, 5 s since 2026-09-28) ([UI-17], [UI-42]);
    - new subtasks follow the view's rules ([CMD-19]).
  - `34a12bf`, ADR 020 (supersedes parts of 019):
    - inherited fields ([DATA-31], [PROP-17]): `inbox`, `someday`, due date and deadline inherit by default;
    - Inbox, Anytime and Someday are plain filters: Inbox = `open & inbox & no do & no tags & !someday`, Anytime = `open & no do & !someday`, Someday = `open & someday`;
    - `#someday` became the `someday` field;
    - All tasks view ([VIEW-15]);
    - a new task always gets its view's explicit rules ([DROP-12]);
    - top-level context tasks are dimmed task rows, not headings ([UI-43]);
    - muted inherited chips and value sources ([UI-44]);
    - the wording "task / subtask / parent / branch" and "by top-level task" ([UI-45]).
  - ADR 021 (accepted 2026-09-28):
    - a task edited so it no longer matches the view lingers like a new task, dimmed with "→ destination", with no toast ([UI-46]);
    - moving to another view, deleting and synced changes still remove it at once;
    - the countdown pauses only while the task is being edited, not while it's selected ([UI-17]).
  - [CMD-21]: typed dates are all or nothing (no guessing from part of the input), "day after tomorrow" works without "the", and "last …" / "… ago" give past dates.
  - [UI-48]: when a selected task leaves the list, the detail pane closes and the next row is selected (owner chose closing over following, 2026-09-28).
  - [UI-04]: in a narrow window the filter pill wraps under the title instead of overlapping the date.
  - [FILT-14], [FILT-15], [UI-43] (owner's decisions, 2026-09-28): grouping by date no longer forces flat mode. In context mode a parent is repeated, dimmed, in each day group; rows are keyed `<task id>@<group>` so the cursor, clicks and screen readers tell the copies apart. Flat mode shows no parents, only a "↳" hint. Dimmed rows use style A.
  - ADR 023 (accepted 2026-09-28): views show only their matches (the "Show N completed" row, [UI-14]–[UI-16], is removed); parents show the number of open tasks below them at all levels ([UI-10]); the header shows the view's task count ([UI-04]).
  - ADR 024 (accepted 2026-09-28): no cancelled status; stored `cancelled` becomes `done` on every load/refresh, and the unedited Logbook moves to `done` ([DATA-06], [DATA-07], [DATA-33]).
  - Owner's list-editing plan (2026-09-28), all 4 steps: `⌫` delete with a descriptive Undo toast ([CMD-23]), `N` = new task below / `⌘N` = new top-level task ([CMD-22]), `⇧N` opens a collapsed parent ([CMD-19]), `⌘A` / `Esc` ([CMD-24]), "· N selected" in the header ([UI-49]). Step 2: the right-click menu ([UI-50]). Step 3: the detail pane for several tasks ([UI-51]), with tags and multi-select options added or removed across all ([CMD-25]) and mixed completion completing the open ones ([CMD-26]). Step 4: continuous inline entry replaces the new-task dialog ([CMD-27], [UI-52]); the store runs the create commands "as if" the anchor task were selected, so the real selection never moves.
  - Entry placement ([CMD-29]) and "Sort subtasks too" ([VIEW-11], off for the Inbox via [DATA-34]): the entry row sits where its task will appear; `⇧N` starts directly below the parent (first subtask, [CMD-19]).
  - ADR 022 (accepted 2026-09-28): date pickers have a month calendar built on Reka UI's `Calendar`, with `@internationalized/date` as a new direct dependency ([UI-47]). Reka handles the arrow keys and Enter; PageUp/PageDown and Home/End are ours.
- **Checks as of the 5-second linger:**
  - `npm run verify` passes: 258 unit tests, 176 E2E tests (Chromium and WebKit) and 49 visual snapshots.
  - `npm run phase:exit` passes: 251 spec IDs, 214 tested, 13 manual, 24 scheduled for later phases.
- **The macOS app** was rebuilt at `apps/app/src-tauri/target/debug/bundle/macos/CM Todo.app`.

## Waiting on the owner

1. **Two weeks of daily use of the macOS app** (a Phase 3 exit criterion), which started 2026-09-27. The owner reports bugs and design issues as they come; fix them before Phase 4.
2. **"Drop behavior matches the mocks"** is also a Phase 3 exit criterion, and it's a manual check. The known differences are listed in `design/README.md` (deviations 1–7).

## Things to watch in daily use

Known consequences of the current design. They are documented, not bugs, but they're the likely source of the next feedback.

- **Lingering after edits ([UI-46]):** every edit that takes a task out of the view now leaves it in place for 5 seconds, even while it stays selected. While working through a long Inbox that may feel slow; that's ADR 021's "revisit if".
- **Inherited dates:** subtasks inherit a parent's due date and deadline. On the parent's due day, the whole open branch shows in Today, and deadline views list the whole branch.
- **Dragging an Inbox task to Anytime doesn't file it,** because it already matches Anytime. `E`, a tag, a do date or Someday files it ([VIEW-12]).
- **Removing a task's only date or tag** sends it back to the Inbox if it was never marked processed.
- **Dropping a tagged or dated task on the Inbox** clears its tags and do date (shown in the toast; Undo reverts it).
- **The check after a drop** treats a cleared inherited field as empty. It errs on the side of refusing ([INV-26]).
- **Built-in views are migrated only if unedited.** An edited Inbox, Anytime or Someday keeps its old filter ([DATA-29], [DATA-32]).

## Bug patterns to check for (review of 2026-09-28)

Most bugs found during the Phase 3 daily-use fixes fell into these patterns. Check new work against them; the guards named here exist now.

- **A. A refresh wipes what the user is in the middle of** (drafts, confirmations). Guard: [UI-53] tests in `tests/e2e/refresh.spec.ts`, using `syncedChange()` from `tests/e2e/support.ts`. Rule of thumb: reset local UI state only when the *identity* changes (another task or property), never on a new object with the same id, and never overwrite a field that has focus. This matters more once sync (Phase 4) makes refreshes arrive at any time.
- **B. Single-task assumptions in commands that accept several** (tags replaced, mixed completion reopened). Guard: [CMD-25], [CMD-26] tests. Any command with `when: hasSelection` must loop over the selection and treat a mixed selection sensibly; single-task commands need `selection.length === 1` in `when`.
- **C. Several layers handling one key** (window shortcuts, dialogs, menus, rename, the entry row). Guard: [CMD-28] tests in `tests/e2e/keys-in-fields.spec.ts`. A component that handles a key stops it; a blur caused by removing a field must not save when Esc meant "cancel".
- **D. Races between fast input and async work** (picker highlight, entry Tab/Esc, rename Esc). Guard: queue input behind pending commands; check timing-sensitive tests with `npx playwright test <file> --repeat-each=10` before committing.
- **E. List order assumed to be tree or creation order** (Tab in the newest-first Inbox). Use the rows as drawn (`listRows`), not order keys or creation order, for anything the user sees as "above" or "below".
- **F. Spec says it, nothing checks the UI does it** (breadcrumb never shown, cancelled unreachable, hidden flat override). When a spec rule describes something visible, its test should look at the UI, not just the data.
- **G. Test data not made the way the app makes it** (fixture order keys). Guard: "test data" test in `tests/integration/fixture.test.ts`.
- **H. Code that orders or compares differently from the database** (sibling order used `localeCompare`, which ignores case; SQLite compares plain characters, and a key inserted first, like "Zz…", was drawn last). Order keys and other stored text keys are compared with plain `<`, never `localeCompare`. Guard: a unit test that the drawn order equals `ORDER BY order_key`.
- **I. One broken item stopping everything** (a view referring to a deleted property made every refresh fail, so the list froze). Anything computed for *all* views, properties or tasks must skip an item that fails, not abort. Guard: [PROP-18] test in `tests/e2e/broken-view.spec.ts`.
- **J. Detecting a change by a value that can repeat** (the store compared the Undo list's top label before and after a command; two "Set do date" in a row looked like no change, so the second edit didn't linger and the pane closed). Detect changes with a counter or identity, never with a label or other value that can recur. Testing lesson: **do things twice** — the owner found it on the second edit; every E2E flow that changes something should repeat it at least once (guard: `tests/e2e/linger-repeat.spec.ts`).
- **WebKit stalls under heavy CPU load** (clicks time out waiting for "stable"): E2E runs with 4 workers locally, and no local retries, so real races still show.

## What to do next


1. **While the daily-use period runs:** handle the owner's feedback. For each report:
   - find the cause, and change the spec first (or write an ADR for design changes, status `proposed` until the owner accepts);
   - add a test that reproduces it, fix it, run `npm run verify`, commit with the spec IDs, and rebuild the app;
   - update this file.
2. **When the owner confirms the two weeks and the drop-behavior check** (OQ-14 and OQ-17 were approved on 2026-09-28):
   - run `npm run phase:exit`;
   - set `docs/status.json` to `{"phase": 4}`, commit ("start Phase 4");
   - plan Phase 4 from `phases.md`:
     - enable sync: the onboarding flow ([UI-23]), a devices screen, the relay URL;
     - deploy the relay on the owner's VPS behind the Cloudflare tunnel (bypassed hostname, WAF rate limit, a 10-minute idle keepalive check);
     - build `apps/agent`, a headless replica plus the MCP tools in `spec/agent-api.md`, with an audit log and a systemd unit running as a dedicated user. `create_task` puts top-level tasks in the Inbox ([AGENT-10]);
     - add conflict and reparent-race integration tests, and a chaos test for the exit criterion.

     Phase 5 (iPhone) note: the right-click menu ([UI-50]) becomes a long-press menu with the same items; [UI-26] currently gives long-press to dragging, so the two need reconciling there (e.g. long-press opens the menu, press-and-move drags).

     Phase 4 needs the owner: VPS access, the Cloudflare setup, and the relay URL. Ask before assuming.

## Resuming a session

- **Read** `CLAUDE.md`, then this file, then `phases.md` and the spec files for the task at hand. Assistant memory also holds the owner's standing preferences.
- **The owner's standing decisions** (also in `product.md` and the ADRs):
  - npm, Node LTS, TypeScript 7;
  - local git only (no remote yet);
  - no Xcode or Docker Desktop; iPhone as a PWA;
  - AGPL for the app, MIT for `packages/filter`;
  - leave `/Users/sagar/experiments/finzytrack` alone;
  - opinionated only where needed: user-changeable defaults over locked behaviour, and plain view filters over hidden per-view rules;
  - say task / subtask / parent / branch, never "project".
- **Build the macOS app:** `cd apps/app && PATH="$HOME/.cargo/bin:$PATH" npx tauri build --debug --bundles app`.
- **Dev URL hooks:**
  - `?seed=fixture&today=2026-09-27`: fixture data, fixed date;
  - `?seed=large`;
  - `?linger=1500`: shorter countdowns for tests.
- **ADRs 000–024 are accepted; 025 (5-second linger) is proposed.** ADR 019 is partly superseded by 020 and amended by 021. **Open questions:** OQ-18 (a small local AI model for typed input) is deferred until after Phase 4. All others are resolved.
