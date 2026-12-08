# Scoped review: a08d227c..0f95264d

Reviewed up to: `0f95264`

- **The sweep** (ADR 186 decision 4): `npm run perf:sweep` on 3c9b010, the range's last commit that changed more than `docs/` (0f95264 adds only docs). Its first attempt failed at a load of 48.3 from other work on the machine; run again alone on a quiet machine, it passed, both halves, desktop and phone (25.1 min). No command was over the sweep's limit.
- **The arch baseline** went from 3800 to 3747 (−53), all in `eslint/cinnabar/history-reference` (3717 → 3664). No file's count rose under any rule.
- **The 2026-12-04 review's findings:** R-634–R-640 are all fixed, and none is half fixed. B-241, the follow-up, is still open in the backlog.
- **The backlog:** B-141 left with 533859b (naming 8e55912, the code). B-227, B-228, B-222 and B-223 now say where ADR 250 designed them. B-246 and B-247 are new. B-142 is still open; it is raised under *Open questions*, because what the range built for the same tools no longer matches it.

**What the range touches:** all of Phase 8 so far (ADR 250, units 1–6):
- **Core's agent** (`packages/core/src/agent/`):
  - the runner (`runner.ts`) and its checks (`checks.ts`);
  - the tools and presets (`presets.ts`), the version gate (`gate.ts`), the ceiling (`ceiling.ts`);
  - the undo list (`undo-list.ts`), `undo`, retries (`retry.ts`) and their limits (`kept.ts`);
  - the steps (`steps.ts`, `steps/*`), the reads (`reads.ts`, `task-reads.ts`) and the words (`words.ts`).
- **Core beside it:**
  - the serial queue and change tracker, moved from the app (`serial-queue.ts`, `change-tracker.ts`);
  - `commit-hook.ts`, and revert's two fixes (`undo-rows.ts`: `rowsKept`, `completionUnits`, `wholeUnits`);
  - stale-edit writes (`operations/if-unchanged.ts`), `task-as-read.ts`, `view-list.ts`, `view-as-read.ts`;
  - the describer's new words (`describe-step.ts`, `step-events.ts`);
  - the home time zone ([DATA-42]) and ADR 251's repairs.
- **Storage:** the local tables `_agent_step` and `_agent_done` (`LOCAL_SCHEMA`, `LocalMutation`, `checkMutation`), and `newerData` (`newerDataOf`).
- **`apps/agent`:**
  - the service (`service.ts`), access (`access.ts`), sessions (`sessions.ts`), the ceiling's question (`ask.ts`);
  - tokens and settings, the command line (`args.ts`, `commands.ts`), the control socket (`control.ts`);
  - the lock, the folder, the replica, the audit log and the diagnostic log;
  - the read and write tools.
- **The app:** moved onto core's queue and tracker (`runner.ts`, `changes.ts`), the pane's reading (`panes.ts`), and the footer's agent mark.

The core of the range holds up well. The runner's checks run in the spec's order. Every write goes through a step in core. The gate, the ceiling, retries and undo are each decided in one place, and the cases they have to cover are tested. Nothing in `apps/agent` names SQL or an operation. No hole was found in the access check, the session binding or the binding of the ceiling's answer. The findings below are about duplication and records.

## Findings

#### R-641 A tool's identity is a bare string: four lookups by name, and per-tool facts kept in five tables that nothing ties together
- **Severity:** debt
- **Evidence:**
  - **The list** (`packages/core/src/agent/presets.ts:20-68`): `AgentTool.name` is a `string`, so no other table keyed by a tool's name is type-checked against it.
  - **Looking a tool up by name is written four times:**
    - core's `agentToolNamed` (`checks.ts:49-53`, which throws "…is none of the agent's tools");
    - `apps/agent`'s `agentTool` (`definition.ts:28-32`, the same lookup with its own words, called 24 times, one per definition);
    - the service's `presetRefused` (`service.ts:222`, `AGENT_TOOLS.find(…)`);
    - the audit log's `toolName` (`audit.ts:20`, `AGENT_TOOLS.some(…)`).
  - **Which tools are steps is said twice:**
    - `AgentTool.step` (`presets.ts:24`, set by `tools(…, true, …)`);
    - `AGENT_STEPS`' keys (`steps.ts:27-43`).

    The flag is read by nothing in production, only by `TEST_STEPS` (`testing.ts:700`) and its own test (`presets.test.ts:67-70`). No test compares the two lists.
  - **Other facts about a tool, each in its own table keyed by name:**
    - which tools answer without a home time zone (`ZONE_FREE_TOOLS`, `reads.ts:19`, a `Set` of literals);
    - which take a `dry_run` (`AGENT_PREVIEWS`, `steps.ts:58-64`).
  - **Each write tool writes its name twice:** in `agentTool('…')` for its definition and in `stepRequest('…', …)` for its call. For example, `apps/agent/src/writes/task-status.ts` names `complete_task` in both places, and there are 15 `stepRequest` names in all. `runner.step` types the second against `AGENT_STEPS`, but nothing ties it to the first.
  - **A mistyped or missing name fails only at run time:** `definition.ts:30`, `checks.ts:51`, or `runner.ts:185` ("…is no write tool.").
