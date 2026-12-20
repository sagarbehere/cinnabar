# Scoped review: 0018e79..ce6bd678

Reviewed up to: `ce6bd67`

- **The sweep** (ADR 186 decision 4): the author ran `npm run perf:sweep` alone, at `515ea4b`'s code (17aca2d..515ea4b), on a machine that never went quiet (a load of 123). The result is **UNMEASURED**, not passed. One command went over its limits on both the desktop and the phone, in its run, its undo and its redo: *Make reminder or task* (`task.toggleKind`) on every one of 10,000 tasks. It took 17.6–20.7 s to the queue's idle, and its longest task took 536–602 ms. *Someday: yes* on every task took 16.8 s in the same run (471–518 ms), and is already excused as a step that writes every task (the owner's rule, B-94/B-101).
- **The sweep, measured** (2026-12-20, at `01846d5`, alone, a load of about 3): **passed** (desktop and phone, 29.9 min). Make reminder or task on every one of 10,000 tasks: its longest main-thread task 433 ms (under 500; the 536–602 ms above was the load), 17.6 s to the queue's idle (excused as a step that writes every task, as Empty trash's 16.5 s is).
  - `ce6bd678` adds `task.toggleKind` to that excused list (`tests/perf/sweep.spec.ts:64`), under the same rule. It writes every task's kind, as Someday writes every task's flag. **That is not a finding**: the owner's rule covers it by name, and its times are still printed.
  - **The sweep must be measured again, alone, on a quiet machine, before the 0.12.0 release.** A run at a load of 123 shows neither a pass nor a regression in the other commands. I did not rerun it: the machine is shared and loaded.
- **The arch baseline:** 3729 → 3720 (−9). No file's count rose.
  - Down: `query.ts` −1, `parse.ts` −3, `signatures.ts` −2, `paths.ts` −1.
  - Removed: `copy-now.ts`'s entry (2).
- **The backlog:**
  - B-227, B-266, B-268, B-278 and B-279 left, each with its commit.
  - B-274–B-277, B-280, B-281 and B-282 were opened in the range and are still open, rightly.
  - No entry was closed without its commit.
- **The 2026-12-17 review's findings:**
  - R-719–R-734 are all marked fixed. Their fixes hold where this range touches them:
    - `storedTitle` is gone, and every reader calls `storedName`;
    - `KeptHereLabel` is the pill's one drawer;
    - settings are saved only with `HeldSettings`;
    - `askPage` is the one fetch.
  - R-725's other half is B-271, and R-730's is B-276.

**What the range touches:**
- **A task's kind** (ADR 260):
  - the column, its reader and its writer (`task-kind.ts`);
  - the filter's `kind` field and the fixed-words table (`fixedWords`);
  - `B` and the panes' Kind rows;
  - a reminder's words;
  - the agent's reads and writes, and its gate.