- **Canonical:**
  - **The list:** core's `AGENT_TOOLS` becomes `as const`, giving `AgentToolName` as a literal union. Each entry carries its own facts (`preset`; `zoneFree`; whether it is a step, derived from `AGENT_STEPS`, or the flag removed).
  - **The tables:** `AGENT_STEPS` and `AGENT_PREVIEWS` are typed as `{ [K in StepToolName]: … }`, so a step missing from the list, or one too many, doesn't compile.
  - **One lookup:** `agentToolNamed` is exported from `@cinnabar/core/agent` and used by the definitions, the service and the audit log.
  - **One maker for a write tool,** for example `stepTool(name, { title, description, input, … })`, which takes the name once and makes both the definition and the call.
- **Migration:**
  1. Type the list and derive `ZONE_FREE_TOOLS` and the step set from it.
  2. Key `AGENT_STEPS`/`AGENT_PREVIEWS` by the union.
  3. Replace `agentTool` and the two inline finds.
  4. Fold the 15 write tools' `write:` bodies (`writes/*.ts`) into the maker.
- **Spec/ADR:** none.
- **Guard:** the types (the literal union; mapped types over it). A tool added to the list without its step, or a step without its tool, then fails to compile.
- **Lesson:** 3, an owner that callers can't reach. Core's lookup isn't exported from the agent barrel, so `apps/agent` wrote its own.
- **Status:** fixed (0e294d3, 99be032, 34977b9: `AgentToolName` and `StepToolName` from core's list; `AGENT_STEPS` satisfies a mapped type over the step tools; one lookup, `agentToolNamed`/`findAgentTool`; `stepTool` names each write tool once, its schema held to its step's input by type, tested under `@ts-expect-error`)

#### R-642 The agent's failure lines are named three ways, and the runner's own warning about a lost answer is stripped of its words before it is logged
- **Severity:** debt
- **Evidence:**
  - **The owner:** storage's `failureKind` (`packages/storage/src/failure-words.ts:66`, ADR 232 decision 7: a failure's type and code, following its causes). `apps/agent` uses it for almost everything (`audit.ts:95`, `control.ts:98,152`, `log.ts:34`, `replica.ts:73,116`, `serve.ts:84,122`, `service.ts:372,377`).
  - **Core's runner can't import it** (`core → storage/adapter` only, `.dependency-cruiser.cjs:28`), so it writes its own, `error instanceof Error ? error.name : typeof error`, twice:
    - `runner.ts:156`, a failed job, handed to `jobFailed(job, error: string)`;
    - `runner.ts:361`, `keepAnswer`.

    A storage error's causes and code are lost on this path: `failureKind` would give `StorageWriteError ← …`, and this gives only `Error`.
  - **`settings.ts:82`** writes `error.name` a third time.
  - **"The code, else the kind" is written twice:** `service.ts:116` and `serve.ts:71` (`(error as ErrnoException).code ?? failureKind(error)`).
  - **The runner reports through two channels, and one of them drops its words:**
    - a failed job goes through `jobFailed`;
    - an answer it couldn't keep goes through `ctx.logger.warn('The agent couldn’t keep a step’s answer for its retry.', { error })`.

    The agent's logger for core is `coreLogger` (`apps/agent/src/log.ts:49-55`). It replaces every core warning with "Core reported a warning; its words aren't kept", because core's repairs may quote task text. So the line [AGENT-27] promises ("If the answer can't be kept, … the problem is logged without task text") reaches `agent.log` as an anonymous warning, with nothing to say it was an answer, or what failed.
  - **The other branch is never taken in production:** `runner.ts:157-158`, `base.logger.warn` when no `jobFailed` is given. The only production caller, `replica.ts:46`, always gives one.
- **Canonical:**
  - **One channel:** the runner's own lines (a job failed; an answer not kept) go through one hook that the machine gives, for example `report(line: CodeWords, error: unknown)`. They pass the error itself, never a name made in core. `apps/agent` writes each with `failureKind`.
  - **`coreLogger`** stays for core's other warnings, the ones that may quote text.
  - **"The code, else the kind"** becomes one helper beside `failureKind`, used by `service.ts` and `serve.ts`.
  - **`settings.ts`** uses `failureKind`.
- **Spec/ADR:** none ([AGENT-27] and [AGENT-34] already say what should happen).
- **Guard:**
  - A runner test in which `keepAnswer`'s write fails, asserting that the hook hears its line with the error.
  - An `apps/agent` test that the line reaches `agent.log` in its words.
  - A signature for `instanceof Error ? … .name` outside `failure-words.ts`.
- **Status:** fixed (f5f70e0, 98ff169: the runner's own lines through one `report`, a typed `RunnerLine`; `runnerReport` writes them in their words with `failureKind`; `failureCode`; signature `failure-named-by-hand`)

#### R-643 The limits of the undo list and of the kept answers are one rule written twice
- **Severity:** debt
- **Evidence:**
  - The rule, decision 9 and Amendment 2 point 1: newest first, the one being added counted first, past 2,500 or past 100 MB, the newest always kept. It is written twice, line for line:
    - `pruneSteps` (`packages/core/src/agent/undo-list.ts:148-151`): `let count = 1; let bytes = bytesOf(adding); own.findIndex((r) => ++count > STEPS_KEPT || (bytes += r.bytes ?? 0) > BYTES_KEPT)`;
    - `answersPastLimits` (`retry.ts:74-76`), the same loop over `_agent_done`.
  - **They order rows differently:** `pruneSteps` sorts by `seq` and id (`:147`), `answersPastLimits` by `keptAge` and id (`retry.ts:73`). The limits themselves are already one pair of constants (`kept.ts:6-9`).
  - A change to either limit's meaning, such as whether the newest counts toward the bytes, has to be made in both, and their tests are separate (`undo-list.test.ts`, `retry.test.ts`).
- **Canonical:** `kept.ts` owns the rule: `pastLimits(rows: readonly { id: string; bytes: number }[], adding: string): string[]`, given the rows newest first. Each module keeps only its own reading and order, and maps the ids it returns to its own deletes (steps) or clears (answers).
- **Guard:** one `kept.test.ts` covers the edges (2,500 with the new one; the newest alone past 100 MB). The two modules' tests keep only their ordering and their writes.
- **Status:** fixed (5e71a54: `pastLimits` in kept.ts, with kept.test.ts; each module keeps its own reading and order)

#### R-644 `apps/agent`'s tests build the same token and the same served account a dozen ways
- **Severity:** debt
- **Evidence:**
  - **A `TokenEntry` written out by hand 10 times,** each with its own id, created time and ceiling:
    - `access.test.ts:7-15`, `ask.test.ts:8-16`, `service.test.ts:28-36`, `sessions.test.ts:7-15`, `settings.test.ts:17-25`;
    - `reads/testing.ts:17-26`, `writes/testing.ts:9-18`;
    - `writes/ceiling.test.ts:22-31`, `writes/create-task.test.ts:19-28`, `writes/undo.test.ts:22-31`.

    `writes/testing.ts`' maker is called `tokenOf`, which is also the name of the production function that finds a token by its secret (`tokens.ts:27`).
  - **"A seeded account, its runner, the served tools, a call held to its schemas" is built five times:**
    - `reads/testing.ts:33-49` (`account`) and `writes/testing.ts:21-34` (`servedAccount`), which differ only in the zone and the properties;
    - three more test files build it again: `writes/create-task.test.ts:30-45`, `writes/undo.test.ts:33-49` (over `TEST_STEPS`) and `writes/ceiling.test.ts:44-60` (over HTTP).
  - **`data`/`dataOf` and `textOf` are each written three times:** `reads/testing.ts:52-53`, `writes/testing.ts:37-38`, `create-task.test.ts:46-47`, `undo.test.ts:50`.
- **Canonical:**
  - One `apps/agent/src/testing.ts`, beside core's `testing.ts`, holding:
    - `tokenEntry(overrides)`;
    - `servedAccount({ zone, properties, steps })`, with `TEST_STEPS` for undo's tests;
    - `dataOf` and `textOf`.
  - `reads/testing.ts` and `writes/testing.ts` fold into it.
  - The test maker gets a name that isn't `tokenOf`.
- **Guard:** jscpd over test files already sees part of this, but each copy is under its threshold. A reviewer item, since no check sees fixtures that are this short.
- **Status:** fixed (33abeec, 56b7179, 1f4f28c: `apps/agent/src/testing.ts`: `tokenEntry`, `servedAccount` with `testSteps`, `readsAccount`, `dataOf`, `textOf`; core's hand-written `AgentToken`s are B-248)

#### R-645 The undo's preview is worded twice, and the two say different things about the same state; the agent's and the person's undo duplicate their checks
- **Severity:** minor
- **Evidence:**
  - **The person's `cinnabar-agent undo --dry-run`** is worded in `apps/agent/src/control.ts:59-67` (`personUndoAnswer`):
    - a step's label as `- <label>`, a newer step as `NEWER_STEP`, an unreadable one as `UNREADABLE_STEP`;
    - with no steps, `NOTHING_TO_UNDO`.
  - **The tool's `undo` with `dry_run`** is worded in `writes/undo.ts:45-46`: always `UNDO_PREVIEW_TEXT` ("An undo would reach these steps…"), the steps in data only. With no steps, it heads an empty list where the person is told "Nothing to undo." [AGENT-28] says "With none to take back it answers 'Nothing to undo.'"
  - **`runUndo` and `runPersonUndo`** (`packages/core/src/agent/runner.ts:220-248`) each repeat the `n` check (`undoCountProblem`) and the dry run's listing. They differ only in the preset and `request_id` checks.
- **Canonical:**
  - **The words:** core words a preview once, for example `undoPreviewLines(steps)` in `agent/words.ts`, giving "Nothing to undo." for none. Both the control socket and the tool use it.
  - **The runs:** one `runUndo(ctx, call, o, { asPerson })` in the runner, whose first checks are skipped for the person.
- **Guard:** a core test of `undoPreviewLines` for none, a step, and a newer step. The two callers' tests then assert they use it.
- **Status:** fixed (5e71a54, 4cb8511: `undoPreviewHeading`/`undoPreviewLines`; one `runUndo`, typed by who calls)

#### R-646 A count typed on the command line is read two ways: a ceiling by a whole-number pattern, undo's `n` by `Number()`
- **Severity:** minor
- **Evidence:**
  - **A ceiling** is checked as text: `ceilingProblem` (`packages/core/src/agent/ceiling.ts:18-21`, `/^[1-9]\d*$/`).
  - **Undo's `n`** is turned into a number first: `apps/agent/src/commands.ts:177`, `Number(c.n)`, then `undoCountProblem` (`undo.ts:20-21`). The comment there says "core's rule refuses what isn't a whole number".
  - So `cinnabar-agent undo --token x 0x2` undoes 2 steps, and `1e1` undoes 10, while `token set x --ceiling 0x2` is refused.
- **Canonical:** one reader in core of a count as typed, a whole number of 1 or more, returning the number or why not. `ceilingProblem`/`ceilingOf` and the command's `n` both use it, and `undoCountProblem` stays for a number that arrives as JSON.
- **Guard:** the reader's tests for `0x2`, `1e1`, `2.0`, ` 3 ` and `0`.
- **Status:** fixed (5e71a54, 4cb8511: `typedCount` and `typedCeiling`; the command's n through it, tested)

#### R-647 Small owners `apps/agent` copies rather than imports: JSON parsing, `isRecord`, canonical JSON
- **Severity:** minor
- **Evidence:**
  - **Reading text that may not be JSON (ADR 124):**
    - Core's owner is `parsedJson` (`packages/core/src/json.ts:32`, returning `{ value } | null`). It isn't exported from core's barrel.
    - `apps/agent` writes it three times more: `service.ts:352-358`, `control.ts:107-113` (`parseJson`) and `lock.ts:30-39` (`holderIn`'s `try`).
    - `service.ts`' copy has the owner's name with another contract: it returns `unknown`, so `null` stands for both the text `null` and text that isn't JSON.
  - **`isRecord`:** `apps/agent/src/settings.ts:43` writes it again, though `@cinnabar/filter` exports it (`packages/filter/src/ast.ts:168`) and `apps/agent` may import filter.
  - **Canonical JSON:** `ask.ts:44-58` (`digestOf`) orders an object's keys itself, with `Object.keys(v).sort()`. That is core's exported `canonicalJson` (`json.ts:6-19`, ordered by `ordinal`). A call's digest then hashes its own form of it, by its own order.
- **Canonical:**
  - Export `parsedJson` (core's barrel) and use it in the three places.
  - `isRecord` from filter.
  - `digestOf` hashes `canonicalJson(args)`.
- **Guard:** jscpd can't see one-line copies. A signature for a `JSON.parse` in a `try` outside `json.ts`, or the reviewer.
- **Lesson:** 3. The owner exists but isn't exported where the caller can reach it.
- **Status:** fixed (2796816, 4575c0b: every reader of text that may not be JSON through core's `parsedJson`, the core copies too by the owner's choice; filter's `isRecord`; `canonicalJson` in `digestOf`; signature `json-read-by-hand`)

#### R-648 Records the range left: an export with no caller, a branch for "no tools yet", a limit written twice, and comments naming build units
- **Severity:** minor
- **Evidence:**
  - **`forgetToken`** (`packages/core/src/agent/undo-list.ts:158-168`) has no caller but its test (`undo-list.test.ts:190`). Unit 5's plan gave it one (`token remove`), and D198 then settled the opposite: [AGENT-25] says "Removing a token only revokes it: its steps, its counts … and its answers stay". `docs/owners.md:80` still lists it, as "forgetting a token".
  - **`generateAgentTools`** (`scripts/docs-gen/agent-tools.ts:33-34`) keeps a branch for no tools ("…the reads arrive with Phase 8's unit 5, the writes with unit 6"). `tools.test.ts` holds the list at 24.
  - **"At most 100 ids, then how many more" is written twice:** `AUDIT_IDS_MAX` (`apps/agent/src/audit.ts:23`) and `CHANGED_LISTED` (`writes/write-tool.ts:38`, whose comment says "as the audit log does").
  - **Comments naming build units, which no longer describe the code** (architecture §6):
    - `presets.ts:2` "(unit 5)… (4i)";
    - `ceiling.ts:3`, `retry.ts:3` and `undo-list.ts:3` "The runner (4i)";
    - `retry.ts:10` "unit 6's to shape" (unit 6 shaped it);
    - `describe-step.ts:50` "(but `undo`, 4i's)";
    - `index.ts:332` "the agent's reads join with unit 5";
    - `apps/agent/src/service.ts:81` "(unit 6)".
- **Canonical:**
  - Remove `forgetToken` and its test, and its words in the owners row.
  - Drop the empty-list branch.
  - Keep one constant of ids listed, read by both.
  - Reword the comments to say what the code does.
- **Guard:**
  - knip doesn't count an export used only by its test as dead: the reviewer.
  - `cinnabar/history-reference` covers R-, B- and D- numbers but not unit names. Extending it to `unit N`/`(4i)`-style references would need the owner's yes (rule 11). Recommended only if this comes back.
- **Status:** fixed (2796816: `forgetToken` gone; the empty branch gone; `IDS_LISTED`; the comments reworded)

## Open questions

- **B-142 and [AGENT-40].**
  - **What B-142 asked for:** `ruleFromRow`/`ruleValueText` moved to core "at Phase 8's start", so that `create_view`/`update_view` take drop rules as words, the editor's.
  - **What the range built** (6f-1, [AGENT-40]): the tools take drop rules as `list_views` lists them, in their stored form with option ids (`apps/agent/src/writes/views.ts:26`). They are accepted only when the app's readers read them back as given, and the parser of a rule's typed value is still the editor's alone (`packages/ui/src/logic/editor.ts:139-158`).
  - **The choice:**
    - (a) Close B-142 as settled by [AGENT-40]. *Cheapest.*
    - (b) Build it: the tools also take a rule's value as words, through core's moved parser. *Cleanest:* one parser of a rule's value for the editor and the agent, and an agent that names options by label as `create_task` does.
  - **Recommended: (a) for now,** with B-142 reworded as "when an agent's use shows it needs words": no client has yet had trouble with ids, and `list_views` gives them.