- **Progress on a parent** (ADR 262): the done count below each task (`belowCountsSql`), the view's *Parent shows* (`layout_opts.below`), the chip and the agent's `progress`.
- **A task's address** (B-227, ADR 250 decision 18 and its Amendment 6): `task-address.ts`, `link-outcome.ts`, `state/addresses.ts`, the deep-link linker, the web app's `/task/*` path (its headers, and the build's refusal of a `404.html`), and the agent's `web-app set`.
- **A command that copies** (ADR 144 Amendment 1): `copies` on the registry, and `createCommandCopies` as the one dispatch for a key, a palette pick and a menu item.
- **The phone's date picker** (ADR 261): `pickerSheet`, `focusSheetInstead`, and the keyboard's one measure (`followKeyboard` → `state.keyboardUp`).
- **Smaller changes:**
  - the Trash's phone bar;
  - Settings rows with a button on the phone (B-268);
  - a closed reader ending an agent command (B-278/B-279).

**What held:**
- **A task's address:** written and read only by `taskAddress` and `addressedTask`.
  - The scheme is registered from core's `TASK_SCHEME`, checked by `tests/integration/task-scheme.test.ts`.
  - The web path `/task/*` comes from `TASK_PATHS`, in `REVALIDATED_PATHS`.
  - The service worker falls back to `index.html`.
  - Opening an address goes through `openFromOutside`, as a reminder's click does.
- **Copying:** one clipboard writer (`App.vue`'s `copy`).
  - Every copy goes through `copy-now.ts` (`copyNow`, `createCommandCopies`).
  - A copy key behind typed-ahead keys says so (`notCopiedText`); ⌥C is never typed text (`typedCharacter` drops a press with Alt).
- **The kind's stored form:** one rule, `kindColumn` and `withKindAsStored`, used by the insert, the patch, the done copy and the import.
  - `tasks_v` reads it through `readKind`, and code through `kindOf`.
- **One keyboard measure:** `followKeyboard` returns `Keyboard`, and the store follows it.
  - `focusSheetInstead` is shared by the repeat builder and the date picker.
- **Progress:** the open and done counts come from one walk (`belowWalk`), and the agent and the chip read the same columns.

## Findings

#### R-735 ★ A new task's blank row has no kind, so a view filtered by `kind = task` infers an add rule "Kind → task", against [FILT-31]
- **Severity:** debt. It writes nothing wrong, since `kindColumn('task')` stores none. But the rule it shows and the plan are wrong, and they ship in 0.12.0.
- **Evidence:**
  - `blankTaskRow` (`packages/core/src/drop-rules.ts:237-258`) builds "a task with nothing set, as a view's add rules see it". It sets `status: 'open'` but has no `kind`.
  - Every task `tasks_v` reads has `kind` (`tasks-view.ts:397`, `readKind`), so in memory a blank task is not the task it will be.
  - [FILT-31] (`docs/spec/filters.md:115`) says "A task with no stored kind … matches `kind = task`".
  - **Probed** on a copy of HEAD, against `newTaskRules` and `createdInView`:
    - `open & kind = task` gives `inferred: [{kind, set, task}]`, `alreadyMatches: false`, and the created task's changes `[{kind, set, task}]`;
    - `open & kind != reminder` and `!(kind = reminder)` match, because `undefined != 'reminder'`.
  - The same blank row feeds five readers:
    - `newTaskChanges` (`new-task-in-view.ts:88`), which [CMD-10] uses;
    - `newTaskPlace`;
    - `isDropTarget` (`into-view.ts:56`);
    - the view editor's inferred rules (`newTaskRules`, [DROP-08]);
    - the rule check (`rule-check.ts:40`).
  - So the Tasks view's editor lists "Kind → task" as a rule it infers. The agent's `create_task` in such a view would report it among "the view's rules" ([AGENT-10]); that part is a suspicion, not probed.
  - `kind.test.ts:226-229` creates a task in a `kind = task` view but never checks its `changes`, so the test passes.
- **Canonical:**
  - The blank row holds every built-in as a task with nothing stored reads it: `kind: 'task'`, beside `status: 'open'`.
  - Better, derive it from the catalogue, so the next built-in can't be left out. Each settable built-in's value "as read when unset" goes beside its entry (`fields.ts`), and `blankTaskRow` spreads them.
- **Migrate:**
  - Add `kind` to the blank row, or to the catalogue's defaults.
  - Assert `changes` is `[]` for the Tasks view in `kind.test.ts:226-229`.
  - Add a test that a blank task matches `kind = task` and `kind in [task]` with no inferred rule.
- **Spec/ADR:** none. The spec already says this.
- **Guard:** a type. `TaskRow` (`packages/filter/src/evaluate.ts:33`) requires `status: Status` but not `kind`. Requiring `kind: TaskKind` there makes a hand-built row without it fail to compile. This is the class: a row built by hand for the evaluator, out of step with `tasks_v`'s columns.
- **Lesson 1:** the kind was added wherever `status` is read through `statusOf`. The one hand-built `status: 'open'` was a literal, so no search for `statusOf`/`STATUS_VALUES` found it.
- **Status:** fixed (1260029)

#### R-736 A reminder's words are decided one ternary at a time, outside their owner, in five files
- **Severity:** debt
- **Evidence:**
  - `docs/owners.md:42` puts the kind's words beside `completeVerb` in `packages/core/src/commands/task-words.ts` (`doneWord`, `reopenWord`, `countOf`, `completeVerb`, `checkboxLabel`, `completedText`, `undoCompletionTitle`, `kindTitle`). Five other places write the same pairs again:
    - `packages/core/src/agent/words.ts:101-102`: its own `completing`, `{verb: 'dismiss', done: 'dismissed'}` against `{'complete', 'completed'}`, beside `doneWord`'s `done`/`dismissed`.
    - `agent/words.ts:88-93`: `subtasksChoiceText` writes its own `['reminder', 'reminders', 'dismiss']` / `['task', 'tasks', 'complete']` and `plural(n, single, many)`, where `countOf` is the owner. It is a near-copy of `completeSubtasksQuestion` (`task-words.ts:25-39`).
    - `packages/core/src/commands/step-events.ts:84-86`: `'Undismissed' : 'Reopened'`, the past tense of `reopenWord`.
    - `packages/core/src/reminders.ts:532`: `'Already dismissed' : 'Already completed'`.
    - `packages/core/src/repeat-shown.ts:115-120`: `'Dismissed · repeats again if undismissed' : 'Done · …'` and `'Dismissed' : 'Done'`.
  - Inside `task-words.ts`, too, each function has its own `kind === 'reminder' ? …` (`:31-37`, `:69`, `:73`, `:104`, `:112`, `:138`). That makes about 15 ternaries over one vocabulary.
  - "Dismissed" as a state (a reminder that is done) is decided in two components: `TaskRow.vue:145` and `DetailPane.vue:114`, both `kind === 'reminder' && status === 'done'`.
- **Canonical:**
  - One table in `task-words.ts`, `KIND_WORDS: Record<TaskKind, {complete, completed, done, reopen, reopened, noun, nouns}>`. The helpers that exist read it, and the five places above call those helpers (`agent/words.ts` imports `countOf` and the table).
  - "Dismissed" becomes one core predicate (`isDismissed(task)`, beside `kindOf`), which the two components read through their props.
- **Migrate:**
  - Build the table, then rewrite each ternary as a lookup.
  - Fold `subtasksChoiceText`'s noun and count into `countOf`.
  - The words don't change, so the existing tests ([UI-122], [AGENT-24], [AGENT-38]) prove the move.
- **Spec/ADR:** none.
- **Guard:**
  - First, a type: `Record<TaskKind, …>`, so a third kind fails to compile wherever its words are missing.
  - Then a signature: `kind === 'reminder' ?` (and its `!==` form) outside `task-kind.ts`/`task-words.ts`, with exceptions only where a reason holds.
- **Status:** fixed (e6739bf)

#### R-737 The fixed-words fields share one table in filter, but core still keeps `status` and `kind` apart
- **Severity:** debt
- **Evidence:**
  - `2f57cdb9` made `fixedWords`/`isFixedWordsType` the one rule in filter, for checking, parsing and writing (`fields.ts:462-471`; `literals.ts:91,105-106,124`; `parse.ts:85,292,301`; `format.ts:137,160`). Core didn't follow:
    - `packages/core/src/tasks.ts:76-81`: `taskFieldProblem` checks `status` by hand ("Status must be open or done.", `STATUS_VALUES.includes`) and `kind` through `kindProblem` ("A task’s kind is task or reminder."). These are two checks and two sentence forms for one rule. Neither asks filter's `literalProblem`, which already says "open or done" and "task or reminder".
    - `packages/core/src/status.ts:5-22` and `packages/core/src/task-kind.ts:1-23` are line-for-line twins: `col`, `xIs`, `readX`, `xOf`, `knownX`. Each is a fixed-words column read with a default for none (`open`, `task`), varying only in the column, the default and the stored word.
    - `knownStatus` and `knownKind` are the same function over two word lists; the agent's gate calls both (`agent/gate.ts:62`).
- **Canonical:**
  - Make one core module for a fixed-words column (`fixed-column.ts`, say): `fixedColumn('status', 'done', 'open')` gives `is`, `read`, `of` and `known`.
  - `status.ts` and `task-kind.ts` keep only what is their own: `kindColumn`/`withKindAsStored` (decision 14), and the status's lifecycle pairing.
  - `taskFieldProblem` asks `literalProblem(field, v)` for every fixed-words field, worded once ("Status needs open or done.", "Kind needs task or reminder.").
- **Migrate:**
  - Extract the module and keep the names that exist as its instances, so callers don't change.
  - Replace the two cases in `taskFieldProblem`.
  - The import's and agent's refusals change in wording only: update their tests.
- **Spec/ADR:** none ([DATA-06] and [DATA-69] say what is refused, not the words). Check `docs/spec` for the quoted sentences before changing them.
- **Guard:**
  - First, a type: `fixedColumn` keyed by `FixedWordsType`, so a third fixed-words field is one line.
  - Then a test built from the catalogue: every `FixedWordsType` field's write check refuses a word outside `fixedWords(type)` with `literalProblem`'s text.
- **Lesson 1:** the fixed-words class was fixed in filter, where it was named, not in core's copies.
- **Status:** fixed (25a41f8)

#### R-738 Opening a task from outside reads "not live" two ways: a reminder's click calls one in the Trash "deleted", while a link tells the Trash from gone
- **Severity:** debt
- **Evidence:**
  - `packages/core/src/link-outcome.ts:20-24` reads where the task is through `readTaskWhere` (`task-as-read.ts:357-371`: live, Trash or gone), with `LINK_WORDS`: "That task is in the Trash", or "That task isn’t on this device: deleted for good, or not synced here yet".
  - `packages/core/src/reminders.ts:487-489` (`clickOutcome`) reads with `decodedTasksOf`. Any task that isn't live says `CLICK_WORDS.deleted`, "That task is deleted" (`:420`), whether it is in the Trash, purged, or not yet synced here.
  - The spec says each: [UI-110] (`docs/spec/ui.md:186`) "a task … deleted since says 'That task is deleted'"; [UI-124] (`:196`) splits Trash from gone. So one state, a task that isn't live opened from outside the list, has two readers and two wordings. ADR 250 decision 18 asks that a link open "as quick find does", the one way to open from outside (ADR 239).
  - The difference ADR 250 decision 18 makes on purpose is what a *done* task does: a link selects it, while a reminder says it is done. That stays.
- **Canonical:**
  - `readTaskWhere` is the one reading of where a task is, and `LINK_WORDS`' two sentences are the words for not live, wherever a task is opened from outside.
  - `clickOutcome` calls `readTaskWhere`. Its `deleted` kind splits into `trash` and `gone`, worded by the shared table, which moves out of `link-outcome.ts` to a module both import (or into `task-as-read.ts`).
- **Migrate:**
  - Change `ClickKind`, `CLICK_LINE_WORDS` (`session-lines.ts`) and `clickOutcome`'s tests.
  - Change [UI-110]'s sentence in the same commit.
- **Spec/ADR:** a spec change ([UI-110]). No ADR: it applies ADR 239's "one way".
- **Guard:**
  - First, a type: one `NotLive = 'trash' | 'gone'` with its words in a `Record<NotLive, string>`, which `ClickKind` and `LinkKind` both include.
  - Otherwise a reviewer item: "a task opened from outside reads its place through `readTaskWhere`".
- **Status:** fixed (3c34c0e)

#### R-739 "A done copy" has no owner: six readings in SQL and code, and the range adds a seventh
- **Severity:** debt
- **Evidence:**
  - ADR 262's done count excludes done copies by a new inline predicate, `typeof(t.repeat_of) IS NOT 'text'` (`packages/core/src/query.ts:482`). The same idea is written elsewhere:
    - `task-as-read.ts:332`: `typeof(repeat_of) = 'text' AND … typeof(copy_of) IS NOT 'text'`;
    - `tasks-view.ts:319`: `CASE WHEN typeof(t.repeat_of) = 'text' …`;
    - `series-subtasks.ts:28` (`isCopy`);
    - `repeat-shown.ts:19-22` (`isDoneOccurrence`: `repeat_of` a string, `copy_of` none, done);
    - `ids.ts:26`.
  - `docs/owners.md:66` names `done-copy.ts` as the copy's owner. It exports how a copy is written (`copyIdOf`, `writeDoneCopiesTx`) but not how a row is known to be one. Two different ideas already hide in these forms: "a copy" (`repeat_of` text) and "a series' own occurrence" (also `copy_of` none).
- **Canonical:** `done-copy.ts` exports both readings once, as SQL and as code: `isCopySql(alias)` / `isCopyRow(row)`, and `ownOccurrenceSql` / `isOwnOccurrence`. Every site above calls them.
- **Migrate:** replace the six forms. The tests that exist ([DATA-57], [UI-103], the progress tests) cover the behaviour.
- **Spec/ADR:** none.
- **Guard:**
  - A signature: `repeat_of` compared by `typeof` outside `done-copy.ts` and the projection.
  - Add the row to `docs/owners.md:66`.
- **Status:** fixed (1104893)

#### R-740 Small copies the range added (one batch)
- **Severity:** minor
- **Evidence and canonical:**
  - **`storedBelow` does nothing.** `packages/core/src/view-counts.ts:56` returns its input. It mirrors `storedCount`, which does map a choice to its stored form. Its only callers are `knownLayoutOpts` (`:83`) and the view editor. Drop it and write the choice as is, unless a stored form is planned.
  - **A progress total is computed in two layers.** Core's `progressOf` (`task-as-read.ts:148-151`) adds `done + open` for the agent. `packages/ui/src/logic/format.ts:396,401-402,407-413` adds `open + done` four more times for the chip, its label and its share, and decides there that a chip with no task below shows nothing. Export `progressOf` from core, and have `ChipCounts`' progress form carry `{done, total}`.
  - **`KindSelect.vue` copies `FlagSelect.vue`.** Both are a pane's `<select>` with a disabled "Mixed", a `form-control` with `background: var(--pane)`, and a change read back through a fixed list. One `PaneSelect` taking `{value, label}[]` and `mixed` would serve both. jscpd misses it at this size.
  - **The phone's muted subtitle is styled three times.** `TrashScreen.vue:167-171` (`.phone-count`), `ViewHeader.vue:174-180` (`.phone-line`) and `ScreenHeader.vue:78-82` (`.subtitle`) each set `font-size: var(--text-subtitle); color: var(--mute)`. One shared class in `app.css` would do.
  - **`help`'s web-app sentence makes a sample address by passing an empty id.** `apps/agent/src/commands.ts:127-129` calls `taskAddress('', origin)` and appends `<id>`, which depends on an encoded empty id leaving nothing. Give `task-address.ts` a pattern form (`taskAddressPattern(origin)` → `…/task/<id>`), or write the sentence from `TASK_PATH`.
- **Guard:** a reviewer item. None of these is a pattern a check can see without false hits.
- **Status:** fixed (df8187c)
