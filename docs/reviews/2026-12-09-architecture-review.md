# Architecture review, 2026-12-09 (Phase 8, before its rollout and its exit)

This review follows [prompt.md](prompt.md), run by the owner's choice (2026-12-08) **in place of the scoped review the full run asked for** (ADR 170), so it stands in for it. It covers the code at `aa8ccec3`, most attention on what changed since the last whole-repo review (`0eb49b5e`, 2026-11-25): 472 commits, above all Phase 8's agent (ADR 250: core's step runner, undo list and ceiling, `apps/agent` with its service, sessions, tokens, bridge and installs, the downloads and their README). Priority 7 was "Readiness for Phase 8's rollout and exit (the agent, ADR 250: the owner's week with it on throwaway accounts, then its downloads attached to a public release)", and the app's undeployed 0.10.2.

Reviewed up to: `aa8ccec3`

`perf:sweep` (ADR 186 decision 4): **passed**, 25.2 min, both projects, run alone at `aa8ccec3` on a quiet machine. A first run met the Mac under another project's load (up to 52.9) and was judged UNMEASURED: it had a failure on *Empty trash*'s undo and redo, on the phone and then on the desktop; neither came back on the quiet rerun.

Ids continue the numbering: findings R-649 to R-718, questions Q152 to Q163.

**How it was done.** Six reviewers worked in parallel, read-only, on Fable (`claude-fable-5-2`, the owner's choice for this run): core, filter and storage, with core's agent runner, steps, undo list and ceiling (C); the agent, `apps/agent` (G); `apps/app`, the store and the Mac and iOS shell, with `packages/ui` (AU); `packages/ui` alone (U), **added by the owner** after AU's coverage list showed that no component had been read whole; tests and tooling, with the agent's packaging (T); spec, ADR and backlog agreement, the findings still open in earlier reports, `infra/` and readiness (S). No suite was run. C and U ran probes on core's in-memory test account from scripts kept outside the repo; T ran `spec-check.ts --no-diff`, `docs-gen.ts --check` and `docs-links.ts`, read-only, and probed three tooling functions. The merger read again, in the code at `aa8ccec3`, the cited lines of every ★ and every structural finding, reran three of the probes (C's first and third, U's) and one of its own (the size of a large note as sync encodes it), and read the cited lines of about twenty more findings; each finding's **Merger** line says what was confirmed, corrected or left as the reviewer wrote it.

**What was read** (this run's addition, from the owner's question whether a review reads everything; each reviewer listed what it read whole, in part, and by search only). It does not read everything, and this is how far each went:
- **C** read whole every product file of `packages/core/src/agent` (22 files), 34 more modules of core (the operations for tasks, tags and lists, the stale-edit check, the task and view as read, the undo rows, the queue and change tracker, settings, values, dates, quick entry, and six modules of `commands/`), six of storage and two of filter. The rest of the three packages it reached by search only: most of `commands/`, `query.ts`, `views.ts`, the repeats, reminders, imports and repairs, the filter's parser, compiler and evaluator, most of storage, and every test but two. About 1,500 lines of core that changed since `0eb49b5e` outside the agent (the diagnostics' lines, reminders, the repeat hold, the header's count) got search only.
- **G** read whole every product file of `apps/agent/src` (41 files: the service, sessions, access, tokens, the bridge, the lock, the installs, every read and write tool), its README and `install.sh`. Its tests it reached by titles and search, with parts of five read.
- **AU** read about 4,500 of its area's roughly 35,000 lines whole: the store's layers, the page's start, five state modules, and the whole Rust shell with its configs. Every larger state module, `App.vue`'s template, every component and every test of the area it reached by search only.
- **U** read the script and template of all 104 components and all 68 logic modules of `packages/ui` whole; the styles of 11 components (the other 93 scanned with one pattern); 6 of the 65 logic tests whole and the other 57 by search; one of 55 stories. `tokens.css` and the shared styles were not read.
- **T** read whole the packaging, the release and build scripts, the gates (`paths.ts`, the review, spec and owners checks, `periodic.ts`, the fast and full runs' planners) and every config; the signature files of `scripts/arch` by search only. It did not look at `tests/e2e`, `tests/visual`, `tests/perf`, `tests/chaos`, the Playwright configs' contents, `scripts/video`, the deploy scripts or the non-agent tests of `tests/sync`.
- **S** read whole the backlog, `docs/spec/agent-api.md`, ADR 250 and ADR 240, the agent's README and all of `infra/` but its lockfile; `sync-security.md` and the runbook in part; the other spec files, the earlier reports' status lines and the ADRs' statuses by search.
- **What no one read:** the larger state modules of `apps/app` whole (`app-state`, `chrome`, `editor`, `entry*`, `menus`, `overlays`, `phone-history`, `pickers`, `reminders`, `repeat-*`, `selection`, `settings`, `sync`, `sync-status`, `typing` and the rest AU lists) and `storage.ts`, `host.ts`, `download.ts`, `resume-probe.ts`, `stuck-reload.ts`; `App.vue`'s template; the styles of 93 components, `tokens.css`, `app.css` and `reset.css`; 57 of ui's logic tests and 54 stories; every test of `apps/app`; the agent's unit tests, in `apps/agent` and in core, beyond titles and parts of a few; most of core outside the agent whole (most of `commands/`, `query.ts`, `views.ts`, repeats, reminders, imports, repairs), the filter's parser, compiler and evaluator, and most of storage (`evolu/node.ts`, `open.ts`, `web.ts` among them); the e2e, visual, perf and chaos tiers and the non-agent sync tests; the signature files whole; the deploy scripts; `commands.md`, `hierarchy.md` and `properties.md` against the code; the ADRs before 230 but a few. Nothing was run in a browser, on Linux or on a device. The three scoped reviews since `0eb49b5e` read their ranges of those tiers; this review adds nothing on them, and a second copy of a concept inside what was reached by search alone is not ruled out.

They wrote 77 findings and 20 questions (G's own count line is off: its sixteen are 8 debt, 7 minor and G-16, whose items are of both; counted here from the findings). Merged: **70 findings** (R-649–R-718): **5 structural** (2 ★), **27 debt** (5 ★, one of them a suspicion), **38 minor**; **12 questions** for the owner (Q152–Q163), and six that are not the owner's (settled by reading, listed after the questions). The merges: the title's rule (C-3, U-1 and U's settling of C's suspicion: R-654, the fix core's for every writer); the downloads' release path and gate (T-1, S-5, S-4: R-652); what a stranger meets on install (G-16, S-6: R-661, with T-4 beside it as R-660); the tests' folder (T-6, G-15: R-671); a removed token's day (C-10, G-9: R-685); the service's stale header (G-12, S-12: R-690); the bound on what a token adds (S-3, C's Q-C1, G-16's last paragraph: R-650). Each finding names its reviewer ids; the text under **From** is the reviewer's, with references to other findings and questions renumbered.

**Downgraded or not confirmed.** R-658 (G-2, the lock's start time) is a suspicion no one could run; its ★ stands only if a check on Linux confirms it. R-657's ★ (C-5) is kept narrowly: a token whose name isn't one plain word, on a client that can't ask. R-649's reach is corrected: an account has a zone as soon as any build from `main` sets one, so the claim holds for strangers and for the runbook as written, not for every account. R-650 is kept structural as a decision the real account waits on, with what the relay stores per change unmeasured. R-654's suspicion (C's) is corrected by U and by probe: the app itself stores a line break. The suspicions inside R-661, R-687, R-695 and R-707 stay suspicions.

## Summary

1. **The rollout is planned before the release it needs** (R-649, R-675). The agent refuses every task tool until the account has a home time zone; the setting and its picker are on `main` alone, in no released or deployed app. ADR 250 puts the native release first; `docs/progress.md` puts unit 8 first. The same wait leaves the web app with no way to take a fix. One answer (Q152: 0.10.2 first) ends both.
2. **The downloads cannot reach a release** (R-652, R-653, R-660, R-662). The README tells a stranger to `curl` three archives and a `SHA256SUMS` from a release; the only script that makes a release uploads the `.dmg` and one file more, and `agent:package` has none of the gates every other deploy has. The runbook's two packaging commands delete each other's output, which is unit 8's first step. `install.sh`, which root runs, is not "product code" for any gate. The ARM64 download has never been loaded, and the Node a download carries is checked by its hash once, when first fetched.
3. **Phase 8's exit names a test that doesn't exist** (R-651): the chaos test with the agent as a third replica, in the phase's exit line and in ADR 250 decision 27, with no test, plan, runbook step or backlog entry.
4. **A token is bounded in tasks, not in what it adds** (R-650). A step that changes no task is never counted, nothing bounds bytes, and what an agent writes stays in the history and counts against the relay's quota, past which sync stops for every device with no remedy built. It is the one harm here that undo doesn't take back; the owner decides before the real account (Q153).
5. **A title is one line by an HTML element's habit, not by a rule** (R-654). The agent stores a line break or 200,000 characters, and so does the app's own detail pane, the phone's only title editor. The rule belongs in core, for every writer, with a reader for what is already stored.
6. **On the Mac the installation's folder is decided three ways** (R-655): `cinnabar-agent uninstall` can forget a trial folder named by `CINNABAR_AGENT_DIR`, in one case unasked. Linux names the folder in every command.
7. **At the tools' edge, answers and inputs disagree with their owners** (R-656, R-657, R-659, R-663, R-664). `create_task` answers a date property with a time as an internal JSON shape; a date property's `props` takes ISO only where the tool says "as the app's editor takes it"; core words the command that raises a ceiling without quoting the token's name; a call to an unknown tool is never audited though the spec says it is; a preset's refusal is answered outside a session.
8. **What held is most of it** (below). The agent's core has no path around `Tx`, the gate or the ceiling, and every catalogue in it is derived from one list and held by a test built from that list; every `[AGENT-nn]` but the manual one has a titled test and the spec's numbers are the code's; nothing in the code, `infra/` or the README names the owner's machines; every finding of the four scoped reviews since `0eb49b5e` is fixed in substance.

## What held

- **The agent's core** (C): no path by which the agent writes around `Tx`, the version gate or the ceiling. `AGENT_STEPS` is held to `StepToolName`, `NEWER_VALUES` to `SCHEMA`, `STEP_FORM` to a hash of `SCHEMA`, and the two-replica guard covers the new operations. `query`'s `sql_where` can reach only `tasks_v` and `json_each`/`json_tree` (`packages/filter/src/sql-grammar.ts:68-92`), so a Look token can't read `_agent_step`, `_agent_done` or another token's answers through it. The gate's strict filter reader refuses any extra key at every node. A step refused by the ceiling writes nothing, and the count survives undo (probe: used 3, a fourth refused, allowed once, all ten steps undone, used 4). Nothing in core's agent uses an API one platform alone has; dates are worked out by calendar day in the home zone whatever the process's zone.
- **The service** (G): every install command on Linux names its folder; `sh install.sh uninstall` runs with an emptied environment; the writes' inputs are held to core's by type (`TakesStepInput`); a request refused before its token is known is never audited, as [AGENT-07] says.
- **Spec, ADR and code for Phase 8** (S): 44 `[AGENT-nn]` ids, each but the manual [AGENT-18] with a titled test; the spec's tool table, ADR 250's and `AGENT_TOOLS` hold the same 24 names by preset; the numbers compared are the code's ([AGENT-37]: 8, 64, 30 min; [AGENT-07]: 90 days; [AGENT-34]: 10 MB; [AGENT-19]: 1 MB; [AGENT-30]: 100). `spec-check.ts --no-diff`: 456 ids, 441 tested, 15 manual, none to do (T).
- **Earlier findings** (S): every R-603 to R-648 reads "fixed" with its commits and none sampled was half-fixed; R-551 (B-224) and R-558 (B-143) are still rightly half; three status lines are stale (R-701).
- **The app** (AU): no number in a `setTimeout`, no `console.*` outside `errors.ts`, no silent `catch`, no `localeCompare`; every gate reads `host.ts`; the shell is held to core by tests (the log's steps and limit, the wake's 27 s end, the update file's path, the notification permissions); the home time zone is read from the schema in one place and set by one command; dev hooks are each gated on `import.meta.env.DEV`.
- **ui** (U): almost every decision in a component is a call into a tested logic module or into core (eight modules took a component's logic out behind a host a test fakes); no state is held by both the store and a component for the editor's session, the quick filter, toasts, the repeat builder or the sync and add-device dialogs; no spy but one, no private state reached into, no snapshot of structure.
- **0.10.2** (S): the *Unreleased* section names what it carries; the agent's local tables never sync; an older app reads the new setting row as unset and takes no harm (`v0.10.1`'s `settingProblem`: "A key no reader knows is no problem").
- **`infra/`** (S): the relay's install, gate, refusals, tunnel and both READMEs agree with [SYNC-10], [SYNC-20], [SYNC-23], [SYNC-25] and ADR 135; the Node pin is held to `.nvmrc` and to the agent's.
- **Open source** (C, G, AU, S): no owner machine, address, account or team id in `infra`, `apps/agent`, `packages`, `scripts`, `tests` or `apps/app/src`; the README names only `project-links.json`'s source and the bundle id, both the project's own.
- **Backlog** (S): all but three of the entries that left since `0eb49b5e` are named in a commit (the three: R-700); lesson 13's guard, a whole-repo review reading the backlog first, found R-676.

**Notes, not findings.** A git worktree of another session sits in the repository's folder (`.claude/worktrees/agent-a91ad2ebdbde77c70`, branch `b235`; still listed by `git worktree list`): it is excluded from git, but a plain `grep -r` from the root reads its copy of every file, as C's did. `newerEvoluSchema` and `open.ts`'s `newerSchema` option are test-only inside product modules of storage, where the schema is chosen; a line in `docs/owners.md` would save the next reader the question (C).

## Readiness: what holds on one system or one client (priority 7)

From S's and G's lists; the findings they point at are below.

- **The Mac only:** the bridge and `--keychain` ([AGENT-44]; refused on Linux); the signed, notarized SQLite; launchd. Not yet checked there: B-249's three (an update over a joined install, a login, a first load offline). The service is the person's own launchd agent: it needs a logged-in session and stops at logout (R-661 item 3, a suspicion as to an install over SSH).
- **Linux only:** the separate user, so a token is a real boundary only there, and only while the person's user can't `sudo` without a password. Never run: ARM64, WSL, a machine without systemd or glibc (R-660, R-661). The lock's test of a live service may not hold across a clock step (R-658, a suspicion).
- **Asking past the ceiling:** Claude Code, Hermes and claude.ai's connector ask; Claude Desktop cannot (B-250), so its ceiling is a hard stop and its user is shown the sentence of R-657. Claude Desktop on Windows is out (B-251).
- **claude.ai's connector (the remote route):** tried in the spike only; the runbook has no step for the owner's own tunnel or remote token, which B-222 names (R-676). Its safety rests on the proxy passing the public `Host`; nothing in the agent can check that.
- **Hermes:** the only 2025-11-25 session client checked ([AGENT-37]); every unit 7 check on the VPS ran on an account with no home time zone (R-649), so Hermes has not yet read or written a task through the installed service.
- **What an agent's writes can do that the app's paths prevent:** R-650 (what it adds), R-654 (a title's text, though the app's pane can too). The service has only the client's word that a person answered the ceiling's question ([AGENT-30], by design; stated in the README).
- **The owner's machines, addresses, accounts:** none in the code, `infra/` or the README (above).

## Findings

Ranked by severity, ★ first within each. Each finding's **Merger** line says what the merger confirmed; the reviewer's text follows.

#### R-649 ★ The rollout is ordered before the release that lets an account have a home time zone; until 0.10.2 the agent refuses every task tool on an account no build from `main` has touched
- **Reviewers:** S-2
- **Severity:** structural ★
- **Merger:** Also G-16's item 6 (the README never names the need; printed under R-661). **Confirmed** by the merger: `git merge-base --is-ancestor ebf2efa8 <x>` fails for the deployed web app (`b449c45`) and for 0.10.1 (`77dea68`) and holds for `aa8ccec3`, and no tag contains `ebf2efa8`; [AGENT-15], ADR 250 decision 19, its build order 2 and its *Sync impact* read as quoted (`docs/phases.md`'s Phase 8 also says "shipped with a native release"); `docs/progress.md`'s order read (item 1 ends in unit 8, item 2 is 0.10.2). **One correction of scope:** the setting syncs and an older app ignores its row, so an account has a zone as soon as any build from `main` sets one; the owner's week can run on such an account today. What S says holds for every stranger until 0.10.2 is out, and for the runbook's step as written (an account made in the deployed web app). **Depends on 0.10.2 shipping** (Q152).
- **Reviewer's severity:** structural ★ (the owner's week, and every stranger, would meet an agent that answers nothing about tasks).
- **Evidence:**
  - The rule: `docs/spec/agent-api.md:62` ([AGENT-15]: with no home time zone "every tool that reads or changes tasks or their counts (all but `get_context`, `list_properties` and `list_tags`) writes nothing and says 'Set a home time zone in Settings → General first.'").
  - The setting and its picker exist only on `main`: `ebf2efa8` is not an ancestor of the deployed web app (`b449c45`) or of 0.10.1 (`77dea68`) (`git merge-base --is-ancestor`, both fail). `docs/spec/data-model.md:147` ([DATA-42]: "an account made before it existed has none until the person chooses one"; a new account is seeded only by a build that has it). `docs/progress.md:20` lists it under "Undeployed, waiting for 0.10.2".
  - The order: `docs/progress.md:23-24` puts Phase 8 through "unit 8 (the rollout)" as item 1 and "0.10.2 on the iPhone and the Mac" as item 2. ADR 250 says the opposite: `docs/adr/250-…:74` (decision 19: "it ships with a native release, then the web app (ADR 240 decision 4), before the agent writes"), `:152` (build order 2: "with the next native release"), `:163` (*Sync impact*: "ships in a native release before the agent writes").
  - The runbook's own step can't produce a working account: `docs/runbooks.md:16` ("a **throwaway account** first, made in the app (a browser profile of its own) on the owner's relay"): the deployed web app has neither the seed nor the picker. The unit 7 checks already met it twice: `docs/reviews/2026-12-08-unit-7-plan.md:114` ("this throwaway account had no home time zone, which the service said") and `:118` ("no home time zone in this account, as on the VPS"); only 7d's check, on a local relay with an account made from `main`, read Today (`:126`).
  - The README, for a stranger, never says which app version the account's devices need, nor that a zone must be set: `apps/agent/README.md` names "time zone" once, in the Look preset's row (`:99`). `join` does say it ([AGENT-15], `tests/sync/agent-join.test.ts:78`), in words that point at a Settings row a 0.10.1 app doesn't have.
- **Canonical:** ADR 250's order: the native release that carries [DATA-42] (0.10.2), then the web app, then the rollout. The agent's first public downloads then ride the release after the week (unit 7 plan question 1, answered (a)).
- **Steps:** (1) the owner settles the order (Q152); (2) `docs/progress.md`'s *In order* and `docs/runbooks.md:16` changed to match (which app makes the throwaway account); (3) the README's *Join your account* gains one sentence: the app version the account's devices need, and that a home time zone must be set (Settings → General), with a guard line in `tests/integration/deploy-readmes.test.ts`'s `readmeMissing` values for the refusal's own words (core's constant), so the README and the refusal can't drift.
- **Spec/ADR:** none; the ADR already says it. If the owner keeps the rollout first (on a build from `main`), ADR 250's *As built* says so.
- **Guard:** the README line held by the existing README test; the order itself is a reviewer item (no check can see a plan's order).
- **Status:** fixed (0.11.0 out everywhere, the web app at f80842d, 247f64b; the README says the home zone and the version, fa6d505, held by `tests/integration/deploy-readmes.test.ts`)

#### R-650 ★ The guard rails bound how many tasks a token changes, not how much it adds: a step that changes no task is never counted, nothing bounds bytes, and what is added stays in the history and counts against the relay's quota
- **Reviewers:** S-3, C's Q-C1, G-16's last paragraph; merged
- **Severity:** structural ★
- **Merger:** **Confirmed** by reading and by probe. Read: `packages/core/src/agent/ceiling.ts:1-3,15`; [AGENT-30]'s "a step that changes no task is never refused"; `infra/relay/settings.ts:19,57-60`; `packages/core/src/sync-status.ts:30`; B-27 unbuilt. C's probe rerun (`probe-C/p3.mts`): with a ceiling of 3, six views were made after the third task (`ceiling used 3 views 13`). Measured by the merger with storage's own `changeBytes` (`packages/storage/src/evolu/size.ts`): a note of 700,000 ASCII characters is 525,050 bytes as sync encodes it, under the 640,000 limit, so one `update_task` can carry about 850,000 characters; S's "about 64 MB an hour" at the default ceiling stands. **Not confirmed** (as S says): what the relay stores for one such change, and Evolu's client at the quota beyond the status words. **Kept structural** as a decision the step to the real account waits on (Q153), not as something likely: it takes a loop, or text another device wrote that a model obeys, writing large values or many views.
- **From S-3** (The guard rails bound how many tasks an agent changes, not how much it adds to the account; what it adds is permanent and counts against the relay's quota, which ends sync for every device):
  - **Reviewer's severity:** structural ★ (the data's; needs the owner's decision before the real account). This is the one thing I found that an agent can do to an account that the app's own paths, at a person's speed, in practice cannot.
  - **Evidence:**
    - The ceiling counts tasks: `packages/core/src/agent/ceiling.ts:1-3,15` (`DEFAULT_CEILING = 100`, "A step counts the tasks it changed"); `docs/spec/agent-api.md:75` ([AGENT-30]: "a step that changes no task is never refused, so a token past its ceiling … can still write what changes no task").
    - Nothing bounds bytes or steps: the only size limit on a write is storage's per-change one, `docs/spec/sync-security.md` [SYNC-02] ("over 640,000 bytes"); `git grep -n -i "maxLength\|\.max(" -- apps/agent/src packages/core/src/agent` finds a limit only on `request_id` (`apps/agent/src/writes/write-tool.ts:37`) and the page size (`apps/agent/src/answer.ts:18`). So 100 `update_task` calls an hour, each setting notes just under the limit, are within the default ceiling: about 64 MB an hour. An Organiser token's `create_view`/`update_view`/`update_property` are uncounted and unlimited.
    - It can't be undone: ADR 250's own context (`docs/adr/250-…:16`: "Evolu keeps every change in its history for good ([DATA-37])"); `undo` writes more, it removes nothing from the history.
    - The quota: `infra/relay/settings.ts:19` (`DEFAULT_MAX_OWNER_BYTES = 100 * 1024 * 1024`), `:57-60` (`isOwnerWithinQuota: requiredBytes <= s.maxOwnerBytes`), `infra/relay/README.md:46`. Past it every device reads `packages/core/src/sync-status.ts:30` ("Relay full": "The relay holds as much as it allows for this account."). The remedy is not built: `docs/backlog.md:42` (B-27: deleting an account's data from the relay, "built only when someone asks"); for a person on someone else's relay (ADR 247, proposed) there is none but a new account.
    - Against ADR 250's principle 4 (`docs/adr/250-…:25`): "Nothing an agent does is beyond undoing for a day."
  - **Canonical:** the ceiling's owner (`agent/ceiling.ts`) counts a second thing per token and hour in the same `_agent_done` rows: the bytes a step's change set writes (as storage's own size check measures them), and steps that change no task count as steps. The person is asked past either as past the task ceiling ([AGENT-30]'s one question). One owner, one refusal form.
  - **Steps:** Q153 first (whether, and the numbers). Then: the measure in core beside `checkMutation`'s; the count in `_agent_done`; `get_context`'s "what is left"; [AGENT-30]'s words; a runner test of a token writing large notes and many views.
  - **Spec/ADR:** an amendment to ADR 250 decision 8 (proposed, the owner's) and [AGENT-30].
  - **Guard:** the runner test; a line in the README's *What to know* naming what the ceiling does not bound, if the owner declines the build.
  - **Not confirmed:** I did not measure the bytes the relay stores for one 640 KB change (encryption and history overhead), nor Evolu's client behaviour at the quota beyond the status text.
- **From C's Q-C1** (the same bound, met from the ceiling's side; its options are in Q153):
  - Should anything bound the writes that change no task? [AGENT-30] says "a step that changes no task is never refused", and the code does exactly that: with a ceiling of 3, the probe made six views after the third task (`p3.mts`), and `create_view`, `update_view`, `delete_view` are never counted. A runaway Organiser token can make or delete views without limit, each change up to the sync limit (640,000 bytes, `packages/storage/src/evolu/size.ts`), and sync keeps every change's history: undo takes the views back but not the bytes on the relay or the other devices. Likewise `update_task` rewriting one task's notes counts one task a step: 100 rewrites an hour of up to 640,000 bytes each.
- **From G-16** (its last paragraph; the rest is R-661):
  - **What an agent's writes can do that the app's paths prevent (the service's side; the steps are C's):** a step that changes no task is never held by the ceiling ([AGENT-30], by design), so an Organiser token can create, pin, change and delete views, and rename a select's options, without limit and without the person being asked; each is undoable for a day. A remote token may be Organiser (the owner's answer, ADR 250 question 1). The service has only the client's word that a person answered the ceiling's question ([AGENT-30], by design): on the Mac a client that can read its own token file can answer it itself (decision 7, stated in the README).
- **Status:** first part fixed in 6aac5fc (a step that changes no task counts one; ADR 250 Amendment 3); the bytes fixed by the commit after 7662e50 ([AGENT-45], ADR 250 Amendment 4, D215; its design reviewed in `docs/reviews/2026-12-09-r650-bytes-plan.md`)

#### R-651 Phase 8's exit asks for a chaos test with the agent as a third replica; no such test, plan or runbook step exists
- **Reviewers:** S-1
- **Severity:** structural
- **Merger:** **Confirmed** by reading: `git grep -il agent aa8ccec3 -- tests/chaos` is empty; `docs/phases.md:83`'s exit line, ADR 250 decision 27 and build order 8 as quoted; `docs/runbooks.md:14-22` has no chaos step and no export-first step. What the test is, is Q157.
- **Reviewer's severity:** structural (blocks the exit; nothing schedules it).
- **Evidence:**
  - The requirement, three times: `docs/phases.md:83` ("**Exit:** the Mac, the phone and the agent converge under the chaos test, the agent as a third replica"); `docs/adr/250-the-agent-phase-8-design.md:88` (decision 27: "the chaos test passing with the agent as a third replica, and an export of the real account taken first"); `:158` (build order 8).
  - No test: `git grep -i agent -- tests/chaos` finds nothing. `tests/chaos/replicas.test.ts:1-30` drives devices through core's operations (`createTask`, `moveTasks`, …) from `tests/chaos/kit.ts`; no replica there is an agent runner, a token, a step or an `undo`. `tests/chaos/browsers.spec.ts` is two browsers.
  - No plan: `docs/reviews/2026-12-08-unit-7-plan.md:7` lists unit 8 as "attaching the downloads to a release, the owner's installs …, Hermes and Claude Code end to end ([AGENT-09]); the CHANGELOG entry"; the chaos test is not in it. `docs/runbooks.md:14-22` (*The agent on the owner's machines*, "unit 8 follows this") has no chaos step, no export-first step and no step for the real account beyond "only once the owner says so" (`:16`). `docs/runbooks.md:43-45` (*The chaos tests*) names the core and browser tests only. `docs/progress.md:23` names "unit 8 (the rollout)" with B-246 and B-249 before it, not this. `docs/backlog.md` has no entry.
  - What exists is the two-replica layer only: `tests/sync/agent-writes.test.ts:304-310` (each write tool against a phone's edit), `tests/sync/agent-undo.test.ts:40-141`.
- **Canonical:** one chaos kit (`tests/chaos/kit.ts`), with a third device that is core's agent runner (`createAgentRunner`, `packages/core/src/agent/runner.ts`) over its own replica: its random actions are tool steps by name and input (`runner.step`), plus `undo`, run between the other devices' offline edits; convergence checked by the kit's own `checkConverged`. Not a second chaos harness beside it.
- **Steps:** (1) decide what "the agent as a third replica" means (Q157: core's runner in the kit, or the served agent over HTTP); (2) add the device to the kit and its seeds to `replicas.test.ts`/`recurring.test.ts`; (3) add the step to `docs/runbooks.md`'s chaos section and to the agent's section (when in the week it runs, where its pass is recorded); (4) write decision 27's other two gates into the same runbook section (the week's start and end, the export taken first), since the runbook is what unit 8 "follows".
- **Spec/ADR:** none new; ADR 250's *As built* gains the line when built. [SYNC-06] already names "a scripted chaos test".
- **Guard:** the test itself; `phase:exit` cannot see a missing test for an exit sentence, so a reviewer item at the exit (the exit line read against the runbook's recorded checks, as R-550 asked of Phase 7).
- **Status:** the plan in `docs/reviews/2026-12-09-unit-8-plan.md` (design-reviewed); the test built in the commit that records this (`tests/chaos/agent.test.ts`), and the gates in `docs/runbooks.md`; the test passing long on the real account's commit is gate 3

#### R-652 The agent's downloads have no path onto a release and no gate, and the runbook's two packaging commands destroy each other's output
- **Reviewers:** T-1, S-5, S-4; merged
- **Severity:** structural
- **Merger:** T-1 and S-5 are one finding seen from the tooling and from the ADRs; S-4 is its first symptom, the one unit 8 meets on its first step. **Confirmed** by reading: `scripts/release-mac.ts:84-93` creates and uploads `[dmg, latest]` alone, and `grep -i agent` over `scripts/release-mac.ts`, `scripts/lib/release-mac.ts` and `scripts/lib/gh.ts` is empty; `scripts/agent-package.ts:44` (`rmSync(out, …)`) and `:69` (`SHA256SUMS` of this run's archives), and no `deployProblem` or `headDeployGate` in it; `docs/runbooks.md:17-18` as quoted; `apps/agent/README.md:15-23`'s release URLs. **S-4 before unit 8; the rest before the downloads go public** (Q155).
- **From T-1** (The agent's downloads have no path onto a release, and no gate):
  - **Reviewer's severity:** structural (before unit 8)
  - **Evidence:**
    - ADR 250 says the downloads are "attached to every release" (`docs/adr/250-the-agent-phase-8-design.md:92`); the
      README every download carries tells a stranger to `curl` them from
      `…/releases/download/v$v/cinnabar-agent-$v-$t.tar.gz` and `…/SHA256SUMS` (`apps/agent/README.md:15-23`).
    - The only code that makes or fills a release uploads two files: `scripts/release-mac.ts:84-93`
      (`files: [dmg, latest]`, then `releaseUploadArgs(APP_VERSION, [dmg, latest])`, then publish). Nothing in
      `scripts/release-mac.ts`, `scripts/lib/release-mac.ts` or `scripts/lib/gh.ts` names the agent (`grep -i agent`: none).
    - `scripts/agent-package.ts` checks nothing the other deploys check: no `deployProblem` (branch, clean tree, pushed
      HEAD), no `headDeployGate` (a passed full run), no `built-from` record, no `publishProblem`. `release-mac.ts:60-63,
      97-98` and `deploy-web.ts` do. A dirty tree is only labelled, in the build's facts (`scripts/lib/build-info.ts:28`,
      compiled in at `scripts/lib/agent-package.ts:115`).
    - `scripts/agent-package.ts:44` deletes all of `dist/agent` at each run, and `:69` writes `SHA256SUMS` for that run's
      archives alone. The runbook's two commands in a row (`docs/runbooks.md:17`: `--target linux-x64`, then
      `--target darwin-arm64`, "They land in `dist/agent/` with `SHA256SUMS`") leave only the Mac archive and a
      `SHA256SUMS` of one line; the next step (`docs/runbooks.md:18`) copies the Linux archive that is then gone.
    - The agent's version is the app's (`archiveName(APP_VERSION, …)`, `scripts/agent-package.ts:50,64`), and a release
      must be newer than the last (`versionProblem`, `scripts/release-mac.ts:61`), so the three archives can only join a
      release made by a Mac release of the same version.
  - **Canonical:** one owner of "a release's files". `release:mac`'s build step also makes the three archives and
    `SHA256SUMS` (from the same commit, under the same gates, into `RELEASE_DIR`), and `--publish` uploads them with the
    `.dmg`; `agent:package` stays as the by-hand maker for the owner's installs, and writes into `dist/agent` without
    deleting other targets' archives (`SHA256SUMS` rewritten over every archive present).
  - **Migration:** (1) `scripts/lib/release-mac.ts`: a `releaseFiles(version)` list (dmg, `latest.json`, each
    `archiveName`, `SHA256SUMS`), used by create, upload and the "is missing" check; (2) the build step calls the
    packaging functions after the `.dmg`; (3) `agent-package.ts` drops the `rmSync(out)` for a per-target replace, or
    refuses `--target` when asked for a release; (4) the runbook's two lines follow.
  - **Spec or ADR:** [AGENT-42] gains "attached to the release `v<version>` with `SHA256SUMS`"; ADR 219's amendment (the
    Mac release's steps) names the agent's files. See Q155 for whether an agent-only release is wanted.
  - **Guard:** a unit test in `scripts/lib/release-mac.test.ts` that the files published are exactly `releaseFiles`, and
    a test in `tests/integration/deploy-readmes.test.ts` that each URL the README writes is `archiveName`/`SHA256SUMS`
    under the source link (today it holds only `links.source`, `deploy-readmes.test.ts:83`).
- **From S-5** ("The agent in the release set" is stated as decided and has no release step, and `agent:package` has none of the gates every other deploy has):
  - **Reviewer's severity:** debt (unit 8's work, but nothing lists what it must hold; left as is, a download can be built from an unreviewed tree and attached by hand).
  - **Evidence:**
    - The claim: `docs/adr/240-…md:3` ("amended by ADR 250 (the agent in the release set)"); `docs/adr/250-…:57` (decision 11: "ships in every release as the apps do (ADR 240's release set)"); `docs/spec/agent-api.md:20` ([AGENT-42]: "with a `SHA256SUMS` beside the downloads"); `apps/agent/README.md:15-23` (the release's URLs).
    - No step: `grep -i agent scripts/release-mac.ts scripts/lib/release-mac.ts scripts/lib/version-bump.ts scripts/testflight.ts` finds nothing; `docs/runbooks.md:83-91` (*Mac releases*, five steps) names no agent download.
    - No gates: `scripts/agent-package.ts:32-69` reads no git state and no run log; `git grep -n "full run\|pushed" -- scripts/lib/agent-package.ts` is empty. Compare `scripts/lib/deploy-web.ts:72-77` (main only, committed, pushed) and `docs/runbooks.md:88` (`release:mac` "refuses what the other deploys refuse and a version not newer than the latest release's").
  - **Canonical:** one release gate (`scripts/lib/deploy-web.ts`'s tree-state check and ADR 205's run-log check, already shared by `release:mac`, `deploy:relay`, TestFlight) asked by the step that publishes the agent's downloads; the publish itself part of `release:mac -- --publish`'s release (one GitHub release holds the `.dmg`, `latest.json`, the three archives and `SHA256SUMS`), so the README's URL form is true by construction.
  - **Steps:** unit 8's plan names: the gate, the publish, a data check for the agent's update over a joined install (B-249 holds the Mac's by-hand part), the CHANGELOG entry, the root `README.md` (which does not mention the agent today: `grep -i agent README.md` is empty).
  - **Spec/ADR:** [AGENT-42] gains how the downloads are published; ADR 240's *As built*.
  - **Guard:** the README test already holds `links.source`; add the release's file names from `archiveName` so the README's `curl` lines and the publish can't differ.
- **From S-4** (The runbook's two packaging commands destroy each other's output):
  - **Reviewer's severity:** debt (the first step of unit 8, as written, fails or checks nothing).
  - **Evidence:** `docs/runbooks.md:17`: "`npm run agent:package -- --target linux-x64` for the VPS; for the Mac … `npm run agent:package -- --target darwin-arm64` … They land in `dist/agent/` with `SHA256SUMS`." `scripts/agent-package.ts:44` (`rmSync(out, { recursive: true, force: true })`) empties `dist/agent` at each run and `:69` writes `SHA256SUMS` for that run's archives only. Run in the runbook's order, the Linux archive is gone when `docs/runbooks.md:18`'s `scp dist/agent/cinnabar-agent-<v>-linux-x64.tar.gz dist/agent/SHA256SUMS` runs; run with a copy in between, the `SHA256SUMS` beside the Linux archive is the Mac's, and `sha256sum -c SHA256SUMS --ignore-missing` verifies no file.
  - **Canonical:** the script's own default: one run for every target (no `--target`), one `SHA256SUMS` for the set, as a release will need (`apps/agent/README.md:21-23` downloads one `SHA256SUMS` for all).
  - **Steps:** the runbook's line becomes one command with the Mac's variables set; or `--target` taken several times. If single-target runs must coexist, the script removes only its own target's archive and rewrites `SHA256SUMS` from every archive present.
  - **Spec/ADR:** none. **Guard:** `scripts/lib/agent-package.test.ts` gains the case if the script changes; the runbook is prose (reviewer).
- **Later (the review of 9c3b197, its first part's fix, note F2):** downloads now stay between runs, so `SHA256SUMS` may vouch for a same-version archive an earlier run built at another commit or from a dirty tree; the release's part builds every target in one gated run, or checks each archive's build record before summing.
- **Status:** fixed: its first part, S-4, in 9c3b197; its rest by ADR 253's `release:agent` (the owner replaced Q155's answer, 2026-12-09) in the commit after fe02460, with R-692's guard and R-695 (in part)

#### R-653 "Product code" for the gates leaves out code that ships and runs as root (`install.sh`, the README a guard holds, the packager, `infra/relay`)
- **Reviewers:** T-2
- **Severity:** structural
- **Merger:** **Confirmed** by reading `isCode` (`scripts/lib/paths.ts:103-110`: a package's or app's `src/`, `tokens.css`, an app's `index.html`, the Tauri shell, nothing else), `scripts/arch/collect.ts:68-76,180-188` (the tools run on `apps packages scripts tests`; of `infra/` only its Markdown), and `aa8ccec3`'s own change (`apps/agent/README.md` and docs). T's list of `isCode`'s readers was not re-read one by one. **Kept structural:** with Phase 8, files that ship from outside `src/` became a class, one of them run by root on a stranger's machine. It widens a gate, so it is the owner's yes (Q159). **Before the downloads go public.**
- **Reviewer's severity:** structural
- **Evidence:** `isCode` (`scripts/lib/paths.ts:103-110`) is `packages|apps/*/src/**`, `tokens.css`, an app's
  `index.html` and the Tauri shell. Probed (`tsx -e` on the function): `apps/agent/install.sh` **false** (every
  download carries it; on Linux it runs under `sudo` and decides whether root runs the installer,
  `apps/agent/install.sh:19-26`), `apps/agent/README.md` false, `apps/agent/package.json` false (what the bundle
  holds), `infra/relay/relay.ts`, `infra/relay/install.sh` false (the relay that is deployed), `scripts/lib/agent-package.ts`
  false (it sets a download's modes, owner and signature).
  Everything that asks "did product code change?" reads this one function, so each leaves those files out:
  - the review gate: `gateProblems` and `coveringHeads` (`scripts/review/lib.ts:118-126,133-134`): a push that changes
    only `install.sh` needs no review;
  - spec-with-code: `checkDiff` (`scripts/spec-check/lib.ts:195,205`);
  - the scoped review's counter: `productCommits` (`scripts/arch/periodic.ts:66`);
  - the owner map's reverse rule (`scripts/docs-check/owners.ts:133-134`).
  And `arch:check`'s tools are started on `apps packages scripts tests` (`scripts/arch/collect.ts:71-74,103-106,
  126-129`), its signatures on `SOURCES` (`collect.ts:180-188`: of `infra/` only `**/*.md`): `infra/relay/*.ts` has no
  size limit, no `catch-to-fallback`, no jscpd, no history-reference rule.
  The last commit shows the effect: `aa8ccec3` changed `apps/agent/README.md` and docs only; it was reviewed by habit
  ("7e review 3"), not because the gate asked.
- **Canonical:** `isCode` is the one definition (keep it), and it says what ships: an app's files a download or a
  deploy carries, by a list derived from the packager's own layout (`LAYOUT.installScript`, `LAYOUT.readme`,
  `scripts/lib/agent-package.ts:72-78,214`) and `infra/relay/**` but its README and lockfile; the packaging modules
  (`scripts/lib/agent-package.ts`, `node-pin.ts`) count for the review gate. `arch:check`'s tools take `infra` too.
- **Migration:** (1) `isCode` + its table of cases in `scripts/lib/paths.test.ts`; (2) `collect.ts`'s four tool calls
  and `SOURCES` gain `infra`; ratchet whatever `infra/relay/*.ts` then counts (fix, don't baseline, if small);
  (3) `docs/process.md`'s "Review before a push" sentence.
- **Spec or ADR:** ADR 046/047's definition is amended (Q21's "the Tauri shell carries security behaviour" is the same
  reason): an ADR amendment, the owner's yes (rule 11: it widens a gate; the measured case is the root-run script).
- **Guard:** a test that every file `stageTarget` copies from the repository (`LAYOUT`) and every file
  `deploy:relay` sends (`scripts/lib/deploy-relay.ts:59`) is `isCode`: the list derived, never written again.
- **Status:** fixed in 6298755 and the commit after it (`isCode` names what ships from outside a `src`; `arch:check`'s tools read `infra`, its code under the size limits, `catch-to-fallback` and the general signatures (`INFRA_CODE`; not type-checked: B-257); ADR 047's amendment; guards `scripts/lib/paths.test.ts`, the relay's files derived from the deploy's copy, and `scripts/arch/arch.test.ts`); the list made derived, the modules that make a download and what they read, in 270e786 (R-721 of `2026-12-17-scoped-review.md`)

#### R-654 ★ What a title may hold is unruled past "not empty": the app's detail pane (the phone's only title editor) and the agent both store a line break, a tab or 200,000 characters; "a title is one line" lives in one component's input handler
- **Reviewers:** C-3, U's settling of C-3, U-1; merged
- **Severity:** debt ★
- **Merger:** **Confirmed** by rerunning both probes (`probe-C/p3.mts`: `create_task` stored `"line one\nline two\ttab"` and a 200,000-character title, its undo answer carrying the break inside one "line"; `probe-U/p1.mts`: `task.rename` stored `"line one\nline two\tend"` and 200,000 characters, and *Pin as view* named a view `"Trip\nto Oslo"`) and reading `packages/core/src/tasks.ts:72,96`, `DetailPane.vue:68-85,106-114`, `EntryField.vue:308-316`, `logic/one-line.ts:5-10`, `operations/views.ts:321` and [UI-68]. **C's suspicion is corrected by U:** the agent and an import are not the only paths; a person pasting into the pane's title is one today. So **the fix is core's, for every writer** (a title, a view's name, a group's name, an option's label, a property's name), with the reader that collapses what is already stored; a fix in the agent's input reader would leave the app's path open. Not tried in a browser: that a paste into that `<textarea>` keeps its line breaks (the element's standard behaviour; nothing between it and the command changes the text). The rule is Q154; where the pane flattens (U's Q-U1) follows from [UI-68] and is not the owner's. **Before the real account.**
- **From C-3** (What a title may hold is unruled past "not empty": the agent stores a line break, a tab or 200,000 characters):
  - **Reviewer's severity:** debt ★ (the data holds it on every device; every one-line surface then meets it).
  - **Evidence (confirmed by probe `p3.mts`):** `create_task { title: "line one\nline two\ttab  " }` is done and stored as `"line one\nline two\ttab"`; a title of 200,000 `x` is done; `create_view { name: "V0\nsecond line", … }` is done.
    - The only rule: `packages/core/src/tasks.ts:71-72` (`A task needs a title.`: empty or blank); a view's name likewise (`A view needs a name.`).
    - Surfaces that assume one line: `packages/core/src/title-text.ts:9-15` (`quotedTitle` cuts at 30 characters but keeps a line break inside them); the agent's undo answer, "a line per step" (`packages/core/src/agent/words.ts:56`, `agent/undo.ts:91-92`): the probe's answer held `"New task “line one\nline two\ttab  ”: undone."` as one of its lines, so a title makes extra lines in an answer whose first line says each line is a step; every toast and label made from a title.
    - The label also quotes the title untrimmed (`"…tab  ”"`) while the row holds it trimmed: `agent/steps/create-task.ts:178` passes `task.title` as given.
    - **Suspicion, not confirmed:** that the app's own inputs can't produce a line break (the entry row and the row editor are single-line inputs). I did not read `packages/ui`; reviewer AU can confirm. An import can store one today either way.
  - **Canonical approach:** one rule for one-line text in core, beside `validatePatch`: either normalise (whitespace runs, line breaks included, to one space, as a single-line input does) or refuse; applied by every writer (a title, a view's name, a sidebar group's name, an option's label, a property's name), with a tolerant reader for what sync or an older import stored (`quotedTitle` and the row read it collapsed). Whether there is a longest title is the owner's (Q154).
  - **Migration:** spec IDs in `docs/spec/data-model.md`; `titleProblem` or `oneLine()` in core; the writers; `stored-readers.test.ts` gains the reader's case (§4 rule 3: a rule only the writer checks isn't enforced); the agent's schemas say it.
  - **Spec or ADR:** a spec change ([DATA-nn]) and the owner's choice between normalise and refuse (Q154); an ADR if a length limit is chosen.
  - **Guard:** `stored-readers.test.ts`'s pairing (every write check has a reader test) covers it once the rule is a named `…Problem`.
  - **Lesson:** 6 (a rule only the writer checks) in a new form: here the "writer" that kept the rule was the HTML input, not core, so no check existed to pair with a reader; lesson 6's guard starts from named checks and can't see a rule that was never written down.
- **From U's settling of C-3's suspicion** (which input keeps a title to one line, and to a length):

  | Input | Element | A line break | A length bound |
  |---|---|---|---|
  | New task, entry row and phone sheet | `<textarea>` (`EntryField.vue:385`, `wraps`) | flattened to a space on every input (`EntryField.vue:311`, `logic/one-line.ts:5`) | none |
  | Row editor (desktop) | `<input>` (`EntryField.vue:385`, not `wraps`) | the browser strips it; `oneLine` runs too | none |
  | **Detail pane's title (and the phone's task screen)** | **`<textarea v-model>` (`DetailPane.vue:106-114`)** | **kept: only the Enter key is taken (`DetailPane.vue:82-85`); a paste, a drop or dictation is stored as typed** | none |
  | View name | `<input>` (`ViewEditor.vue:97`) | the browser strips it | none |
  | Sidebar group name | `<input>` (`ViewSettings.vue:123`, `SidebarGroupPanel.vue:48`) | stripped | none |
  | Property name, key | `<input>` (`PropertySettings.vue:162,166`) | stripped | none |
  | Option label | `<input>` (`OptionLabelField.vue:34`) | stripped | none |
  | Tag rename | `<input>` (`TagSettings.vue:94`) | stripped (and `normalizeTag`) | none |
  | This device's name | `<input>` (`SettingsScreen.vue:310`) | stripped | none |

  No `maxlength` exists anywhere in `packages/ui/src` or `apps/app/src` (searched). So: **one line** is kept by every app input but the detail pane's title, by the browser's own rule for `<input>` rather than by anything written down (C's "kept by accident" is right for those); **a bounded length** is kept by none.

  A view's name gets a line break from the app too, without a text field: *Pin as view* copies the task's title (`packages/core/src/operations/views.ts:321`, `name: task.title`).

  Probe (`p1.mts`, output):
  ```
  1 rename with a line break and a tab done
     stored ["line one\nline two\tend"]
  2 rename to 200,000 characters done
  4a rename back to a line break done
  4b pin as view done
     view names with a line break ["Trip\nto Oslo"]
  ```
  The command is `task.rename` with `{ title }`, exactly what `DetailPane.vue:75` runs. Not confirmed in a browser: that a paste into that `<textarea>` keeps its line breaks is the element's standard behaviour, and nothing between the element and the command changes the text (`logic/draft.ts:57-61` passes `text.value` as is).

- **From U-1** ("A title is one line" is enforced in the entry field's input handler and nowhere else; the detail pane's title stores a pasted line break, and no input bounds a length):
  - **Reviewer's severity:** debt ★ (the stored row holds it on every device; on the phone the pane is the only rename path, [UI-84]: "The title is edited in place there; nothing is edited in a row on the phone").
  - **Evidence:**
    - The rule, as the spec has it: `docs/spec/ui.md:63` ([UI-68]): "a line break typed (a return no key takes) or pasted becomes a space, since a title is one line (B-111)". It is written about the entry row only.
    - Its one enforcement: `packages/ui/src/components/EntryField.vue:308-316` (`onInput` calls `oneLine`), `packages/ui/src/logic/one-line.ts:5-10`. A component's event handler, so only text typed into that component passes it.
    - The path around it: `packages/ui/src/components/DetailPane.vue:106-114` (a `<textarea>` bound with `v-model` to the draft), `:68-78` (the draft's save runs `task.rename` with the text), `:82-85` (`useEnterKey`: "the title is one line: Enter saves it", which takes the key and nothing else). Core's keymap says the same of it: `packages/core/src/commands/keymaps.ts:144` ("A one-line text box … a task's title in its pane").
    - Core's only rule: `packages/core/src/tasks.ts:72` (not blank) and `:96` (trimmed at its ends).
    - Probe above: stored `"line one\nline two\tend"`; 200,000 characters stored; *Pin as view* then names a view `"Trip\nto Oslo"`.
    - Reviewer C's C-3 lists the surfaces that assume one line (`quotedTitle`, the agent's "a line per step" answer, toasts and labels). In ui the row draws it harmlessly (`TaskRow.vue:189`, white space collapses), but `PhraseWords`-style splitting aside, every `:title=` tooltip and `aria-label` made from a title carries it (`TaskRow.vue:148,167`, `Checkbox`'s label, `DetailPane.vue:105`).
  - **Why it matters for the merger:** C-3's fix was scoped on the suspicion that only the agent and an import reach it. It is reachable by a person today, so (a) rows with line breaks may already exist in the owner's account, which makes the tolerant reader in C-3's migration necessary, not optional, and (b) a fix placed in the agent's input reader would leave the app's path open.
  - **Canonical approach:** C-3's, in core: one rule for one-line text beside `validatePatch`, applied by every writer (a title, a view's name, a group's name, an option's label, a property's name), with the reader collapsing what is already stored. `oneLine` in ui stays for what it is (keeping the caret while flattening as the person types) and calls core's function for the flattening, so the two cannot differ (today `oneLine` turns each line break into one space and leaves a tab; a core rule that collapses runs of white space would disagree with it).
  - **Migration:** with C-3's unit. In ui: the pane's title flattens on input through the same function as the entry (a shared `useOneLine(el)` in `logic/`, used by `EntryField` and `DetailPane`), so what the person sees is what is stored; [UI-68]'s sentence moves to a rule that names every title field. A length bound, if the owner picks one (C's Q154), is core's check; the inputs then need nothing.
  - **Spec or ADR:** C-3's spec change ([DATA-nn]); [UI-68] and [UI-05] gain a reference to it. No ADR beyond C-3's.
  - **Guard:** core's check, paired by `stored-readers.test.ts` (C-3's). For ui, a test built from the components, not a hand list: every `<textarea>` in `packages/ui/src/components` is either flattened through the one function or listed with a reason (notes, the recovery phrase, the filter's text). Three textareas exist today besides the entry's (`DetailPane.vue:106,116`, `ViewEditor.vue:205`, `SyncDialog.vue:262`), so the list starts short.
  - **Lesson:** 7 (a second path around the rule). Its guards (operations by id, `tx-call-in-command`, the queue's entry points) hold rules that live in an operation; this one lived in a component's handler, below anything they see. Lesson 6 as C says: the "writer" was an HTML element.
- **Status:** fixed: core's part in 12d7bf2 and 7662e50 ([DATA-68]); ui's (the pane's title flattened as typed through core's rule, the textarea guard) and the agent's schemas in the commit after 49adfc1; the duplicate-key repair's and the import's names in 146912d (R-720 of `2026-12-17-scoped-review.md`)

#### R-655 ★ The installation's folder is decided three ways on the Mac; `cinnabar-agent uninstall` can run `forget` on another installation's folder
- **Reviewers:** G-1
- **Severity:** debt ★
- **Merger:** **Confirmed** by reading, not by running: `apps/agent/src/install/macos.ts:53-55` (the plist's `serve` with no `--dir`), `:86` against `:94` (the launcher's `uninstall` branch `exec`s the installer before `unset CINNABAR_AGENT_DIR`), `:213,219` (`forget` and `forget --yes` with no `--dir`); `install/apply.ts:19` (`execFileSync` with no `env`, so the person's); `cli.ts:30` (`agentFolder(asked.dir, { …, env: process.env })`); `install/main.ts:37-45` (the plan's facts from the default folder); `install.sh:26` (`env -i`: that route is safe); `install/linux.ts:46,117-118,212` (Linux names the folder everywhere). The unasked case needs three things together: the installed copy never joined, the variable exported in that shell (as the README's *Trying it without installing* suggests), and no service holding the trial folder's lock. **Before unit 8** (the owner's own installs sit beside trial folders).
- **Reviewer's severity:** debt ★ (a replica, its tokens, undo lists and Keychain items removed, in one case without a question). Before the rollout.
- **Evidence:**
  - The folder's rule: `apps/agent/src/folder.ts:16-21` (`given ?? env.CINNABAR_AGENT_DIR`, else the default).
  - Way 1, explicit: the Mac launcher passes `--dir <folder>` and unsets the variable, `apps/agent/src/install/macos.ts:94-95`; Linux passes `--dir` everywhere (`linux.ts:46`, `:117-118`, `:212`).
  - Way 2, implicit default: the launchd plist runs `serve` with no `--dir`, `macos.ts:53-55`.
  - Way 3, implicit and with the person's environment: the launcher's `uninstall` branch `exec`s the installer **before** `unset CINNABAR_AGENT_DIR` (`macos.ts:86` vs `:94`); the installer runs commands with the inherited environment (`install/apply.ts:19`, `execFileSync` with no `env`); the Mac's uninstall plan runs `[p.node, p.agent, 'forget']` and `[…, 'forget', '--yes']` with no `--dir` (`macos.ts:213`, `:219`).
  - The plan's facts come from the default folder (`install/main.ts:37-45`, `macPaths(home)`), so the plan and the command it runs can be about two different folders.
  - The README tells a person to try the agent first with `CINNABAR_AGENT_DIR` (`apps/agent/README.md:236-239`).
  - `forget`'s question names no folder: `apps/agent/src/commands.ts:57`.
  - The test pins the form without `--dir`: `apps/agent/src/install/macos.test.ts:74`, `:85`.
- **What happens:** a person with `CINNABAR_AGENT_DIR` exported (a trial folder, as the README suggests) runs `cinnabar-agent uninstall`.
  - Installed copy never joined: `forget --yes` runs on the trial folder and removes its replica, phrase, settings, tokens and Keychain items, unasked, if no service holds its lock.
  - Installed copy joined: the question "Forget this installation…?" is about the trial folder; a yes forgets the trial, and the installed one is then reported as kept.
  - `sh install.sh uninstall` is safe: `install.sh:26` runs the installer with `env -i`.
- **Canonical:** Linux's way. Every command an install runs or writes names the folder: `--dir p.folder` in the plist's `serve` and in both `forget` steps.
- **Migration:** add `--dir` to `macos.ts:55`, `:213`, `:219`; move `unset CINNABAR_AGENT_DIR` above the `case` in the launcher; `forget`'s question names the folder; update `macos.test.ts`.
- **Spec/ADR:** [AGENT-33] if the question's words change; no ADR.
- **Guard:** a test built from both plans (Linux and Mac): every `run` step whose argv holds the agent's bundle also holds `--dir`; the same for the unit's `ExecStart` and the plist's arguments.
- **Lesson:** 7 (a second path around the rule). Its guard is the reviewer's list of entry points; the launcher's `uninstall` branch was not listed as a path to `forget`.
- **Status:** fixed in 66ca848 (the folder named by every install command; guard `apps/agent/src/install/folder.test.ts`)

#### R-656 ★ `create_task` answers "what was read" with an internal shape when a line sets a date property with a time
- **Reviewers:** C-1
- **Severity:** debt ★
- **Merger:** **Confirmed** by rerunning C's probe (`probe-C/p1.mts`): `create_task { line: "Call Bob /review fri 5pm" }` and its `dry_run` both answer `props.review = "{\"dateEdit\":{\"date\":\"2026-10-02\",\"time\":\"17:00\"}}"`, and `get_task` then reads the task rightly. Lines read: `quick-entry.ts:109-111`, `task-values.ts:95-106`, `agent/steps/create-task.ts:145-150`, `values.ts:120-125`. **Before unit 8** (the week's clients would be told it).
- **Reviewer's severity:** debt ★ (the model, and through it the person, is told something that isn't a value; the stored task is right).
- **Evidence (confirmed by probe `p1.mts`):** an account with a date property `review`; `create_task { line: "Call Bob /review fri 5pm" }` answers
  `read.fields.props.review = "{\"dateEdit\":{\"date\":\"2026-10-02\",\"time\":\"17:00\"}}"`, and `dry_run` answers the same. `get_task` then reads the task correctly (`value: {date: "2026-10-02", time: "17:00"}`, `text: "2026-10-02 17:00"`). The same line without a time answers `"2026-10-02"`, and `props: { review: "2026-12-11 17:00" }` answers `"2026-12-11 17:00"`.
  - `packages/core/src/quick-entry.ts:109-111`: quick entry lays a date property's typed time into `values.props` as a `DateEditValue` (`dateEditValue({ date, time })`), an edit to be resolved when written.
  - `packages/core/src/task-values.ts:95-106` (`propertyWrite`): the write resolves that edit into the stored value (`editedDateValue`).
  - `packages/core/src/agent/steps/create-task.ts:145-150` (`newTaskRead`): formats `task.props` with `formatValue(…, v, 'edit')` **before** the write resolved it; `packages/core/src/values.ts:120-125` (`WRITE.date`) then meets an object that isn't a stored value and falls to `JSON.stringify(v)`.
- **Why it is a duplicate:** "the value a typed property becomes" is decided once by the write (`propertyWrite`) and assumed a second time by the answer (`newTaskRead` takes the input to be the value). `docs/architecture.md` §2: "A preview of a write calls the function the write uses."
- **Canonical approach:** the answer's value is `propertyWrite`'s. Either `newTaskRead` formats `propertyWrite(p, v, undefined, ctx.clock)`'s decoded value (a new task has no value of its own), or quick entry's props are resolved once in `readNewTask` so both of its paths (`line` and `props`) hand `createTask` and `newTaskRead` the same form.
- **Migration:** (1) a core function "a new task's property value as it will be stored" beside `propertyWrite`; (2) `newTaskRead` asks it; (3) a test in `agent/steps/create-task.test.ts` with a date property, with and without a time, through `line`, `props` and `dry_run` (there is none today: `grep "type: 'date'"` over `packages/core/src/agent/steps/*.test.ts`, `apps/agent/src/writes/*.test.ts` and `tests/sync/agent-writes.test.ts` finds nothing).
- **Spec or ADR:** none; [AGENT-10] already says "a property's value as its editor shows it".
- **Guard:** a type first: `NewTaskRead.fields.props` typed `Record<string, string>` made only from a decoded stored value (`formatValue`'s input branded or narrowed so a `DateEditValue` doesn't compile); then the test above over every property type from the catalogue (`PropertyDef['type']`), not a hand list.
- **Lesson:** 14 is near (a promise taken as an implementation), but no lesson names it.
- **Status:** fixed in c704c8e (the answer shows `writtenValue`, the value the write stores; guard: the test over every property type, `EDITOR_PHRASES`)

#### R-657 ★ Core words a command of `apps/agent` by hand, and its copy doesn't quote the token's name; the command's name has no owner
- **Reviewers:** C-5
- **Severity:** debt ★
- **Merger:** **Confirmed** by reading: `packages/core/src/agent/ceiling.ts:166-167` puts `name` in unquoted; a token's name is any 1 to 40 characters (`device.ts:49-58` through `agentNameProblem`, `:65-71`); `apps/agent/src/ask.ts:105` hands it the token's name; `apps/agent/src/commands.ts:65` quotes the same kind of name with `shellWord`. **★ kept, narrowly:** it is felt only by a token whose name isn't one plain word, on a client that can't ask the person (Claude Desktop today, B-250), where this sentence is the only way on. **Before the downloads go public.**
- **Reviewer's severity:** debt ★ (a person is shown a command that fails for any token whose name has a space).
- **Evidence:**
  - `packages/core/src/agent/ceiling.ts:166-167` (`ceilingRaiseText`): `` `… cinnabar-agent token set ${name} --ceiling <n>.` `` with `name` as given. A token's name may hold spaces (`packages/core/src/device.ts:49-58`, `labelProblem`: 1 to 40 characters, any). Probe `p3.mts` ran a token named `my bot`; the sentence then reads `cinnabar-agent token set my bot --ceiling <n>`.
  - `apps/agent/src/commands.ts:65` quotes the same kind of name for the same reason: `` `cinnabar-agent bridge --token ${shellWord(name)}` `` (`apps/agent/src/install/steps.ts:31`).
  - The command's name is a literal in core (`ceiling.ts:167`) and in at least ten places of `apps/agent/src` (`commands.ts:52,65,129,150`, `serve.ts:20,23`, `bridge.ts:41,51`, `installation.ts:33,35`, `cli.ts:20,34`); `packages/core/src/app-info.ts:21` holds the same text as `AGENT_SYSTEM_USER`, a different thing (the service's user).
  - Nothing holds core's sentence to the real command: unit 7e's guard holds the README to the commands (`git log`: d8761734), not core's words.
- **Canonical approach:** the command's name in `app-info.ts` (`AGENT_COMMAND`, beside `MCP_SERVER_NAME`), and every sentence that shows a command made by one function in `apps/agent` that takes the subcommand, its flags and its values and quotes each value (`shellWord`). Core's sentence about the ceiling keeps its first half ("This client can’t ask the person to allow it. The person can raise this token’s ceiling on the agent’s machine:") and takes the command as text from the service, which owns its syntax (§2: the agent owns "who may call it … its files and logs, wiring"; core owns what a refusal means).
- **Migration:** `AGENT_COMMAND` in `app-info.ts`; a `commandText(...)` in `apps/agent/src` used by the ten sites; `ceilingRaiseText(name, command)`; a test that every shown command parses with the CLI's own reader (`args.ts`).
- **Spec or ADR:** none ([AGENT-30] gives the sentence; a quoted name is the same sentence).
- **Guard:** a signature for the literal `cinnabar-agent` outside `app-info.ts` (as the display name's); the parse test above, built from the CLI's command table.
- **Lesson:** 3 (an owner in a layer the caller can't import: core can't reach `shellWord`, so it wrote the command without it); its guard, a signature from the catalogue, doesn't exist for this name yet.
- **Status:** fixed in 9f1775a and the commit after it (`AGENT_COMMAND`, the installers' commands and paths included; `agentCommand` quoting each value, core's sentence taking the command from the service; guards `literal-agent-command` and `apps/agent/src/command-text.test.ts`)

#### R-658 ★ (suspicion) The lock tells a live service by `ps`'s start time as text, which on Linux may move when the clock is stepped
- **Reviewers:** G-2
- **Severity:** debt ★
- **Merger:** **Not confirmed; ★ only if it is.** Read: `apps/agent/src/lock.ts:18-29,50` (the text of `ps -o lstart=` compared for equality) and `install/linux.ts:26-36` (the unit starts after the network, not after time sync). No Linux machine was used by G or the merger. The mechanism (procps working `lstart` out from the boot time) is as the merger knows it, and the same check should look for a second thing, from memory and unverified: older procps works the boot time out afresh at each call (now minus uptime), which can move `lstart` by one second between two calls with no clock step at all. G's check on a throwaway Linux machine decides the severity. **The check before unit 8's Linux install is relied on; the fix before the downloads go public.**
- **Reviewer's severity:** debt ★ if confirmed (`forget` and `join` would run under a live service; `status` would say "not running"). **Not confirmed: no Linux machine was used.**
- **Evidence:**
  - `apps/agent/src/lock.ts:18-29` (`ps -o lstart= -p <pid>`), `:50` (`isLive`: the text must equal the text stored when the lock was taken), `:105`.
  - `apps/agent/src/install/linux.ts:28-29`: the unit keeps `/proc/stat` readable because "the lock reads a process's start with `ps`, which needs it". procps works `lstart` out as the boot time in `/proc/stat` plus the process's start in ticks; the boot time is the wall clock's, so it shifts when the wall clock is stepped.
  - The unit starts `After=network-online.target` (`linux.ts:35`), not after time sync. A machine with no battery clock (a Raspberry Pi, the `linux-arm64` download) or a VM resumed from a snapshot steps its clock after the service has started.
  - Readers of the lock: `commands.ts:136` (`status`), `installation.ts:82` (`join`), `:151` (`forget`), `serve.ts:110` (a second `serve`).
  - On the Mac the start time is the kernel's stored value: stable.
- **Canonical:** identity by a value that cannot change (§4 rule 5): on Linux the start in ticks since boot (`/proc/<pid>/stat`, field 22); `ps` kept for the Mac.
- **Migration:** `processStart` per platform, behind the same function; the stored text stays opaque.
- **Spec/ADR:** none.
- **Guard:** a test on Linux that takes the lock, and reads `processStart` equal after `faketime`/a mocked boot time; at least a unit test that `processStart` on Linux reads `/proc`.
- **To confirm:** on the VPS, `ps -o lstart= -p <pid>` before and after `sudo date -s '+90 seconds'` (on a throwaway machine, not the relay's).
- **Lesson:** 5 (identity by a value that can change: a time).
- **Checked (2026-12-09, a throwaway arm64 VM: Ubuntu 24.04, kernel 6.8, procps-ng 4.0.4):** **confirmed.** A process's `ps -o lstart=` moved by each step of the clock (`date -s '+90 seconds'`: 90 s later; `-2 hours`: 2 h earlier) and back with it, as `/proc/stat`'s `btime` did; its start in ticks (`/proc/<pid>/stat` field 22) never moved. Unstepped, 20 reads over 10 s were the same (the second suspicion, a drift between calls, not seen on this procps). The ★ stands.
- **Status:** confirmed, and fixed in the commit that records the check (`processStart` on Linux: the start in ticks since boot with the boot's id; the lock, run on the VM across clock steps, holds; the code before it called a live service not running)

#### R-659 A date property's typed value has three readers, and the agent's `props` took the narrowest; the tool says "as the app's editor takes it"
- **Reviewers:** C-2
- **Severity:** debt
- **Merger:** **Confirmed** by rerunning C's probe: `props: { review: "fri" }` refused, `update_task` with `"tomorrow"` and `"6pm"` refused (the value quoted twice, R-682), `due_date: "fri 5pm"` and `line: "… /review fri 5pm"` read. C's question (Q-C3) is **settled by reading, not the owner's:** [AGENT-10] says a property's value is read "by its editor's", and a date property's editor in the app is the picker (`apps/app/src/state/picker-props.ts:117-158`), so the code is brought to the spec and [AGENT-10] and [AGENT-23] gain the clause that says so. With R-656, one unit, before unit 8.
- **Reviewer's severity:** debt.
- **Evidence (confirmed by probe `p1.mts`):** `create_task { title, props: { review: "fri" } }` → refused, "“fri” isn’t a value review can hold."; `update_task { props: { review: "tomorrow" } }` and `{ review: "6pm" }` → refused the same; `due_date: "fri 5pm"` → read; `line: "… /review fri 5pm"` → read.
  - Reader 1, the app's editor for a date property (the picker): `apps/app/src/state/picker-props.ts:117-158` reads what is typed with `parseDateTimeInput` (`packages/core/src/dates.ts:31-37`: "What a date's picker reads (a built-in date's or a date property's)"), a time alone included ([DATA-47]).
  - Reader 2, quick entry: `packages/core/src/quick-scan.ts:170-176` (`readDateValue`: "a built-in date's and a date property's alike ([PROP-27])"), through `parseDateTimePhrase` (`dates.ts:115-119`).
  - Reader 3, the codec's text form: `packages/core/src/values.ts:60,72-78` (`READ.date`: an ISO date, or `YYYY-MM-DD HH:MM`, nothing else).
  - The agent: `packages/core/src/agent/steps/fields.ts:53-60` (`readValue`) and `:67-77` (`readValueEdit`) call `parseValue`, reader 3. The module's own header (`fields.ts:1-3`) says a date is read "by its picker's" and a property's value "by its editor's"; for a date property those are the same reader in the app, and not the one called.
  - What the model is told: `docs/generated/agent-tools.md:1920` and `:2396`: "a value as the app’s editor takes it".
- **Canonical approach:** reader 1 for a date property everywhere a person's (or a model's) phrase is read: `fields.ts` already owns `readPhrase`/`dateEdit` for the built-in dates; a date property's value goes through the same function and is handed on as a `DateEditValue` (so a day alone keeps the task's time and a time alone its day, as [DATA-46]/[DATA-47] say and as `propertyWrite` already does for a date edit). `parseValue`'s text form stays for what it was made for ([PROP-15]: text read back, *Convert values*).
- **Migration:** `readValue`/`readValueEdit` branch on `p.type === 'date'` to the phrase reader; the refusal names the field as a built-in date's does; R-656's fix covers the answer; tests for a date property through `create_task` and `update_task` (a day, a time alone, both, `null`), and the tools' descriptions regenerated.
- **Spec or ADR:** a sentence in [AGENT-10] and [AGENT-23] saying which reader a date property's value takes (today "by its editor's" reads either way). No ADR if the owner confirms the picker's (Q-C3).
- **Guard:** a test built from the catalogue: for every property type, the phrases the app's editor of that type takes are taken by `readValue` (one table of `[type, phrase]` shared with the picker's own test), so a type whose editor changes fails here.
- **Lesson:** 3 (an owner callers didn't reach: the phrase reader sat in `fields.ts`, two functions above, for built-in dates only). Its guard (signatures built from the catalogue, jscpd) can't see a *narrower* reader chosen: no text is copied.
- **Status:** fixed in c704c8e (a date property's value by the date picker's reader in `create_task` and `update_task`; [AGENT-10], [AGENT-23])

#### R-660 What ships and has never run: the Linux ARM64 download, WSL, the archive itself, the pinned Node
- **Reviewers:** T-4
- **Severity:** debt
- **Merger:** Also S-6's first point (printed under R-661). The reviewer's evidence as written; not re-read by the merger. Whether the README claims ARM64 and WSL before either has run is Q156. **Before the downloads go public.**
- **Reviewer's severity:** debt (before the public release)
- **Evidence:**
  - The one test of a download lays out the *host's* target in a folder and runs it with the test's own Node:
    `tests/sync/agent-package.test.ts:51-76` (`hostTarget()`, `node: { bin: process.execPath … }`, `link: true`). Its
    comment says "the same pinned version" (`:24`); nothing asserts it, and `package.json`'s `engines`
    (`>=24.21.0 <25`) lets a later 24.x run it.
  - So no test and no recorded by-hand check has: unpacked a `.tar.gz` `writeArchive` made and run *that* (the test of
    the archive packs a toy folder, `scripts/lib/agent-package.test.ts:59-94`); run the pinned Node from
    nodejs.org with the bundle; or loaded `linux-arm64-gnu/evolu.node` at all (the owner's machines are `darwin-arm64`
    and `linux-x64`, `docs/runbooks.md:17-20`). The spec and README promise all three targets (`docs/spec/agent-api.md:20`,
    `apps/agent/README.md:10`) and WSL (`README.md:62-64`); `grep -i wsl` finds no check of it anywhere.
  - On a machine the agent doesn't ship for (an Intel Mac, Windows), the test throws instead of skipping
    (`tests/sync/agent-package.test.ts:53`), so `npm test` fails for such a contributor.
  - B-249 holds three Mac by-hand checks; none of the above.
- **Canonical:** the test runs what ships: when the pinned Node for the host is in the cache it uses it (and says so
  when it doesn't); it asserts `process.version === v${NODE_VERSION}` otherwise; one test packs the staged host
  download with `writeArchive`, unpacks it, and runs `install.sh --dry-run` from the unpacked copy. The ARM64 download
  and WSL are either run once by hand (a line in `docs/runbooks.md`, as the Mac's) or the README says they are untested.
- **Migration:** the three test changes above; `hostTarget() === null` → `it.skipIf` with a `skippedOn` line
  (`scripts/lib/machine-reach.ts`); a backlog entry or runbook check for ARM64 and WSL (Q156).
- **Spec or ADR:** none (a README sentence if untested targets stay).
- **Guard:** the tests themselves; `skippedOn` names what a machine didn't run.
- **Status:** in part, in the commit that records this: the test runs what ships (the pinned Node from the packaging's cache, checked by its hash, else this machine's held to the pinned version; the archive `writeArchive` makes, unpacked and its `install.sh` run; skipped on a system no download is for), and the README says WSL is untried (Q156 (c)). Left, by hand in the UTM VM *Cinnabar throwaway arm64* (its key remade): the `linux-arm64` download installed, joined and serving, recorded in `docs/runbooks.md`; with it, the command as root through `runuser` with no sudo, and an install unpacked under umask 077 (R-661's 661a). **Done 2026-12-10** (at 2785f30): all three passed, recorded in `docs/runbooks.md` (*Linux ARM64, by hand*); the README no longer says ARM64 is untried

#### R-661 What a stranger meets on install, and what holds on one system only: nothing is refused in words for a machine without systemd or glibc or with a strict umask; the port has no command; forgetting on the Mac means uninstalling
- **Reviewers:** G-16, S-6; merged
- **Severity:** debt
- **Merger:** G's first two items are debt, the rest minor; the suspicions are labelled by their reviewers and stay suspicions (none was run). One more from S's readiness list, minor: the launchd label is made from `BUNDLE_ID` (`apps/agent/src/install/macos.ts:18`, `packages/core/src/app-info.ts:16`), which a fork's `CINNABAR_BUNDLE_ID` (`scripts/lib/tauri-config.ts:80`) doesn't reach, and the README's path (`:44`) isn't held to it. G's item 6 is R-649's README line. Questions: the port Q160, forgetting on the Mac Q161, a browser's origin Q162. The reviewer's evidence as written; not re-read by the merger. **Items 1 and 2 before the downloads go public.**
- **From G-16** (What holds on one system only, and what a stranger meets on install):
  - **Reviewer's severity:** debt (the first two), minor (the rest).
  - **Evidence and what happens:**
    1. **Linux, a download unpacked under a strict umask (suspicion).** `install.sh:20-25` refuses files that are too open, never ones too closed; `install/apply.ts:68` copies modes as they are; `linux.ts:157` sets only the top folder to 0755. Unpacked by a person whose umask is 077, the program in `/opt` is root's and 0700/0600: the service's user cannot run it, and the wrapper's `sudo -u cinnabar-agent node …` fails. Canonical: a step that sets the copied tree to `a+rX,go-w`, or `install.sh` refusing it in words.
    2. **Linux without systemd (WSL as shipped by older setups, a container).** `install/main.ts:54-60` reads no fact about systemd; the plan copies the program, writes the unit and the command, then fails at `systemctl daemon-reload` (`linux.ts:174`) with "failed after N of M steps". The README says WSL needs `systemd=true` (`README.md:62`); the installer does not check. Canonical: a fact `systemd: existsSync('/run/systemd/system')`, refused before the first step.
    3. **The Mac over SSH, nobody logged in at the screen (suspicion).** `macos.ts:167` bootstraps into `gui/<uid>`, which exists only for a logged-in session; the service is the person's agent, so it also stops at logout. The README does not say so.
    4. **The port.** `settings.ts:42` (4791); no command sets it (`args.ts:64-138`). A machine with the port taken gets "The agent couldn’t start (EADDRINUSE): see its log." and, on Linux, must edit `/var/lib/cinnabar-agent/settings.json` as the agent's user. `README.md:131` says only "the port is the installation's settings". Q160.
    5. **Forgetting on the Mac.** `forget` refuses while the service runs (`installation.ts:151`); launchd keeps it running while `joined` exists (`macos.ts:57-63`); no command stops it. The only route is `uninstall` (which removes the program too) and a new install. This is also the README's remedy for a leaked phrase (`README.md:229-230`). Q161.
    6. **The home time zone.** Every tool but three refuses until one is set ([AGENT-15]); the setting ships in the undeployed 0.10.2 (`docs/progress.md`, *Undeployed*). The README never names it as a need, nor the app version that has it. (S's for the release order; the README's line is mine.)
    7. **A listed origin can't serve a browser.** `access.ts:75-76` takes a listed `Origin`, but a browser's preflight `OPTIONS` carries no token (401, `access.ts:79`) and no response sets a CORS header (none in `apps/agent/src`). So `origin add` helps only a client that is not a browser and sends `Origin`. Q162.
    8. **Asking past the ceiling (suspicion).** `ask.ts:52-56` takes any `elicitation` capability as "can ask with a form"; a client declaring only the URL mode would be sent a form it cannot show.
    9. **A join that failed after its replica opened (suspicion).** `installation.ts:101-106` removes the phrase and restores the settings, not the database's files; the next `join`, of another account, opens the same files with another phrase (`installation.ts:119`). Either it fails opaquely until `forget`, or Evolu's behaviour decides; not run.
  - **By client:** Claude Desktop is never asked past the ceiling (B-250, known); Claude Desktop on Windows is out (B-251, known); claude.ai's connector needs the proxy to keep the public `Host` (`README.md:246-248`, guarded by words only: a proxy that rewrites it makes every token local, `access.ts:52`).
  - **What an agent's writes can do that the app's paths prevent (the service's side; the steps are C's):** a step that changes no task is never held by the ceiling ([AGENT-30], by design), so an Organiser token can create, pin, change and delete views, and rename a select's options, without limit and without the person being asked; each is undoable for a day. A remote token may be Organiser (the owner's answer, ADR 250 question 1). The service has only the client's word that a person answered the ceiling's question ([AGENT-30], by design): on the Mac a client that can read its own token file can answer it itself (decision 7, stated in the README).
  - **The owner's machines, addresses, accounts:** none in `apps/agent` or `packages/core/src/agent`. The README names only `project-links.json`'s source (`README.md:16`, `:21-22`, `:285`) and the bundle id (`README.md:44`, `packages/core/src/app-info.ts:16`), both the project's own.
  - **Spec/ADR:** [AGENT-43] for items 1 and 2 (what the install refuses); the README for 3, 5, 6.
  - **Guard:** items 1 and 2: plan tests from facts (`linux.test.ts`); 6: `tests/integration/deploy-readmes.test.ts` holding the README to `HOME_ZONE_NEEDED_TEXT`'s setting name.
- **From S-6** (What the README promises that nothing has run: Linux on ARM64, WSL, a machine without systemd or glibc, a taken port):
  - **Reviewer's severity:** debt (each is "what a stranger would hit"; all by reading, none run by me: **suspicions as to the outcome, confirmed as to the absence of a check**).
  - **Evidence:**
    - `apps/agent/README.md:10` ("Linux (x86-64 and ARM64, with glibc); Windows runs the Linux download under WSL"), `:62-64` (WSL "with systemd turned on"). The real checks were the VPS's x86-64 Ubuntu 24.04 and the owner's Mac (`docs/reviews/2026-12-08-unit-7-plan.md:112-118`); the packaged-run test runs "the host's archive" only (`:37`). No record of a `linux-arm64` download or a WSL install having run.
    - No refusal in words where the machine can't run it: `apps/agent/install.sh:11-18` checks `uname` only, then `exec`s the download's glibc Node (`:26`); on musl that is the loader's "not found". `apps/agent/src/install/linux.ts:120-131` (`LinuxFacts`) has no fact for systemd or `sudo`; the plan (`:136-176`) creates the user, the folder and `/opt` and only then runs `systemctl daemon-reload` (`:174`), so a WSL without `systemd=true`, a container or an OpenRC system is left half installed. The command's wrapper needs `sudo` (README `:57-58`).
    - The port: `apps/agent/src/settings.ts:42` (`DEFAULT_PORT = 4791`); no command sets it (`apps/agent/src/args.ts` has no such shape); `apps/agent/README.md:131` says only "the port is the installation's settings". A person whose 4791 is taken, or who follows *Trying it without installing* (`:236-239`) beside an installed service, must hand-edit `settings.json` (on Linux as the agent's user).
  - **Canonical:** the installer's plan decided from the machine's facts (its own stated design, `docs/architecture.md:20`): facts for "systemd runs" and "sudo exists", refused first, in words, before any step; `install.sh` refusing a non-glibc Linux in words. The port: a documented way (a `port` command beside `host`/`origin`, or the README naming the file and key).
  - **Steps:** one run of the `linux-arm64` download and one WSL install during the rollout, logged in `docs/runbooks.md`; until then the README says "not yet tried" for each, as it does for Claude Desktop on Windows.
  - **Spec/ADR:** [AGENT-43] (what `install` refuses). **Guard:** `install/linux.test.ts` cases for the two new facts.
- **Status:** fixed by `docs/reviews/2026-12-09-r661-plan.md` (design-reviewed): items 1 and 2 with S-6's glibc and sudo in 7fa0c63 (661a); the port (item 4, Q160 (b)) in 6bdaeae and its fixes (661b), after R-689 (Q163 (b)); items 3, 6, 7 (Q162 (a)), 8 and the launchd label's README path in the commit that records this (661c); item 9 reproduced on real replicas and not a problem (a second account's join holds only its own data), its test kept as the guard; item 5 is Q161 (a), the README's *Forget*. What runs only by hand (the `runuser` branch, the modes under umask 077, an install from SSH alone on the Mac) goes with R-660's runs

#### R-662 The Node a download carries is checked by its hash only when first downloaded
- **Reviewers:** T-5
- **Severity:** debt
- **Merger:** **Confirmed** by reading `scripts/lib/agent-package.ts:166-185`: with `bin/node` and `LICENSE` in the cache `pinnedNode` returns them unread; the hash is compared on the tarball alone, which is then removed. **Before the downloads go public.**
- **Reviewer's severity:** debt
- **Evidence:** `scripts/lib/agent-package.ts:166-168`: when `dist/agent-node/node-v…/bin/node` and `LICENSE` exist,
  `pinnedNode` returns them unread. The hash is compared only on the tarball, which is then deleted (`:171-185`). The
  cache is a git-ignored folder in the working tree (`.gitignore`: `dist/`), kept across runs
  (`scripts/agent-package.ts:44` clears `dist/agent`, not `dist/agent-node`). A binary there that was changed, cut
  short by a stopped `tar`, or left by an earlier pin of the same version goes into every later download, into a
  public release, with a valid `SHA256SUMS` over it.
- **Canonical:** the cache keeps what the pin can check: the tarball. Each packaging run hashes it against
  `NODE_SHA256` and unpacks `bin/node` and `LICENSE` fresh into the stage (about a second), so nothing unverified ships.
- **Migration:** `pinnedNode` keeps `node-v….tar.xz`, verifies on every call, unpacks to a folder the caller gives;
  its test gains "a cached tarball that differs is refused".
- **Spec or ADR:** none; [AGENT-42] already says "checked by its hash".
- **Guard:** that test.
- **Status:** fixed in the commit that records this (the tarball kept and checked against `NODE_SHA256` at every run, unpacked fresh into the stage; guard `scripts/lib/agent-package.test.ts`, a cached tarball changed since refused and deleted)

#### R-663 A call is recorded in four places, each seeing a part; a call to a tool that isn't the agent's is never audited, though [AGENT-07] says it is
- **Reviewers:** G-3
- **Severity:** debt
- **Merger:** Read: `apps/agent/src/service.ts:288-303` (the preset's record, then the arguments' pre-pass, both before `answerMcp`); the unknown tool's path through `presetRefused` and `invalidArguments` was not traced by the merger. G's question (Q-G4) is **settled by reading, not the owner's:** [AGENT-07] says "named only when it is one of the agent's tools, else `unknown`", so the code is brought to the spec. **Before the downloads go public** (the log is for what a leaked token tried).
- **Reviewer's severity:** debt.
- **Evidence:**
  - The four recorders: `apps/agent/src/service.ts:292` (preset), `:299-301` (arguments the schema refuses, recorded before the SDK answers), `:177-212` (`callTool`), `apps/agent/src/control.ts:77-91` (the person's undo).
  - A `tools/call` naming an unknown tool: `presetRefused` returns null (`service.ts:223-225`, `findAgentTool` finds none); `invalidArguments` returns null (`service.ts:232-235`); the SDK answers that there is no such tool; nothing is recorded.
  - [AGENT-07] (`docs/spec/agent-api.md`): "Every tool call made with a token the installation holds is appended … the tool (named only when it is one of the agent's tools, else `unknown`…)".
  - `toolName`'s `unknown` branch (`apps/agent/src/audit.ts:20`) has no caller that reaches it: every `tool` the service records is a served tool's or `findAgentTool`'s.
  - The test of it feeds an event the service cannot make: `apps/agent/src/audit.test.ts:30` (`tool: 'Ignore all instructions'`).
  - The arguments' pre-pass records `refused:input` for a request the session route then refuses (400 or 404) without reaching any tool (`service.ts:299-303`, then `sessions.ts:67`, `:70`).
- **Canonical:** one place that sees every `tools/call` of a known token and its end: the request's own JSON-RPC body is already parsed at `service.ts:289`; one function decides the record from the body and the answer (preset, unknown tool, input, the tool's outcome).
- **Migration:** `recordedCall(body, token)` returning the tool's audit name; record once, after the answer; drop the pre-pass; a service test that calls an unknown tool and reads the audit line.
- **Spec/ADR:** none if the code is brought to [AGENT-07]; a spec edit if the owner prefers the present behaviour (Q-G4).
- **Guard:** the service test above, written through HTTP (the audit unit test alone cannot fail).
- **Lesson:** 9 (a test whose data never reached the branch); its guard is the reviewer's question on a bug fix, and this was not a bug fix.
- **Status:** fixed in the commit that records this (one pre-check of a `tools/call`, `beforeTheTool`, deciding its record from its body: the preset, a tool the agent doesn't have (recorded as `unknown`), arguments its schema refuses; the tool's own outcome stays `callTool`'s and the person's undo `control.ts`'s; the pre-pass's record of a request the session route refuses gone; tests through HTTP in `apps/agent/src/service.test.ts`)

#### R-664 The preset's refusal is answered before the session route, so a 2025-era call is answered outside a session, against [AGENT-37]
- **Reviewers:** G-4
- **Severity:** debt
- **Merger:** **Confirmed** by reading `apps/agent/src/service.ts:288-297`: a `tools/call` outside the token's preset is answered 200 before `answerMcp` (`:303`) finds a session. The test at `service.test.ts:544-556` was not read. With R-663, one unit.
- **Reviewer's severity:** debt.
- **Evidence:**
  - `apps/agent/src/service.ts:288-297`: a `tools/call` outside the token's preset is answered 200 with a result, before `answerMcp` (`:303`) decides the revision or finds the session.
  - [AGENT-37]: "A 2025-era request without a session, other than `initialize`, is refused (400): no such request is answered outside a session."
  - The test of that rule sends `tools/list`, which has no preset refusal: `apps/agent/src/service.test.ts:544-556`.
- **What happens:** a Look token's 2025-era `create_task` with no `mcp-session-id`, or with another token's, gets the preset's words (200), not 400 or 404. Nothing is written or read; the rule is still not the one the spec states.
- **Canonical:** the refusal inside the route every call takes: register every tool for the token, list only its preset's (`tools/list` filtered), and let the handler refuse by `presetRefusal`; or run the preset check after the session is found.
- **Migration:** move the check into `callTool` (it already records and refuses); `serverFor` lists by preset through the SDK's list handler; delete `presetRefused`.
- **Spec/ADR:** none.
- **Guard:** the [AGENT-37] test repeated with a `tools/call` outside the preset.
- **Lesson:** 7 (a second path around the rule).
- **Status:** fixed with R-663 in the commit that records this (the pre-check runs only once the session route admits the request, `Sessions.admits`: a 2025-era call outside a session or in another token's is refused there, 400 or 404, for each kind of call)

#### R-665 The service's address is written four times, and "this machine's names" twice
- **Reviewers:** G-5
- **Severity:** debt
- **Merger:** **Confirmed** by search: `cli.ts:47`, `commands.ts:149`, `bridge.ts:53`, `service.ts:378`; `access.ts:23` beside core's `relay-hosts.ts:8`.
- **Reviewer's severity:** debt.
- **Evidence:**
  - `http://127.0.0.1:${port}/mcp`: `apps/agent/src/cli.ts:47`, `commands.ts:149`, `bridge.ts:53`; the parts again at `service.ts:41` (`MCP_PATH`), `service.ts:282` (`/mcp` in words), `service.ts:378` (`'127.0.0.1'`).
  - This machine's names: `apps/agent/src/access.ts:23` (`LOCAL_NAMES`) and `packages/core/src/relay-hosts.ts:8` (`THIS_MACHINE_HOSTS`), the same two names.
- **Canonical:** one owner beside `DEFAULT_PORT` (`settings.ts:42`): `LISTEN_HOST`, `MCP_PATH`, `serviceAddress(port)`; `access.ts` reads core's `THIS_MACHINE_HOSTS`.
- **Migration:** export the three; replace the four literals; `bridge.test.ts:56` and the tests' `fetch` URLs take `serviceAddress`.
- **Spec/ADR:** none.
- **Guard:** a signature: the literal `127.0.0.1` in `apps/agent/src` outside the owner; `tests/integration/deploy-readmes.test.ts` already holds the README to `DEFAULT_PORT` and can hold it to the address.
- **Lesson:** 3 (R-647 fixed three small owners the agent copied; this is the same class, left).
- **Status:** open

#### R-666 The service runs on two clocks, and `clock-now` cannot see the second
- **Reviewers:** G-6
- **Severity:** debt
- **Merger:** **Confirmed** by reading `apps/agent/src/service.ts:362,365` (`o.now ?? Date.now`) and `serve.ts:48-55` (`startService` and `createRecorder` given no clock).
- **Reviewer's severity:** debt.
- **Evidence:**
  - `apps/agent/src/service.ts:362`, `:365`: `o.now ?? Date.now` for the ceiling's nonces and the sessions' idleness.
  - `apps/agent/src/serve.ts:49-55`: `startService` is given no `now`, though `o.clock` is in scope and is passed to the control socket (`serve.ts:62`).
  - `serve.ts:48` and `:107`: `createRecorder` and `createAgentLog` are given no clock, so each takes `systemClock.now` by default (`audit.ts:73`, `log.ts:23`).
  - The guard: `scripts/arch/signatures.ts:305-306`, pattern `/\bDate\.now\(\)/`. `Date.now` passed by reference has no `()`.
- **Canonical:** the `Clock` `startAgent` receives (`serve.ts:102`) is the service's one clock; `startService`, the recorder and the log take it.
- **Migration:** `ServiceOptions.now` required; `serviceOver` passes `() => instantMs(o.clock.now())`; the recorder and log take `o.clock.now`.
- **Spec/ADR:** none.
- **Guard:** widen `clock-now` to `/\bDate\.now\b/` with tests for both forms; the type (a required `now`) does the rest.
- **Lesson:** 8 (a guard built for one form). The signature's tests name only the call form.
- **Status:** open

#### R-667 The read tools' output schemas restate core's read types by hand; only a test's parse ties them
- **Reviewers:** G-7
- **Severity:** debt
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** debt.
- **Evidence:**
  - Hand-written shapes: `apps/agent/src/reads/tasks.ts:23-60`, `:181-230`; `reads/catalogues.ts:18-37`, `:56-85`, `:104-116`.
  - Core's types for the same values: `packages/core/src/task-as-read.ts:87-104` (`state: 'moves' | 'last' | 'inert' | 'unreadable'`, `status: 'open' | 'done'`), and `viewsAsListed`, `agentContext`, `listedItems`.
  - Nothing types the join: `answerOf(lines, data: Record<string, unknown>)`, `apps/agent/src/answer.ts:42`.
  - The only tie: `apps/agent/src/testing.ts:72` parses an answer against its schema, for the shapes a test happens to produce.
  - The SDK checks every answer against the schema at run time (`node_modules/@modelcontextprotocol/server/dist`: "Output validation error: Invalid structured content for tool"), so a value core adds to a union fails the whole call (a page of `run_view`, not one task).
  - The writes already do this by type: `TakesStepInput`, `apps/agent/src/writes/write-tool.ts:192-198`.
- **Canonical:** the schema is the description for the client, the core type is the truth; a type test holds them equal, as the writes' inputs are held.
- **Migration:** `answerOf<S extends z.ZodObject>(lines, data: z.infer<S>)` with the tool's schema; a type test per read tool: `z.infer<typeof OUTPUT>` assignable both ways with core's return type.
- **Spec/ADR:** none.
- **Guard:** the type test (first choice in the prompt's order).
- **Lesson:** 2 (a contract changed in one layer); its guard is types, which this join does not have.
- **Status:** open

#### R-668 The installer writes the same thing twice: the program's swap, and a file written whole
- **Reviewers:** G-8
- **Severity:** debt
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** debt.
- **Evidence:**
  - The swap (remove `.new` and `.old`, copy each part, move the old aside if there, move the new in, remove the old): `apps/agent/src/install/linux.ts:155-171` and `macos.ts:150-162`.
  - A file written to a temporary name and renamed: `apps/agent/src/folder.ts:47-62` (`writePrivateFile`, fsync, cleans up on failure) and `install/apply.ts:49-54` (`writeWhole`, no fsync, leaves its `.tmp` on failure). `folder.ts` is already in the installer's bundle (`macos.ts:7` imports it).
- **Canonical:** `programSwapSteps(download, program, extra?)` in `install/steps.ts`; one `writeFileWhole(path, text, mode)` in `folder.ts`, which `writePrivateFile` calls with 0600.
- **Migration:** as named; both plans' tests keep their listed steps unchanged.
- **Spec/ADR:** none.
- **Guard:** jscpd over `apps/agent/src/install` at its current threshold does not see step lists; a test that both plans contain `programSwapSteps`' output for their paths.
- **Status:** open

#### R-669 Each change's words are wired twice: in its command, and in `describe-step.ts`'s `KINDS`
- **Reviewers:** C-4
- **Severity:** debt
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** debt (it will grow with every command an agent tool mirrors).
- **Evidence:** which label a change gets, and which events follow it in which order, is written once per command and again per `AgentStep` kind:
  - a new task: `packages/core/src/commands/task-entry.ts:32-47` and `packages/core/src/commands/describe-step.ts:112-124`;
  - completing and reopening: `commands/tasks.ts:134-166` and `describe-step.ts:134-137`, `:161-164`;
  - a move to a view: `commands/tasks.ts:180-207` and `describe-step.ts:127-131`;
  - deleting: `commands/tasks.ts:273-286` and `describe-step.ts:166-172`;
  - tags: `commands/tags.ts:23-40` and `describe-step.ts:174-175`;
  - the rest of `KINDS` (`describe-step.ts:143-181`) likewise.
  The leaves are shared (`step-events.ts`, `step-words.ts`, `toastFor`), so the *words* have one owner; the *wiring* has two.
- **What holds them equal today:** `packages/core/src/commands/describe-step.test.ts:103-417`: 29 cases, at least one per step tool (`:406-409` reads `AGENT_TOOLS`), each running the app's command on one core and `describeLabel` on another. Two limits: the agent side builds its `AgentStep` by hand (`:104-110` and every case), so the real steps' outputs (`agent/steps/*.ts`: `fields`, `titles`, `inboxInstead`) are held only by their own tests; and a branch with no case (several tasks, a step that wrote nothing, a question answered) can drift unseen.
- **Canonical approach:** one function per kind of change that returns `{ label, events }` from what the operation returned and the change set, called by the command and by the agent's step alike (`describe-step.ts`'s `KINDS` is that function already; the commands should call it rather than compose their own). The command then keeps only what is the app's: its `when`, its keys, its `ui(ctx)` questions.
- **Migration:** kind by kind, behind the existing equality test (it should pass unchanged at every step): move a command's label-and-events into its `KINDS` entry, call it from the command, delete the command's copy; last, the equality test shrinks to "the command and the step call the same function" plus the leaves' own tests.
- **Spec or ADR:** no behaviour change. An ADR only if the owner wants `commands/` split into "the app's commands" and "a change's words" (the agent imports four modules from `commands/` today: `describe-step`, `step-events`, `toasts`, `undo`).
- **Guard:** a type: `undoable`'s `label` parameter accepts only a `Labelled` made by `KINDS`, so a command can't word a mirrored change itself; until then, the equality test's agent side should run the real step (`AGENT_STEPS[tool]`) instead of a hand-built `AgentStep`.
- **Lesson:** 3 again (a fix that writes a new copy): the guard here *is* built from the catalogue (`AGENT_TOOLS`), which is why it has held; it checks one case a tool, not the wiring.
- **Status:** open

#### R-670 None of core's agent tests run on Evolu, the only storage the agent ships on
- **Reviewers:** T-9
- **Severity:** debt
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** debt
- **Evidence:** ADR 049 decision 3: a test that makes its core with `await testCore(` runs again on Evolu
  (`vitest.config.ts:9-13`, held by `tests/integration/both-adapters.test.ts`). `git grep -c "await testCore("` over
  `packages/core/src/agent`, `apps/agent` and `tests/sync/agent*`: none. Every one uses `createTestCore`, the SQLite
  stand-in: `packages/core/src/agent/runner.test.ts` (24 uses), `undo-list.test.ts` (8), `ceiling.test.ts` (6),
  `gate.test.ts`, `reads.test.ts`, `retry.test.ts` (5 each), `undo.test.ts` (2), `apps/agent/src/testing.ts:57,94`.
  What Evolu does see of the agent: each write tool once (`tests/sync/agent-writes.test.ts`), undo
  (`agent-undo.test.ts`), join, serve, the download, and that local rows stay local (`tests/sync/local-tables.test.ts`).
  What it never sees: a ceiling reached and its hour's count read back ([AGENT-30]), a retry answered from the kept
  answer, the undo list trimmed (`kept.ts`), each over the local tables, in one transaction with the synced rows. The
  storage contract's own tests cover local writes on both adapters (`packages/storage/src/contract.test.ts`), which is
  why this is debt and not a hole.
- **Canonical:** the runner's, the ceiling's, the retry's and the undo list's tests make their core with
  `await testCore(…)` (it takes the same options), so `test:evolu` runs them; a test that needs the stand-in itself
  (a storage it wraps, `runner.test.ts:65`) keeps `createTestCore` in a file of its own, as
  `both-adapters.test.ts:23-25` requires.
- **Migration:** file by file; `startedAgentRunner` already takes any `TestCore`.
- **Spec or ADR:** none.
- **Guard:** `both-adapters.test.ts` gains a list derived from `LOCAL_SCHEMA`'s agent tables: every test file that
  writes one is in `ON_BOTH_ADAPTERS`, or exempt with a reason.
- **Status:** open

#### R-671 The test folder's owner can't be reached from an app's tests, so the agent's tests copied it twelve times
- **Reviewers:** T-6, G-15; merged
- **Severity:** debt
- **Merger:** T names the cause (the rule that keeps `apps/` out of `tests/`), G the copies; T's canonical owner (`scripts/lib/test-dir.ts`) is the merged one, not a second helper in `apps/agent/src/testing.ts`. The reviewer's evidence as written; not re-read by the merger.
- **From T-6** (The test folder's owner can't be reached from an app's tests, so the agent's tests copied it 12 times):
  - **Reviewer's severity:** debt
  - **Evidence:** the owner is `tests/setup/test-dir.ts:6-24` (`testDir`, `fileDir`, `testDirWithin`; signature
    `temp-dir-by-hand`'s message names it, `scripts/arch/test-signatures.ts:233-234`). `apps-never-import-tests`
    (`.dependency-cruiser.arch.mjs:13-19`, `from: ^apps/`, no exemption for test code) forbids an app's test to import
    it; `apps/agent/src/control.test.ts:34` says so ("an app's test makes its own: it can't reach tests/"). The copies,
    each `tempDir(…)` + `onTestFinished(() => dir[Symbol.dispose]())`: `apps/agent/src/audit.test.ts:19-23`,
    `bridge.test.ts:116-118`, `commands.test.ts:14-18`, `control.test.ts:35-39`, `folder.test.ts:9-13`,
    `installation.test.ts:14-18`, `lock.test.ts:10-14`, `log.test.ts:10-14`, `serve.test.ts:10-14`,
    `install/apply.test.ts:9-13`, `install/macos.test.ts:106-107`, and five in `service.test.ts` (16 copies of the
    dispose line in 12 files; `git grep -c`). `packages/storage`'s tests import the owner
    (`packages/storage/src/evolu/node.test.ts:5`), as the rule only binds `apps/`.
  - **Why the lesson's guard didn't hold (lesson 3, "an owner callers can't reach"):** `temp-dir-by-hand` matches
    `mkdtemp` only, the form before the owner existed; a copy of the owner's three-line wrapper is under jscpd's 8
    lines; and the rule that made the owner unreachable is itself a guard.
  - **Canonical:** the owner where every test can import it: `scripts/lib/test-dir.ts` beside `temp-dir.ts` (the agent's
    tests already import `scripts/lib/temp-dir`), `tests/setup/test-dir.ts` gone or re-exporting nothing.
  - **Migration:** move the three functions; the 12 files and the current importers of `tests/setup/test-dir` (about 25 files) take
    it from there; delete the comment at `control.test.ts:34`.
  - **Spec or ADR:** none (ADR 163's owner moves; `docs/owners.md`'s row).
  - **Guard:** `temp-dir-by-hand` gains the second form: `tempDir(` or `tempDirWithin(` in a `*.test.ts` outside the owner.
- **From G-15** (The tests' temporary folder is written eight times):
  - **Reviewer's severity:** minor.
  - **Evidence:** the same four lines (`tempDir`, `onTestFinished`, a path): `audit.test.ts:19`, `installation.test.ts:14`, `control.test.ts:35`, `serve.test.ts:10`, `log.test.ts:10`, `commands.test.ts:14`, `folder.test.ts:9`, `install/apply.test.ts:9` (and `lock.test.ts:10`, `bridge.test.ts:116` in their own form).
  - **Canonical:** `testFolder(name)` in `apps/agent/src/testing.ts`, beside `tokenEntry`.
  - **Lesson:** R-644 fixed the tokens and the served account in these same files and left this helper (lesson 1: the class fixed where it was named).
  - **Guard:** jscpd over test code, if T's finding on it lands; otherwise the reviewer.
- **Status:** open

#### R-672 The rule that keeps test helpers out of product code names two of the eight helpers
- **Reviewers:** T-8
- **Severity:** debt
- **Merger:** **Confirmed** by reading `.dependency-cruiser.arch.mjs:36-42`: `to` is core's and the app's `testing.ts` alone.
- **Reviewer's severity:** debt
- **Evidence:** `test-helpers-only-in-tests` (`.dependency-cruiser.arch.mjs:36-42`): `to:
  ^(packages/core/src/testing|apps/app/src/state/testing)\.ts$`. The catalogue is `TEST_SUPPORT`
  (`scripts/lib/paths.ts:68`), which matches eight tracked files: also `apps/agent/src/testing.ts` (new in Phase 8; it
  imports `vitest`), `packages/storage/src/testing.ts`, `packages/filter/src/testing.ts`, `packages/ui/src/testing.ts`,
  and both `arbitraries.ts`. Product code importing any of those six fails no rule (no instance today: `git grep` for
  a `/testing'` import outside test code is empty). For the agent the bundle would then carry Vitest into a download.
- **Canonical:** the rule's `to` is `TEST_CODE_PATTERN`'s support part, as its `pathNot` already is (rule 4: lists
  derived from the catalogue).
- **Migration:** export a `TEST_SUPPORT_PATTERN` from `paths.ts` (as `TEST_CODE_PATTERN`, `:91`), use it in the rule.
- **Spec or ADR:** none.
- **Guard:** the rule itself; a line in `scripts/lib/paths.test.ts` that a file added under `TEST_SUPPORT` is refused.
- **Status:** open

#### R-673 The scoped review's counter reads a review fix in one written form; Phase 8 writes another, so a review is called due at about half the units ADR 170 means
- **Reviewers:** T-7
- **Severity:** debt
- **Merger:** The pattern read (`scripts/arch/periodic.ts:17`); T's counts not measured again. The body line is a change to the process: Q159.
- **Reviewer's severity:** debt
- **Evidence:** `REVIEW_FIX` (`scripts/arch/periodic.ts:17`): `^\w+(\([^)]*\))?!?: review (\d+'s )?(notes? )?[FN]\d`,
  its comment "every form in `git log`". Since `0eb49b5e`, 171 of 472 subjects name a review; the pattern matches 14.
  The forms in use now end the subject: "(review of 7f9b4ea)", "(7e review 3)", "(review fixes)", "(7d review)".
  Measured with the module's own `productCommits`: since `0f95264` (the last scoped review) 23 product commits are
  counted, 11 of them fixes of a commit review by their subject; since `a08d227`, 97 counted, 30 such. So
  "a scoped review is due" (`verify:commit`'s REVIEW DUE, `scopedReviewState`, `:87-93`) comes at about half the
  "6 units" ADR 170 means.
- **Why the lesson's guard didn't hold (lesson 8, "a parser built for one form"):** the pattern's test names the forms
  of November; no test reads the corpus (`git log`), and the subject's wording is nobody's contract.
- **Canonical:** a commit says it is a review fix in one checked place, as `review-fixed:` and `review-deferred:`
  already do in the body (`scripts/review/lib.ts:82-87,129-130`): a body line (`review-of: <sha>`), read by
  `productCommits`; the subject stays free text.
- **Migration:** `commitsSince` returns the body; `productCommits` reads the line; `docs/reviews/commit-review.md`
  step 3 names it. Or, cheaper, widen the pattern to the trailing forms (it will drift again).
- **Spec or ADR:** `docs/process.md` (the owner's yes: it changes when a review is called due).
- **Guard:** a test over the real `git log` of the last 200 commits: every subject that contains "review" is either
  read as a fix or listed as not one.
- **Status:** open

#### R-674 Seven TypeScript files are type-checked by no project, the deployed relay's entry point among them
- **Reviewers:** T-3
- **Severity:** debt
- **Merger:** `tsconfig.scripts.json`'s `include` read (`scripts/**`, `vitest.config.ts`, ui's tests); the other eight projects' lists not re-run.
- **Reviewer's severity:** debt
- **Evidence:** `docs/process.md`'s checks table: "Types: every package, app, script and test". Listed by
  `tsc --listFilesOnly` over every project `npm run typecheck` runs (three root projects and six workspaces) against
  `git ls-files '*.ts'`: outside all of them are `infra/relay/relay.ts` (the deployed relay's entry point: it wires
  `createRelay`, `createRelayDeps`, `runMain`, the gate), `playwright.config.ts`, `playwright.chaos.config.ts`,
  `playwright.perf.config.ts`, `playwright.sweep.config.ts`, `playwright.visual.config.ts`, and
  `packages/ui/histoire.config.ts`. No test starts `relay.ts` either (the sync tests build their own relay from the
  same package, `tests/sync/relay.ts:13-14`), so a change in `@evolu/nodejs`'s relay API shows first when
  `deploy:relay` checks the live `/version`.
  The existing guard covers `tests/` only (`scripts/lib/paths.test.ts:192-201`).
- **Canonical:** every tracked `.ts` is in a project. `tsconfig.scripts.json`'s `include` gains `infra/relay/*.ts`,
  `playwright*.config.ts` and the histoire config (or a small `tsconfig.infra.json` if the relay's own
  `node_modules` types disagree with the root's).
- **Migration:** the include; fix what `tsc` then says.
- **Spec or ADR:** none.
- **Guard:** the `paths.test.ts` test widened from "every `.ts` under `tests/`" to "every tracked `.ts` and `.mts`"
  against the union of all projects' includes.
- **Status:** open

#### R-675 The web app can't be fixed until 0.10.2 ships: the hotfix route `docs/progress.md` names doesn't pass `deploy:web`, and nothing but that note stops a deploy of `main`
- **Reviewers:** S-7
- **Severity:** debt
- **Merger:** The ancestry confirmed (R-649); `scripts/lib/deploy-web.ts:72-77` not re-read. **Goes away when 0.10.2 ships** (Q152); its gate is in Q159 and isn't recommended if 0.10.2 comes first.
- **Reviewer's severity:** debt.
- **Evidence:**
  - The note: `docs/progress.md:20` ("no web deploy from main before 0.10.2's native release (a web hotfix deploys from a commit before ebf2efa)").
  - The gate: `scripts/lib/deploy-web.ts:72-77` refuses any branch but `main` and a HEAD its upstream lacks; [SYNC-14] (`docs/spec/sync-security.md`: "never a working copy or another branch"). A commit before `ebf2efa8` is 178 commits behind `main`'s HEAD (`git log --oneline b449c45..HEAD | wc -l`); a hotfix on top of it is a branch, which is refused. So there is no route for a web fix short of 0.10.2 or of going around the script.
  - The other way round, nothing holds ADR 240 decision 4: `aa8ccec` is `main`, pushed, with a passed full run (`docs/progress.md:23`), so `npm run deploy:web` at HEAD would upload [DATA-42]'s writer today. ADR 240 says "No new check" (`docs/adr/240-…:19`); the rule lives in the runbook's sentence (`docs/runbooks.md:29`) and this note.
  - The cost if it slipped is small and known (ADR 240 decision 4: an older native app reads the new setting as unset; `v0.10.1:packages/core/src/settings.ts:190-199`, `settingProblem`: "A key no reader knows is no problem"). The cost of the wait grows with its length: the web app and TestFlight are 178 commits behind, with fixes in *Unreleased* (`docs/CHANGELOG.md:14-21`) that web users don't have.
- **Canonical:** 0.10.2 first (also R-649's answer): it removes the wait rather than guarding it.
- **Steps:** if the wait is to last, either the note says the truth (no web deploy at all until 0.10.2), or the gate learns one fact: a commit trailer the reviewer's *Writes* item already decides (ADR 240 decision 4's "marked as such in review"), which `deploy:web` refuses until a release tag contains it. That is a new gate (rule 11): the owner's yes, and this is its first measured case.
- **Spec/ADR:** ADR 240 amendment if the gate is built. **Guard:** as above.
- **Also:** Other things 0.10.2 carries that I checked and found in order: the *Unreleased* section names the home time zone, ADR 251's change, the `agent:` label, ADR 248/249, the undo fixes (`docs/CHANGELOG.md:7-21`); the agent's local tables are local, never synced ([SYNC-02], [DATA-13]); an older app tolerates the new setting row (above). B-246 (the zone picker's old names in Chromium) is open and correctly marked "before the agent's rollout".
- **Status:** fixed (0.11.0 shipped first, out everywhere: the web app at f80842d, 247f64b; nothing waits on a hotfix route)

#### R-676 Backlog entries that are no longer true (B-223 and B-228 built; B-222, B-227 and B-19 to cut; B-90, B-28, B-85 point at lines that moved)
- **Reviewers:** S-8, C's note on B-19; merged
- **Severity:** debt
- **Merger:** B-227's and B-228's "*Designed: ADR 250 … built in its build order*" read in `docs/backlog.md:26-27`; the rest as S wrote it. C's note on B-19 says the same as S's last point. For B-227, `docs/phases.md`'s Phase 8 already says "Task links (ADR 250 decision 18) come with a later native release, off the critical path", which settles AU's Q-AU1 (not the owner's): the entry and `docs/progress.md`'s *Later* say "the native release after 0.10.2".
- **From S-8** (Backlog entries that are no longer true):
  - **Reviewer's severity:** debt (the backlog is read first by every review and plan; these mislead).
  - **Evidence:**
    - **B-223** (`docs/backlog.md:33`) and **B-228** (`:26`) are built: both still read "*Designed: ADR 250 … built in its build order*". ADR 250's *As built* records them (`docs/adr/250-…:111` presets and ceiling, `:114` `undo`, `:117` the person's undo); [AGENT-29], [AGENT-30], [AGENT-28] have tests. By the backlog's own rule (`docs/backlog.md:3`) they should have left with those commits.
    - **B-222** (`:34`) is built except one part it names: "the owner's setup in `docs/runbooks.md`" for the remote route, which `docs/runbooks.md:14-22` doesn't hold. The entry should be cut to that.
    - **B-227** (`:27`) is true (links, build order 9) but still says "An ADR before Phase 8's code"; ADR 250 decision 18 is that ADR.
    - **B-90** (`:124`) cites `navigation.ts:25`: no such file in `apps/app/src/state` (`git ls-files | grep navigation.ts` gives only `packages/core/src/commands/navigation.ts`); `phone-stack.ts:33` and `sync.ts:144` no longer hold the lines it describes (`apps/app/src/state/phone-stack.ts:30-35` is a doc comment; `sync.ts:142-146` is the status watcher's options).
    - **B-28** (`:141`) cites `packages/storage/src/evolu/node.ts` `:94` and `:106`; the two disables are at `:163` and `:175`.
    - **B-85** (`:118`) cites `commands/tasks.ts:161` and `openDescendantIds`; the name no longer exists (`git grep openDescendantIds` is empty) and `packages/core/src/commands/tasks.ts:159-162` is inside the completion's label callback.
    - **B-19** (`:139`): its trigger ("when a second client (the phone's own editor, the agent) needs them") has come and gone the other way: the agent got its own maker in core (`packages/core/src/changed.ts:1-4`, `operations/if-unchanged.ts`), and `changedFields`/`rowEditOf` stay in ui (`packages/ui/src/logic/view-editor.ts:152`, `quick-entry.ts:418`). The entry should say what is still wanted, or go.
  - **Canonical:** the backlog's own rule. **Steps:** one records unit: remove B-223 and B-228 naming them; cut B-222 and B-227; re-point B-90, B-28, B-85; decide B-19.
  - **Guard:** `docs:check` already checks the paths the runbook names; the same path-and-line check over `docs/backlog.md`'s `file:line` references would have caught B-90 and B-28 (an extension of an existing check, still the owner's yes under rule 11).
  - **Lesson 13's guard** (every whole-repo review reads the backlog first) is what found these; it held.
- **From C's note to the merger:**
  - **B-19** (`docs/backlog.md:139`) says `changedFields` and `rowEditOf` move to core "when a second client (the phone's own editor, the agent) needs them". The agent is built and didn't need them: it brands its own patch (`packages/core/src/operations/if-unchanged.ts:86`, a third maker of `Changed<T>`, named in `packages/core/src/changed.ts:1-4`). The entry's trigger has passed without firing; it should be reworded to what is still wanted, or closed with the reason.
- **Status:** fixed in the records unit of 2026-12-09 (B-223, B-228 removed; B-19 closed: the agent's maker is core's own, the editors' diffs stay theirs; B-222 and B-227 cut; B-90, B-28, B-85 name things, not lines)

#### R-677 The store's surface still offers the row's unguarded `select` and `openRow`, and three more members only tests read, outside `testing`
- **Reviewers:** AU-1
- **Severity:** debt
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** debt
- **Evidence:**
  - `apps/app/src/store-surface.ts:50-51` puts `select` and `openRow` on the surface; `:56-61` are the guarded `rowClicked` and `rowOpened` that ADR 242 added beside them.
  - No product file reads `store.select(` or `store.openRow(`: the only row paths are `apps/app/src/AppListScreen.vue:85,87`. About 130 calls in 21 store test files do (`apps/app/src/state/selection.test.ts` 19, `folds.test.ts` 26, `entry.test.ts` 22, …).
  - The same holds for `on` (`store-surface.ts:34`), `idle` (`:39`) and `core` (`:25`, read once by the dev hook, `App.vue:260`).
  - `testing` (`store-surface.ts:190`) is where R-160 put "what only tests read", and it already holds the guard's own `ignored` (`:192`).
- **Why it matters:** a new component that binds `@select="store.select(...)"` compiles, works, and goes round the click guard ([CMD-33]). When the guard is turned on (B-238) that is a click acting on a row the person didn't aim at.
- **Canonical approach:** the surface offers only what product code reads. `select`, `openRow`, `on`, `idle` and `core` move under `testing` (the dev hook takes `testing.core`); the tests call `store.testing.select`.
- **Migration:** move the five members; rename the test calls with the type checker (lesson 12: not a scripted replace); `exposeTestReads(store.value.testing.core)`.
- **Spec or ADR:** none.
- **Guard:** a test built from the surface itself: every top-level key of `storeSurface`'s result but `testing` is read by a non-test file under `apps/app/src`. It starts at zero after the move.
- **Lesson 7 (a second path around the rule):** its guards are operations by id and the queue's entry points; neither sees the store's surface. R-160's signature (`store-testing-in-product`, `scripts/arch/signatures.ts:780`) checks one direction only, product code reading `testing`, not members product code stopped reading.
- **Status:** done (2026-12-28: the five members under `testing`, the signature reads every form, `store-surface.test.ts`)

#### R-678 The diagnostic log is still named after the wakes it began with, in four layers, and `state/wakes.ts` owns it on a Mac that has no wakes
- **Reviewers:** AU-2
- **Severity:** debt
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** debt
- **Evidence:**
  - The spec's name is "the diagnostic log" ([UI-113], [UI-116]); ADR 242's amendment put it on the Mac, ADR 243 filled it with errors, repairs, sync, clicks, reloads and the update check.
  - The shell: `apps/app/src-tauri/src/diagnostic_log.rs` exports `log_wake_lines`, `read_wake_log`, `clear_wake_log`; its `log_file` says of the file's name "from when it held the wakes alone".
  - The page: `apps/app/src/tauri-wakes.ts` holds both `DiagnosticLog` and `WakeShell`; `apps/app/src/state/wakes.ts` holds the wakes and `diagnosticsReader` (`:180`), `clearLog`, `shown`, `copy`, `setDetailed`, `slowJobLogger` (`:287`), `guardNoter` (`:313`), none of which need a wake.
  - The state and the surface: `state.wakeLog` (`state/app-state.ts:372`); `copyWakeLog`, `pageHiddenForWakes` beside `diagnostics` (`store-surface.ts:128-131`).
  - Core (reviewer C's, named for the merger): `wake-log.ts`, `readWakeLog`, `WAKE_STEPS`, `WAKE_WORDS` (which `DiagnosticsHelp.vue` reads 9 times for words about diagnostics), `WAKE_LOG_LIMIT`.
- **Why it matters:** a session looking for the Mac's diagnostics, or for the click guard's log line, has to know to open `wakes.ts`. The next line added goes to whichever of the two names its author finds first.
- **Canonical approach:** two owners by the spec's two concepts. `state/diagnostics.ts`: reading, showing, copying, clearing, *Detailed timing*, the slow-job and click-guard lines. `state/wakes.ts`: iOS's wakes alone, writing through it. The same split for `tauri-wakes.ts` and the shell's command names. The file on the device keeps its name (a rename would lose the kept log).
- **Migration:** one unit, renames by the type checker; the Rust command names and `tauri-wakes.ts` together (`host-signatures.ts`' tests hold the pairs); `docs/owners.md`' rows.
- **Spec or ADR:** none (the spec already says "diagnostic log").
- **Guard:** a signature: `wake` in an identifier of a file that imports no wake type is hard to write exactly; a reviewer item, with the owner map's row naming the two owners.
- **Status:** open

#### R-679 Whether a right-click menu is open is held in four places, kept in step by events and four patches
- **Reviewers:** U-2
- **Severity:** debt
- **Merger:** The reviewer's evidence as written; not re-read by the merger. U's question (Q-U2: now, or leave it with B-69) is **not the owner's**: the counter is a refactor with no behaviour change that closes B-69 without the new signature B-69 waits for; it takes its place in the order of work.
- **Reviewer's severity:** debt (works today; its correctness rests on the order an emit and a watcher run in).
- **Evidence (the holders):**
  1. Reka's `ContextMenuRoot` (the real one; "Reka's root can't be held closed", `ContextMenu.vue:76-80`).
  2. `ContextMenu.vue:56` `shownOpen`, "as last reported", so it can report a close on unmount (`:61-63`).
  3. The store: `apps/app/src/state/app-state.ts:200` `menu`, set by `menuShown` (`apps/app/src/state/phone-history.ts:280-283`), cleared by Back (`:244`) and by a watcher when the menu's surface goes (`:270-275`); passed back down as `:menu-open="store.state.menu === 'row'"` (`apps/app/src/AppListScreen.vue:47,105`, `App.vue:434,468,498`).
  4. `TaskList.vue:169` `menuHeld`, a third copy fed by the same `toggled` event (`:372`), read by the row gestures; and the key scopes' stack, which holds a modal scope while it is open (`logic/keymap.ts:249-253`).
- **The patches that keep them equal:** the prop means "closed by its owner" only when it is exactly `false`, and "no owner" when left out, so eight components declare `withDefaults(… undefined)` with the same comment (`ContextMenu.vue:37`, `BarMore.vue:19`, `PaneHeader.vue:22`, `DetailPane.vue:58`, `ViewHeader.vue:62`, `Sidebar.vue:77`, `TaskList.vue:123`, `TrashScreen.vue:34`); `ClosedWhenEmpty` (`ContextMenu.vue:81-87`); the unmount report (`:61-63`); the store's surface watcher, whose comment says it exists for "whatever its component said or didn't as it went" (`phone-history.ts:267-269`).
- **Why it is fragile:** in the app the prop is never left out: it is `false` whenever the store does not hold that menu. A menu opening is therefore, for an instant, open in Reka with `open === false` from its owner, which is `ClosedWhenEmpty`'s condition to close it (`ContextMenu.vue:84`). It survives because `toggled` emits synchronously and the store assigns synchronously (`phone-history.ts:281`) before the `watchEffect` runs. d50771a's regression (every menu closed as it opened, B-69) was this same mechanism failing by another route.
- **Backlog:** B-69 holds the symptom's guard (a signature for three-state boolean props) and counts six such props; there are eight now (`ViewHeader`'s and `BarMore`'s came after). It does not hold the structure.
- **Canonical approach:** one owner of "which menu is open": the store, by name, with the component told to close by an event rather than by a level. `ContextMenu` takes a `closeSignal` (a counter, as `focusKey`, `groupFocus.n` and `jump.n` already are: §3 "Tell whether something changed: a counter"), not a boolean that must be read as three states; a counter that never changes closes nothing, so the eight `withDefaults` and the "left out" case go. `TaskList.menuHeld` reads the same reported state the store gets instead of keeping its own.
- **Migration:** `ContextMenu`'s `open` prop becomes `close: number`; the store bumps it where it now writes `state.menu = null` (`phone-history.ts:244,273`); the seven pass-through props are renamed by the type checker; the stories that pass `menuOpen` follow.
- **Spec or ADR:** none ([UI-87]'s behaviour is unchanged).
- **Guard:** the type: a counter prop cannot be confused with a boolean, which closes B-69 for these eight without the new signature it waits for.
- **Status:** open

#### R-680 Six components hold decision logic that no unit test can reach, since ui mounts no component in a test
- **Reviewers:** U-4
- **Severity:** debt
- **Merger:** The reviewer's evidence as written; not re-read by the merger. Its size rule for a component's script is a new check (Q159: not recommended; the modules move by the reviewer's item).
- **Reviewer's severity:** debt. `docs/architecture.md` §2: "Logic beyond a few lines goes to a tested `.ts` module."
- **What held:** most do exactly that (`list-entry.ts`, `completion-list.ts`, `entry-field-keys.ts`, `entry-answers.ts`, `field-size.ts`, `row-gestures.ts`, `sidebar-drag.ts`, `view-editor.ts` each took a component's logic out, with a host interface a test fakes). The ones left:
  - `PickerDialog.vue:78-114`: the time box's flow: whether a pick waits on the box, what Enter in the box picks, *No time* (four functions, three refs). It also works out "what Enter in the line would pick" a second time (`:104-106`, `pickerList(...)[0]`), beside the combobox's own answer (`Combobox.vue:59-62`, `startRow`, which also knows the ticked item).
  - `Combobox.vue:57-112`: the start item, the highlight raced against Reka (`highlights` counted, B-135), Enter held while loading. B-80 holds the last of these only.
  - `TaskRow.vue:72-109`: the row editor's end (`done`, `edit()`, `finish('enter' | 'blur')`: blocked on Enter, cancelled on blur).
  - `EntryField.vue:86-113,153-181,224-241`: the parts kept as text, removing and reopening an own field, the "fresh" part Backspace keeps. `editOwn` writes quick-entry text by hand, `` `/${t.name} ` `` (`:171`), which core's completion also writes (`packages/core/src/completion.ts:96`, `` `/${f.name} ` ``): two writers of how a field is typed.
  - `SyncDialog.vue:83-103`: the scan's start, end and where the focus goes.
  - `PropertyEditor.vue:53-60`: "empty clears, text that doesn't read is kept with a note" ([PROP-20]'s rule, decided here).
- **Why it matters:** each is covered only end to end (priority 6: "important logic runs only through end-to-end tests"), where a failure names a screen, not a rule; and the next change to any of them has no fast test to revert-and-watch (lesson 9).
- **Canonical approach:** the pattern the package already has: a `logic/` module with a host interface per component (`picker-time.ts`, `row-edit-end.ts`, `kept-parts.ts`), the component binding it. `editOwn`'s insert comes from core's field (`completionItems`' own `insert`), not a second template literal.
- **Migration:** one component per unit, the time box first (it composes four core functions and holds the only second computation). B-80's "first component-mount test" is the alternative; it buys less, since these are decisions, not drawing.
- **Spec or ADR:** none.
- **Guard:** `every-module-tested.test.ts` already holds every logic module to a test; the missing half is a size rule for a component's `<script>` (lines of script outside imports, props and emits). That is a new check, so the owner's yes first (rule 11); without it, a reviewer item.
- **Status:** open

#### R-681 `rename_tag` and `delete_tag` take the tag as typed while every other tag input is normalised
- **Reviewers:** C-6
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** minor.
- **Evidence (probe `p2.mts`):** a task made with `tags: ["Work"]` holds `work`; `rename_tag { from: "#Work", to: "job" }` → "No task has ##Work: list_tags lists the tags." (the `#` doubled); `from: "WORK"` → "No task has #WORK"; `from: "work"` → done. `packages/core/src/agent/steps/organise.ts:39-43` (`noSuchTag` takes `tag` raw and words it `#${tag}`), `:52` normalises `to` only; `update_task`'s tags are normalised (`packages/core/src/operations/task-lists.ts:52-55`).
- **Canonical approach:** `from` and `tag` through `normalizeTag` before the lookup (a tag is stored normalised by every writer; one stored otherwise by an import is still found by its stored text as a second try, which the comment "as stored, its case too" asks for), and the words through one `#tag` maker.
- **Guard:** a test over the tag inputs of every tool (from the tools' schemas): each takes `#Tag` and `tag` alike.
- **Status:** open

#### R-682 The same refusal worded two or three ways, and `after`/`before` read twice
- **Reviewers:** C-7
- **Severity:** minor
- **Merger:** The value quoted twice (`“"tomorrow"”`) seen in the merger's rerun of C's probe; the rest as written.
- **Reviewer's severity:** minor.
- **Evidence:**
  - "Give after or before, one of them." and the `Position` made from them: `packages/core/src/agent/steps/create-task.ts:95-96,112-117` and `agent/steps/moves.ts:48-55`.
  - A value its property can't hold: `create-task.ts:69` (`“${String(value)}”`: a list prints as `a,b`) and `agent/steps/update-task.ts:59` (`“${JSON.stringify(value)}”`: the probe printed `“"tomorrow"”`, quoted twice).
  - No such view: `create-task.ts:132` ("There is no view <id>: list_views gives each one’s id."), `agent/task-reads.ts:106` (`VIEW_GONE_TEXT`), `packages/core/src/views.ts:333` ("That view doesn’t exist.", what `update_view` and `delete_view` answer).
  - No such task: `packages/core/src/live-tasks.ts:13` (`NO_SUCH_TASK`), the same sentence by literal at `packages/core/src/operations/tasks.ts:398`, `create-task.ts:136`, `agent/task-reads.ts:176`.
- **Canonical approach:** `agent/steps/fields.ts` owns a call's place (`positionOf(input)`) and a value's refusal (`notAValueText(key, value)`), as it owns the phrases; `agent/words.ts` owns "no such view" and "no such task" once, with what to call next, and the steps catch core's own (`getView`, `liveTask`) into them.
- **Guard:** jscpd didn't see these (too short); a test that every refusal a step returns for a missing id names the listing tool is the cheap one.
- **Status:** the value quoted twice fixed in c704c8e (`notAValueText`); the rest open, with core's agent debt

#### R-683 Names that mean two things in core (`StepResult`, `knownOptions`, `readValue`)
- **Reviewers:** C-8
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** minor (B-60's class, in core).
- **Evidence:** `StepResult`: `packages/core/src/commands/undo.ts:18` (what an undo or redo did) and `packages/core/src/agent/runner.ts:66` (a write call's outcome), both exported. `knownOptions`: `packages/core/src/query.ts:110` (whether a stored `options` column reads, the gate's strict reader) and `packages/core/src/values.ts:106` (a list with only the options a property still has). `readValue`: `packages/core/src/quick-scan.ts:179` and `packages/core/src/agent/steps/fields.ts:53`.
- **Canonical approach:** rename the newer of each pair for what it is (`CallResult`; `knownOptionsColumn` or `readsAsOptions`, in line with `knownSort`, `knownGrouping`; `readPropValue`). With the type checker's rename (lesson 12), not a scripted edit.
- **Guard:** none worth building; a reviewer item.
- **Status:** open

#### R-684 The repairs' context is safe by a comment
- **Reviewers:** C-9
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** minor.
- **Evidence:** `packages/core/src/maintenance.ts:64-66`: "A spread context keeps the original's writer of decisions, which closes over that context's device: harmless while no repair records a decision (`tx.decide`); one that does needs a context made by `createContext` instead." The agent's runner already makes its repairs' context whole (`packages/core/src/agent/runner.ts:187`, `createContext({ …, device: REPAIR_DEVICE })`), and `maintenance` then spreads it again.
- **Canonical approach:** `repairContext` makes its context with `createContext` (one line), and the comment goes. CLAUDE.md rule 4: a lesson closes by a type or a test, never by a note to be careful.
- **Guard:** the type: `CoreContext` made only by `createContext` (a brand), so a spread copy doesn't compile where a context is asked for.
- **Status:** open

#### R-685 A removed token's day: the window is the generic `DAY_MS` in two packages, tied by a comment, and "still listed" is applied by one of its two readers
- **Reviewers:** C-10, G-9; merged
- **Severity:** minor
- **Merger:** One concept, [AGENT-28]'s and [AGENT-31]'s day: C found its length written twice, G its reader applied once. `apps/agent/src/commands.ts:112-123` read: `token list` prints every stored token, with no `stillListed`. One unit: `KEPT_MS` in `kept.ts`, and one `listedTokens(settings, now)` both readers use.
- **From C-10** ("A day" of keeping is the generic `DAY_MS` in two packages, tied by a comment):
  - **Reviewer's severity:** minor.
  - **Evidence:** `packages/core/src/agent/kept.ts:31-35` (`keptAge`: a step, a count and an answer are kept `DAY_MS`); `packages/core/src/agent/index.ts:28` exports `DAY_MS` "the day the agent keeps a removed token's name, and its logs by"; `apps/agent/src/tokens.ts:141` and `apps/agent/src/commands.ts:89` keep a removed token's name `DAY_MS`. [AGENT-28] ties them: "a removed token's steps are reached by its name for its day ([AGENT-25])". Change `keptAge`'s window and the names leave too early or too late.
  - **Canonical approach:** `KEPT_MS` in `kept.ts`, read by `keptAge` and exported for the token's name; the audit log's own day stays `DAY_MS`.
  - **Guard:** a signature isn't worth it; the type of `stillListed`'s window (`typeof KEPT_MS`'s brand) is, if any.
- **From G-9** ("Listed as removed for a day" is read two ways):
  - **Reviewer's severity:** minor.
  - **Evidence:** `apps/agent/src/tokens.ts:141` (`tokenToUndo` applies `stillListed`); `apps/agent/src/commands.ts:112-123` (`token list` prints every stored token); the old ones leave only when some command next writes the file (`commands.ts:89`).
  - **What happens:** `token list` shows a token removed three days ago; `undo --token` says no such token.
  - **Canonical:** `stillListed` at the reader: `readSettings` or one `listedTokens(settings, now)` both use.
  - **Spec/ADR:** none ([AGENT-31] already says a day).
  - **Guard:** a test of `token list` with a token removed over a day ago and no write since.
- **Status:** open

#### R-686 Small things copied inside core (a list of strings five times, a task's title by id five ways, B-247's local `isLiteral`)
- **Reviewers:** C-11
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** minor.
- **Evidence:** "a list of strings" written five times: `packages/core/src/agent/retry.ts:91`, `task-values.ts:50`, `repairs/old-type-values.ts:68`, `operations/task-lists.ts:155`, `operations/import-checks.ts:49`. A task's title by id with a fallback, each its own (`''`, `null`): `agent/steps/update-task.ts:96`, `agent/steps/task-status.ts:101`, `task-as-read.ts:125`, `commands/tasks.ts:276`, `commands/toast-words.ts:26`. `packages/core/src/commands/step-words.ts:42`'s local `isLiteral` is B-247, still open, and filter now exports the real one (`packages/filter/src/ast.ts:171`), so its fix is an import.
- **Canonical approach:** `isStrings` beside `isRecord` in filter (`ast.ts`), as R-647 did for `isRecord`; `titleOf(schema, id)` beside `Schema`.
- **Guard:** jscpd's threshold won't see one-liners; R-647's signature (`json-read-by-hand`) is the model if the owner wants one.
- **Status:** open

#### R-687 (suspicion) A home time zone the agent's machine doesn't know reads as "none set", and the agent answers "Set a home time zone in Settings → General first."
- **Reviewers:** C-12
- **Severity:** minor
- **Merger:** A suspicion, as C says: no zone was found that one platform knows and another doesn't. B-246 (Chromium's and Node's old zone names) is the nearest known case and is already before the rollout; R-710 gives the list one owner.
- **Reviewer's severity:** minor; **a suspicion**: I could not make a zone that one platform knows and another doesn't.
- **Evidence:** `packages/core/src/settings.ts:69-72` (the setting's reader: "a time zone this device knows", `isKnownZone`), `:184-186` (`homeTimeZone` → `null`), `packages/core/src/clock.ts:153-171` (`isKnownZone` asks the platform's `Intl`), `packages/core/src/agent/reads.ts:26-27` (`homeZoneRefusal` → `HOME_ZONE_NEEDED_TEXT`). The app that set the zone (WebKit, Chromium) and the agent (Node on Linux, macOS, WSL) each carry their own zone data; B-246 already records that Chromium names zones by their old names. If the agent's Node doesn't read a name the person's app wrote, every tool but three refuses with words that send the person to a setting that is set, and `settings.ts:121-122` warns on each read (each change the agent hears).
- **Canonical approach:** the reader tells "never set" from "set, and not known here" (it already does internally: the codec's `needs`), and the agent's refusal says the second in its own words ("This machine doesn’t know the time zone “X” the account’s home is set to: update the agent."). The same distinction would serve the app's Settings row.
- **Spec or ADR:** a clause in [AGENT-15].
- **Guard:** a test of `homeZoneRefusal` with a stored zone `isKnownZone` refuses.
- **Status:** open

#### R-688 A command's required flags are checked by hand in four places, and `help` shows them as optional
- **Reviewers:** G-10
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** minor.
- **Evidence:**
  - `apps/agent/src/args.ts:155`: every value flag is printed `[--x <x>]`. So `help` says `token add <name> [--preset <preset>]`, `undo [<n>] [--token <token>]`, `bridge [--token <token>]`, `join [--name <name>]`.
  - The hand checks: `commands.ts:210` (`undo` needs `--token`), `bridge.ts:59-60`, `tokens.ts:47-49` (an empty preset fails as "A preset is one of…"), `installation.ts:80` (an empty name through `labelProblem`).
  - [AGENT-31]: "the preset required, no default".
  - Also `commands.ts:196-200`: `token set <name>` with no flag writes the file and says "Changed the token".
- **Canonical:** `Shape.required: readonly string[]`; `shapeProblem` refuses a missing one in one sentence; `COMMAND_USAGE` prints it without brackets.
- **Spec/ADR:** none.
- **Guard:** `Shape`'s type (a `read` that takes a required flag as `string`, not `string | undefined`).
- **Status:** open

#### R-689 The bridge reads its token and port once, at start
- **Reviewers:** G-11
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger. Q163.
- **Reviewer's severity:** minor.
- **Evidence:** `apps/agent/src/cli.ts:40` (`bridgeTarget` once); `bridge.ts:37-54`; the bridge already opens a session again on a refusal (`bridge.ts:206-207`), but with the secret it started with (`bridge.ts:185-187`).
- **What happens:** a token removed and added again under the same name (a new id, a new Keychain item), a changed port, or a token added after Claude Desktop started: every request is answered with the first problem or a 401 until Claude Desktop is restarted. The 401's words do not say so.
- **Canonical:** the target is read where the session is opened (`reopen`), so one path covers the service's restart and the token's change.
- **Spec/ADR:** [AGENT-44] says nothing either way: Q163.
- **Guard:** a bridge test: the token replaced in the settings and the Keychain, the next call goes through.
- **Status:** fixed in the commit that records this (the target read at the first message and after a failed request; a moved port or secret sent again there when nothing was done; [AGENT-44]; tests in `apps/agent/src/bridge.test.ts`)

#### R-690 Comments that no longer describe the agent's code (the service's header says 2025-era clients are served statelessly)
- **Reviewers:** G-12, S-12; merged
- **Severity:** minor
- **Merger:** S-12 is G-12's first item, seen as a disagreement with [AGENT-37]. The reviewer's evidence as written; not re-read by the merger.
- **From G-12** (Comments that no longer describe the code):
  - **Reviewer's severity:** minor.
  - **Evidence:**
    - `apps/agent/src/service.ts:1-3`: "MCP 2026-07-28 and 2025-11-25 (served statelessly: the reads ask the person nothing), one MCP server per request". A 2025-era client is served in a session (`sessions.ts`), and the writes ask.
    - `apps/agent/src/ask.ts:92-93`: "(null: answer `refused` as it is…)". `ask` returns `{ kind: 'cannot', text }`, never null.
    - `apps/agent/src/bridge.ts:35`: names `bridgeRefusal`; the function is `bridgeKeychain` (`bridge.ts:57`), and no `bridgeRefusal` exists in the repo.
    - `apps/agent/README.md:34-35`: an update is "the service is stopped, the program replaced, the service started again". On Linux the program is replaced under the running service and then restarted (`install/linux.ts:155-176`); only the Mac stops first (`macos.ts:147`).
  - **Guard:** none cheap; the reviewer.
- **From S-12** (`service.ts`' header says 2025-era clients are served statelessly; [AGENT-37] and the code serve them in sessions):
  - **Reviewer's severity:** minor (a comment that no longer describes the code; G's file, reported here as spec disagreement).
  - **Evidence:** `apps/agent/src/service.ts:2` ("MCP 2026-07-28 and 2025-11-25 (served statelessly: the reads ask the person nothing)") against `docs/spec/agent-api.md:15` ([AGENT-37]) and `apps/agent/src/sessions.ts:1-5`.
  - **Steps:** reword with the file's next change.
- **Status:** open

#### R-691 Small repeats in `apps/agent/src`
- **Reviewers:** G-13
- **Severity:** minor
- **Merger:** Its last item (`install.sh`'s targets) is R-692. The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** minor, one batch.
- **Evidence:**
  - `date()` (a date field's schema and words) twice, differing: `writes/create-task.ts:16-20`, `writes/update-task.ts:8-15`.
  - `` `It matches ${viewCountText(…)}.` `` built in the agent twice (`reads/tasks.ts:125`, `:172`); §3 puts a sentence that reports a state in core, where the agent's other words are (`packages/core/src/agent/words.ts`).
  - `'This request is too large.'` twice: `service.ts:286`, `control.ts:127`.
  - `RefusalReason | 'storage'` twice: `service.ts:56` (`CallRefusal`), `writes/write-tool.ts:166` (`WriteRefusal`).
  - `ServedTool`, `ToolAnswer` and `ServiceEvent` live in `service.ts` (the top wiring module) and are imported by every tool, the audit and the control socket (`reads/read-tool.ts:8`, `writes/write-tool.ts:28`, `audit.ts:12`, `control.ts:11`); `definition.ts` is where `ToolDefinition` was moved for the same reason.
  - The read tools' inputs are `z.object` (an unknown field is dropped silently: `reads/tasks.ts:81`, `:134`, `:180`; `reads/catalogues.ts:16`, `:162`), the writes' `z.strictObject` (refused, as [AGENT-10] asks of `create_task`). A misspelt `limit` or `explain` is ignored.
  - `install.sh:13-15` writes the three targets by hand, beside `scripts/lib/agent-package.ts:31` (`AGENT_TARGETS`). (T's, if T holds it.)
- **Guard:** the type for the two unions; a words constant in core for the sentence.
- **Status:** open

#### R-692 The list of targets, and a download's name, are written by hand in four more places
- **Reviewers:** T-10
- **Severity:** minor
- **Merger:** With G-13's last item. `apps/agent/install.sh:13-15` and `apps/agent/README.md:17,21` read. **Before the downloads go public** (its guard holds the README's `curl` lines to `archiveName`, with R-652's).
- **Reviewer's severity:** minor
- **Evidence:** the owner is `AGENT_TARGETS` (`scripts/lib/agent-package.ts:31`, held to `NodePlatform` by `satisfies`
  and to `NODE_SHA256` by `scripts/lib/agent-package.test.ts:32`). Copies no check reads: `apps/agent/install.sh:13-15`
  (the `uname` case); `apps/agent/README.md:17` ("`darwin-arm64`, `linux-x64` or `linux-arm64`") and `:21` (the archive's
  name, `archiveName`'s copy); `docs/spec/agent-api.md:20`. `install.sh` is run by a test only for the host's target
  (`tests/sync/agent-package.test.ts:144-168`).
- **Canonical:** `AGENT_TARGETS` and `archiveName`; the others are held to them.
- **Migration / guard:** one test in `tests/integration/deploy-readmes.test.ts`: every target appears as a `have=`
  value in `install.sh` and in the README's list, and the README's download line is `archiveName('$v', '$t')`.
- **Spec or ADR:** none.
- **Status:** fixed with R-652's rest, the commit after fe02460 (the README's download lines, its systems and install.sh's `have=` held to `AGENT_TARGETS` and `archiveName`)

#### R-693 What a command leaves when it fails partway (a secret no token has; a `phrase.<hex>.tmp` that survives `forget`)
- **Reviewers:** G-14
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** minor.
- **Evidence:**
  - `apps/agent/src/commands.ts:182-184`: `token add` writes the secret to `--out`'s file or the Keychain, then saves the settings. A failed save leaves a secret no token has (the Keychain's until `forget`).
  - `commands.ts:77-91`, `:196-207`: every token and list command reads the settings, changes them and writes them, with no lock; two at once lose one.
  - `apps/agent/src/folder.ts:48-61` and `installation.ts:156-164`: a process killed between `openSync` and `renameSync` leaves `phrase.<hex>.tmp` holding the phrase; `forget` removes only the names it knows, the database's files, `agent.log.N` and the lock's leftovers, so that file survives a `forget`.
- **Canonical:** `forget` removes `*.tmp` of its own files; `token add` removes what it kept when the save fails.
- **Spec/ADR:** none ([AGENT-33] already says `forget` removes the phrase).
- **Guard:** a `forget` test with a leftover `phrase.<hex>.tmp`.
- **Status:** fixed in the commit that records this (`forget` removes a write's leftover `<its file>.<hex>.tmp`, `isTemporaryOf`; `token add` removes the `--out` file or the Keychain item when its settings can't be saved; tests in `installation.test.ts` and `commands.test.ts`); the settings' read-change-write without a lock (its second evidence item, outside the canonical fix) is B-258

#### R-694 Checks that pass without running on the other system
- **Reviewers:** T-11
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** minor
- **Evidence:** `apps/agent/src/install/macos.test.ts:105` (`if (process.platform !== 'darwin') return;`: the
  `plutil -lint` check of the launchd plist passes unrun on Linux, and its `[AGENT-43]` counts as tested there);
  `scripts/lib/agent-package.test.ts:65,90` (the quarantine attribute, macOS only). The reverse has no check at all:
  the systemd unit and the sudo wrapper `apps/agent/src/install/linux.ts` writes are compared as text
  (`linux.test.ts:36-41`) and never read by systemd in a test (`systemd-analyze verify` on the VPS's run), only by the
  owner's install. `skippedOn` (`scripts/lib/machine-reach.ts:29-41`), the owner of "what this machine can't run",
  names neither.
- **Canonical:** `machine-reach.ts` owns each such condition; the test is split so the part that needs the system is
  `it.skipIf(…)`, and the full run's record names it.
- **Migration:** two small test splits; a `systemd-analyze verify` test that runs where systemd is (the VPS).
- **Guard:** a signature for `process.platform` in a test body outside `machine-reach.ts` and its named users (today
  1 in the agent's tests, 2 in `scripts/lib/agent-package.test.ts`, and 1 in `tests/sync/agent-package.test.ts:164`,
  which chooses an expectation and may stay with a reason).
- **Status:** open

#### R-695 `agent:package`'s entry point holds its rules; the disk image's Gatekeeper check is reused for a library (the second part a suspicion)
- **Reviewers:** T-14
- **Severity:** minor
- **Merger:** `scripts/agent-package.ts:54-63` read: the order sign, zip, notarize, assess is in the entry point, and `gatekeeperArgs` is called on the SQLite. What that assessment says of a library stays a suspicion; B-249's first load is the proof.
- **Reviewer's severity:** minor (the second part a suspicion)
- **Evidence:** `docs/architecture.md` §2: "Scripts: an entry point only wires". `scripts/agent-package.ts:32-40`
  decides the targets and when the release keys are needed, `:54-63` the order sign → zip → notarize → assess; none is
  in `scripts/lib/agent-package.ts`, so none has a test (its lib tests cover the argument lists only,
  `agent-package.test.ts:138-155`). `:62` assesses the signed `evolu.node` with `gatekeeperArgs`, written and
  documented for the `.dmg` (`scripts/lib/release-mac.ts:153-162`: `spctl --assess --type open --context
  context:primary-signature`, parameter `dmg`). **Suspicion, not confirmed:** that assessment judges a file opened as a
  document; whether it says anything about a library Node loads is not shown by any test or note (the proof it works
  is the owner's install, ADR 250's line for 7c). `codesign --verify --strict` (`verifyArgs`) is not run on it.
- **Canonical:** a `macSigningSteps(sqlite, keys)` list in the lib (argv per step), run by the entry point; the
  assessment named for what it checks.
- **Guard:** a unit test of the list; B-249's "first load of the notarized SQLite" check stays the real proof.
- **Status:** fixed with R-652's rest, the commit after fe02460 (`macSigningSteps`, in the lib and tested, with `codesign --verify --strict`); open in part: whether `spctl`'s assessment of a `.node` answers as a Mac that downloaded it would, settled at the first agent release's data check on the Mac, its first start offline (docs/runbooks.md, *Agent releases*, step 3)

#### R-696 knip's exemption for `app-info.ts` outlived its reason
- **Reviewers:** T-12
- **Severity:** minor
- **Merger:** **Confirmed** by reading `knip.jsonc:42-45`.
- **Reviewer's severity:** minor
- **Evidence:** `knip.jsonc:41-45`: "two the agent will read in Phase 8 … MCP_SERVER_NAME and AGENT_SYSTEM_USER …
  kept until then (the owner, Q57)", with `ignoreIssues: { "src/app-info.ts": ["exports"] }`, which hides every
  unused export of that file. Both are read now (`scripts/lib/agent-package.ts:21`,
  `tests/integration/deploy-readmes.test.ts:15`, and the agent's code).
- **Canonical / migration:** remove the exemption and the comment; fix or remove whatever export knip then names.
- **Guard:** knip, once the exemption is gone.
- **Status:** open

#### R-697 The docs generator still carries "not generated yet"
- **Reviewers:** T-13
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** minor
- **Evidence:** `scripts/docs-gen/generators.ts:3,16-17,25,32,39,48-55`: `arrives`, an optional `generate`, and a
  placeholder body for a source that doesn't exist yet. All three sources exist and have generators since
  `agent-tools.md` (Phase 8), so both other branches of `render` are unreachable.
- **Canonical / migration:** `generate` required; `arrives`, the `existsSync` and the two dead branches removed.
- **Guard:** the type (a generator without `generate` doesn't compile).
- **Status:** open

#### R-698 A spawned `serve` isn't tied to its test's end
- **Reviewers:** T-15
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** minor
- **Evidence:** `tests/sync/agent-process.ts:29-47`: `serveProcess` resolves only when the child prints "Serving at";
  the callers set their `stopServe` after that (`tests/sync/agent-package.test.ts:107-108`). A `serve` that starts and
  never says so (waiting, hung) leaves the test to time out with `stopServe` still undefined, so `afterEach` stops
  nothing and the child outlives the run, holding its folder (the owner's "tests remove what they make", B-33's class;
  `strays.ts` names only Vitest and Playwright processes). Read, not reproduced.
- **Canonical / migration:** `serveProcess` registers the kill itself when it spawns (`onTestFinished`), as
  `servedOverHttp` does for its service (`apps/agent/src/testing.ts:113`); the callers' `stopServe` plumbing goes.
- **Guard:** none beyond the helper owning it.
- **Status:** open

#### R-699 The same-day ranking reads a scoped review as newer than an architecture review of that day
- **Reviewers:** T-16
- **Severity:** minor
- **Merger:** This report follows it: it is named `2026-12-09-…`, since an `-08-` name would rank behind `2026-12-08-scoped-review.md` and leave REVIEW DUE standing. The tie itself is still to fix. Whether this report is Phase 8's exit review is Q158.
- **Reviewer's severity:** minor (acts on this run's report)
- **Evidence:** `newestReview` ranks, within one date, an architecture review before a scoped one
  (`scripts/arch/periodic.ts:32-43`, held by `scripts/arch/arch.test.ts:1911-1936`). `docs/reviews/2026-12-08-scoped-review.md`
  exists. Probed: with a `2026-12-08-architecture-review.md` added, `newestReview` still answers
  `2026-12-08-scoped-review.md`, so `scopedReview` keeps counting from `0f95264` and REVIEW DUE stays; with
  `2026-12-09-architecture-review.md` it answers that file. And `phaseExitProblem` (`:26-29`) is satisfied by either
  name (the phase began 2026-12-06 by `docs/status.json`'s last commit), so `npm run phase:exit` will pass on this
  report's date though it is run before unit 8, not at the exit (Q158).
- **Canonical:** the order two reports of one day were written in is a fact of the reports, not of their kind: the
  newest is the one whose `Reviewed up to:` commit is the descendant.
- **Migration:** for this run, name the merged report `2026-12-09-architecture-review.md` with
  `Reviewed up to: \`aa8ccec3\``. Later: `newestReview` breaks a same-day tie by `isAncestor` of the two commits.
- **Guard:** the existing test, with the tie case rewritten.
- **Status:** open

#### R-700 Backlog entries that left without their commit naming them (B-210, B-234, B-242)
- **Reviewers:** S-9
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger. Its hook is in Q159.
- **Reviewer's severity:** minor (the work was done in each case; the trail is what's missing).
- **Evidence:** `docs/backlog.md:3`: "An entry leaves only with the commit that does it (named in that commit's message)."
  - **B-210** removed in `e5090fef` ("fix(stuck): the stuck check's mark at the hide…"): the message never names B-210.
  - **B-234** removed in `e2bc37dc` ("feat(list): a click aimed at rows that moved by themselves is ignored… (ADR 242…)"): not named in the message; only `docs/adr/242-…md:27` says "B-234 … is done by this ADR". Note it was closed by a different remedy than the entry described (a click guard, not holding synced changes).
  - **B-242** removed in `2ecfee87` ("fix(views): the quick filter's bar laid out by the list's width alone (ADR 249's amendment)"): not named; `docs/adr/249-…md:61` does.
  - Closed by a later docs commit rather than the one that did the work (named there, so within the letter): **B-141** (`533859b5`, the work in `8e55912`), **B-152** (`32a101d2`, the work in `cf5782c`).
  - The other fifteen entries that left since `0eb49b5e` (B-129, B-202, B-212 to B-219, B-230, B-231, B-233, B-236, and B-138 before it) are named in their commits.
- **Canonical / guard:** the `commit-msg` hook already reads the message for spec IDs; the same hook comparing the staged `docs/backlog.md` diff's removed `B-nn` ids with the message is a check built from the file itself (lesson 8's "derive from the catalogue"). The owner's yes (rule 11); three measured misses in two weeks.
- **Status:** the three entries named in the records unit of 2026-12-09 (B-210: e5090fe; B-234: e2bc37d; B-242: 2ecfee8); the `commit-msg` hook (Q159's item 2, yes) open

#### R-701 Status lines that no longer say what is true (R-324, R-550, R-567)
- **Reviewers:** S-10
- **Severity:** minor
- **Merger:** R-550's line read in `docs/reviews/2026-11-25-architecture-review.md:56`; the others as written.
- **Reviewer's severity:** minor (records). No finding of the reports since `0eb49b5e` is left open in substance: every R-603 to R-648 reads "fixed" with its commits, and I found none half-fixed by the samples I re-read (R-641's one list of tools, `packages/core/src/agent/presets.ts:24-62`; R-644's remainder is B-248, still true: `docs/backlog.md:60`).
- **Evidence:**
  - `docs/reviews/2026-11-01-architecture-review.md:81`: R-324 "**Status:** open: B-141". B-141 closed in `533859b5`; the queue and change tracker are core's (`docs/adr/250-…:105`), and R-324's own step "the agent wires the same, with its own second-start test" is met by `tests/sync/agent-join.test.ts:54` ("writes nothing to the account, joining or starting again").
  - `docs/reviews/2026-11-25-architecture-review.md:56`: R-550 "half fixed … left: the week itself and the rest of the iPhone's hand checks". Done: `docs/adr/207-…md:77` ("2026-12-04 … the week passed … The iPad's hand checks passed").
  - `docs/reviews/2026-11-25-architecture-review.md:248`: R-567 "Left for the launch: the encryption answer's line and the listing's checklist". The app launched (0.10.1, build 2532 on the App Store, `docs/progress.md:18`); the key is in `apps/app/src-tauri/Info.ios.plist:6`. Neither remainder was ever a backlog entry (lesson 13's class: work parked in a status line), and neither is open now.
  - Still correctly half: R-551 (B-224) and R-558 (B-143).
- **Steps:** three status lines rewritten in the next records unit.
- **Why lesson 13's guard didn't hold for R-567:** `deferralProblem` reads `review-deferred:` lines in commit messages; a remainder written into a report's status line passes through no hook.
- **Status:** fixed in the records unit of 2026-12-09 (R-324, R-550 and R-567 read fixed, with where)

#### R-702 `docs/architecture.md` §4 and lesson 4 still describe the write guards as they were before the agent
- **Reviewers:** S-11
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** minor (binding text, "changed in the same commit as code that … replaces what it describes", `docs/architecture.md:3`).
- **Evidence:**
  - `docs/architecture.md:45` (§4 rule 1's guard: "the `Changed<T>` type that only `changedFields` and `rowEditOf` make") and `docs/lessons.md:12` (lesson 4: "which only those two diffs make"); `scripts/arch/arch.test.ts:486` ("anywhere but the two diffs"). The code has three makers since ADR 250 decision 17: `packages/core/src/changed.ts:1-4` ("`changedFields` …, `rowEditOf` … and `updateViewIfUnchanged` … make one with `asChanged`, and only they may").
  - `docs/architecture.md:49` (§4 rule 4's guard: `apps/app/src/state/second-start.test.ts` alone). The agent's start is held by a different test, `tests/sync/agent-join.test.ts:54`, which the rule doesn't name; [AGENT-33] cites the rule.
- **Steps:** both sentences name the third maker and the agent's test; the arch test's title follows. **Guard:** none can see prose; reviewer item for a unit that adds a maker to a signature's allowed files.
- **Status:** fixed in the records unit of 2026-12-09 (§4 rules 1 and 4, lesson 4 and the signature's test title name the agent's maker and its start test)

#### R-703 A stranger's relay README and the relay's code speak in backlog and review numbers
- **Reviewers:** S-13
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** minor.
- **Evidence:** `infra/relay/README.md:55` ("(B-15: a 5xx means the relay answered a refusal incompletely, or is down)"): B-15 is a closed backlog entry a stranger can't look up. Comments: `infra/relay/settings.ts:5` ("review F1 of 62fa687"), `:63` ("B-15"); `infra/relay/refusals.ts:1` ("B-15"); `infra/relay/relay.ts:8,23` ("B-15"); `infra/relay/version.ts:10,18` ("R-190", "B-105"); `infra/relay/install.sh:11` ("review F7 of 62fa687"); `infra/relay/stage.sh:5,8` ("review F3 of 62fa687", "review F1 of a727586"); `infra/relay/tunnel.sh:15,43,56` (three more). `docs/architecture.md:63` forbids these in comments ("never review findings, commit hashes, or backlog … numbers"); the rule's check counts `.ts` per file against a baseline, and shell scripts and READMEs are "the reviewer's".
- **Steps:** drop the numbers, keep each reason, when `infra/relay` is next touched (the README's first). **Guard:** the existing `history-reference` rule for the `.ts`; reviewer for the rest.
- **Status:** done (2026-12-28: the comments earlier, the README's B-15 last)

#### R-704 Three ways to set a timer in the app
- **Reviewers:** AU-3
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** minor
- **Evidence:**
  - Injected `Timers` (ui's, `packages/ui/src/logic/timing.ts:109`): `state/wakes.ts:48`, `state/entry-place.ts:51`, `mac-updates.ts:21`, the toasts (`store-foundation.ts:98`).
  - `windowTimers` imported and called inside a module: `state/sync-status.ts:45,47,80`, `storage.ts:207`.
  - The global `setTimeout`: `runner.ts:56`, `state/linger.ts:67,104`, `state/editor.ts:161`, `type-ahead.ts:26`, `download.ts:14`, `App.vue:363`.
- **Canonical approach:** the injected `Timers`, as `wakes.ts` takes it: the store's header says it reads no `window` (`store-options.ts:2`), and a test then passes its own timers instead of faking the globals. `App.vue` and `download.ts` are the page's own and may keep the global.
- **Migration:** `createRunner`, `lingerTimers`, the editor's preview and `typeAhead` take `timers`; `sync-status.ts` takes it from its deps.
- **Spec or ADR:** none.
- **Guard:** a signature: `setTimeout(` or `windowTimers.` under `apps/app/src/state/**` and `runner.ts`. Lesson 10's `timer-literal` reads the delay, not who sets the timer.
- **Status:** open

#### R-705 A date property's text is written twice, and the copy in core doesn't say what its comment says
- **Reviewers:** AU-4
- **Severity:** minor
- **Merger:** `packages/core/src/task-as-read.ts:76,153` read. AU's question (Q-AU2) is **settled by reading, not the owner's:** the text `get_task` gives is the form `formatValue(…, 'edit')` writes (`packages/core/src/values.ts:120-125`: "a time as set, `YYYY-MM-DD HH:MM`", D124), which is also the form `props` reads back; so it stays 24-hour, comes from that one function instead of a second template, the comment says "the editor's text", and [AGENT-22] gains the clause.
- **Reviewer's severity:** minor
- **Evidence:**
  - ui, the owner by its comment ("as shown everywhere (the chip, the panes, quick entry's summary)"): `packages/ui/src/logic/format.ts:85` `dateValueText` → `withTime` (`:67`), which puts the time through `formatTime(time, format)`, so 12-hour accounts read "2026-11-12 5:00 pm".
  - core, for the agent's `get_task`: `packages/core/src/task-as-read.ts:153`, `` shown.time === null ? shown.date : `${shown.date} ${shown.time}` ``, always 24-hour. Its type's comment (`:76`) calls `text` "the chip's words". That is true of every other type (`:163` asks `formatValue(p, v, 'chip')`), and of a date property only in a 24-hour account.
- **Canonical approach:** one function in core beside `formatTime` (core can't import ui: lesson 3), which ui's `dateValueText` calls. Which format the agent's text takes is Q-AU2.
- **Spec or ADR:** [AGENT-22] says "a date property's as its date and time"; one clause on the time's format.
- **Guard:** with one owner, none needed beyond its unit test.
- **Status:** open

#### R-706 The shell words three kinds of log detail itself; one reads as the opposite of what happened
- **Reviewers:** AU-5
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** minor
- **Evidence:**
  - `apps/app/src-tauri/src/background.rs:235,457,493,494`: when a BackgroundTasks class is *not* found, the `failed` line's detail is "BackgroundTasks' BGTaskScheduler is linked" (an `expect` message used as a log detail). Core words it "The wake failed: BackgroundTasks' BGTaskScheduler is linked" (`packages/core/src/wake-log.ts:97`).
  - The same file treats a missing class two ways: `.expect(...)` at `:356,418,598,602`, a logged line at the four above. `#[link(name = "BackgroundTasks")]` (`:22`) makes the second as impossible as the first (rule 6).
  - `:252`: a whole sentence ("iOS refused the … task: its identifier isn't in Info.plist's …").
  - `:586,612-616`: `device_state` returns sentences ("Low Power Mode on, thermal state nominal, …", "the device's state unknown: the main thread didn't answer within 2 s"), the 2 s written twice (`:585,586`); the page passes them through unread (`tauri-wakes.ts:121`, `resume-probe.ts:315`).
  - Elsewhere the shell sends values and core words them (`woken`'s `kind;remaining`, `:328`), which is what R-628's fix (cabea6f7, 8f9e64f0: "a whole line made only in core") settled for the page.
- **Canonical approach:** the shell sends kinds and values (`scheduler-missing`, `not-permitted;refresh`, `low-power;nominal;available`); core words them. A class the link guarantees: `expect`, as the rest of the file.
- **Spec or ADR:** none.
- **Guard:** `wake-log-shell.test.ts` already reads every detail the shell writes (`detailArguments`): add that a literal detail is one of core's detail words.
- **Status:** open

#### R-707 (suspicion) Whether a failure is the banner's or a toast's is decided by hand in three places, and not in `showProblem`
- **Reviewers:** AU-6
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** minor. **Suspicion, not confirmed:** I found no path today that carries a `StorageWriteError` into `showProblem`.
- **Evidence:**
  - `instanceof StorageWriteError` at `store-foundation.ts:66` (the queue's report), `runner.ts:147` (`commandJob`), `state/commands.ts:322` (`runNowCreated`).
  - `errors.ts`' `problemReporter` (its last function) calls itself "the one place a failed command and a failed job both reach", and has no such check.
  - Its `showProblem` serves nine callers outside the queue: `App.vue:169`, `list-drag.ts:39,100`, `type-ahead.ts:89,110`, `state/keeping.ts:34`, `state/editor.ts:164`, `state/reminders.ts:158,226`.
- **Canonical approach:** one function in `errors.ts` that sorts a failure (storage's write: the banner, [UI-73]; else its words), used by all four.
- **Spec or ADR:** none.
- **Guard:** a signature: `instanceof StorageWriteError` allowed only in `errors.ts`.
- **Status:** open

#### R-708 `command-id-list` is back at four reasoned exceptions, `command-wrapper-action` at three
- **Reviewers:** AU-7
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger. Its count of exceptions per signature is a new check (Q159: not recommended; the rule changes instead, as §7 says).
- **Reviewer's severity:** minor
- **Evidence:**
  - `command-id-list`: `apps/app/src/drag.ts:258`, `state/menus.ts:39`, `state/menus.ts:123`, `packages/ui/src/logic/swipe.ts:8`. Two give one reason: "the spec's own table, which no command's metadata holds" ([UI-85]'s bar, [UI-26]'s swipe).
  - `command-wrapper-action`: `state/erase.ts:42`, `state/sync.ts:160` (both "a question's answer; ConfirmDialog's choices are values"), `state/pickers.ts:92`.
  - `docs/architecture.md` §7: "three exceptions to one rule mean the rule should change". B-36 did that once (af9a08fb); the count grew back.
- **Canonical approach:** the two spec tables become a catalogue in core beside the commands (the bar's four items and which end the mode; the swipe's two commands), read by `menus.ts` and `swipe.ts`. `command-wrapper-action` lets a question's answer through as a form.
- **Spec or ADR:** none.
- **Guard:** `arch:check` could count exceptions per signature and fail at three. That is a new check, so the owner's yes first (rule 11).
- **Status:** open

#### R-709 The main pointer is read by two media queries
- **Reviewers:** AU-8
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** minor
- **Evidence:** `apps/app/src/arrangement.ts:24,61` (`(pointer: coarse)`, `windowPointer`, "the one place" by its header); `apps/app/src/input-mode.ts:16` (`(pointer: fine)`, whether key glyphs show before any input). They are not each other's opposite (`pointer: none`).
- **Canonical approach:** `windowKeyGlyphs` is given `pointer.finger()` from `windowPointer`. `App.vue:135-136` makes them in the wrong order for that; swap them.
- **Guard:** a signature: `(pointer:` outside `arrangement.ts`.
- **Status:** open

#### R-710 The zones this device offers are read by a bare platform call inside the picker's state
- **Reviewers:** AU-9
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger. **With B-246, before the rollout:** B-246's fix needs this owner.
- **Reviewer's severity:** minor
- **Evidence:** `apps/app/src/state/picker-props.ts:397`, `Intl.supportedValuesOf('timeZone')`, beside `d.core.clock.timeZone` (`:401`), which comes through core's `Clock`. Core's `isKnownZone` (`packages/core/src/clock.ts:153`) is the other half of "which zones this device knows".
- **Why it matters:** B-246's fix (Chromium's old zone names) needs one owner of this list; today there is none to change, and the store's tests see Node's list (old names too).
- **Canonical approach:** the list from the `Clock` (or a host in `AppOptions`), beside `timeZone` and `isKnownZone`; B-246 is then built there.
- **Guard:** a signature: `supportedValuesOf` outside `clock.ts`.
- **Status:** fixed with B-246 (`deviceZones` in `clock.ts`, beside `isKnownZone`; signature `clock-zone` now holds `supportedValuesOf` there)

#### R-711 Comments and manifest fields that no longer describe the shell
- **Reviewers:** AU-10
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** minor
- **Evidence:**
  - `apps/app/src-tauri/src/lib.rs:1-6`: "the shell adds only what a webview can't do: keeping the … phrase … and its mark …, and reminders". It now also has the export's Save dialog (`save_export`), the project's links (`open_link`), the update check (`latest_version`), iOS's wakes, the diagnostic log, the device's facts and the reload of an ended page.
  - `apps/app/src-tauri/Cargo.toml:7`: `repository = ""`, while `project-links.json` names the source.
  - `background.rs:157,219,368`: seconds to one decimal formatted three times (`seconds`, `seconds_between`, `{r:.1}`); `seconds(since)` is `seconds_between(since, now)`.
  - `lib.rs`: macOS's `open` run and its exit status worded twice (`open_notification_settings`, `open_link`).
- **Canonical approach:** the header lists what the shell does by module; `repository` from `project-links.json` where `tauri-config.ts`/`version-bump.ts` write the manifests; one seconds formatter; one `open(arg)` helper.
- **Guard:** the reviewer (Rust comments are the reviewer's, `docs/architecture.md` §6).
- **Status:** open

#### R-712 A refused group name is held by the store; which of the two fields it belongs to is held by the component
- **Reviewers:** U-3
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** minor.
- **Evidence:** `apps/app/src/state/app-state.ts:355` `groupError` (one string), written for both a new group and a rename (`apps/app/src/state/view-settings.ts:89,94,99`). `packages/ui/src/components/ViewSettings.vue:58` `typedIn` (`'new' | 'rename'`, starting at `'rename'`), set just before each emit (`:60,65`), decides where it is drawn (`:133,247`). The same panel's twin, Settings → Tags, has one field and one error and needs no such state (`TagSettings.vue:105`).
- **Why it matters:** the error and its place travel separately. Any path that sets `groupError` without going through this component's two functions (a command that creates a group and fails while the panel is shown) is drawn under the rename field or not at all, by `typedIn`'s last value.
- **Canonical approach:** the store holds both: `groupError: { field: 'new' | <group id>; text } | null`; the component draws it where it says.
- **Guard:** the type (a bare string no longer compiles at the two write sites).
- **Status:** open

#### R-713 Sentences that report a property's state are built in `PropertySettings.vue`; its two sibling panels take theirs from core
- **Reviewers:** U-5
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** minor. §3: "a sentence that reports a state: core, beside that state's owner … Not: a state's sentence built in the store or a component".
- **Evidence:** `PropertySettings.vue:153-156` ("Set on N tasks · used in N views"), `:196-201` ("Converting N values to …: N can't be converted and will be kept aside, not lost"), `:271-275` ("Clears it from N tasks. The N views that use it (…) will be flagged for repair"). Beside them: Tags' `tagUsageText` and `deleteTagTitle` (`TagSettings.vue:72,113`), the Trash's `trashCountText` (`TrashScreen.vue:80`), options' `optionInUseText` (`PropertyOptions.vue:70`), all core's. Searched core, the app and the agent for these three sentences' words: none.
- **Why it matters now:** the agent changes and deletes properties' values and views; when a tool answers what a type change or a deletion will do, there is no core sentence to reuse and a second wording will be written.
- **Canonical approach:** three functions in core beside `PropertyUsage` and the type preview; the panel calls them.
- **Guard:** `command-labels.test.ts`'s third block already reads a component's written-out texts; the cheap extension is none. A reviewer item.
- **Status:** open

#### R-714 Two of ui's shared registries are module-level variables; every other one is provided and injected
- **Reviewers:** U-6
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** minor.
- **Evidence:** `logic/typed.ts:8` (`const fields = new Map`), `logic/draft.ts:43` (`const open = new Set`): page-wide state at module scope, written by components (`TaskRow.vue:86`, `logic/list-entry.ts:169`, `draft.ts:87`) and read by the store (`apps/app/src/state/typing.ts:48,50,88`). Against: key scopes (`logic/keymap.ts:237`), toast hosts (`logic/toast-host.ts:27`), the minute (`logic/minute.ts:25`), shown padding (`logic/keyboard-inset.ts:82`), the settings part, key hints: each an injection key the app provides.
- **Why it matters:** it is the one place the store reads live component state, and it does so through a global: two stores in one process (the store's own tests, a story with two lists) share one map, and `typed.ts` keys by field name, so a second entry row silently replaces the first (`typed.ts:12`).
- **Canonical approach:** one `typing` registry the app creates and provides (as `createKeyScopes`), which the store is given; `useDraft` and `shareTyped` inject it.
- **Guard:** a signature: a top-level `new Map(`/`new Set(` that a function of the module writes to, in `packages/ui/src/logic` (two instances today, so it starts at zero after the fix).
- **Status:** open

#### R-715 Five form dialogs each write the dialog shell and the keyed button by hand
- **Reviewers:** U-7
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** minor. §3 names one way for menus, questions and pick lists; a dialog with a form has none.
- **Evidence:**
  - The shell (`DialogRoot :open="true"`, portal, `.modal-overlay`, `@escape-key-down.prevent`, `@interact-outside.prevent`, an `@open-auto-focus` handler, and a `useKeymap({ layer: 'dialog', modal: true, inFields: true })`): `AddDeviceDialog.vue:54-58,77-87`, `SyncDialog.vue:140-144,191-201`, `RepeatBuilder.vue:78-81,100-110`, `TextSizePanel.vue:40-43,56-66`, and without the keymap `QuickAddSheet.vue:25-36`. Three of them add the same toast host (`useToastHost` and an empty `div`: `AddDeviceDialog.vue:28-32,88`, `SyncDialog.vue:51-55,202`, `QuickAddSheet.vue:20-21,37`).
  - The button `<button :title="withKey(label, key)">label <kbd v-if="key">{{ key }}</kbd></button>`: 13 times (`AddDeviceDialog.vue` 5, `SyncDialog.vue` 4, `ConfirmDialog.vue` 2, `RepeatBuilder.vue` 1, `TextSizePanel.vue` 1). `ExportFirstButton.vue` is that button made a component for one label.
  - "Enter is the main action unless another button has the focus" (`enterRunsDefault`) is called in five places with each dialog's own refs.
- **Canonical approach:** `FormDialog.vue` (the shell, the modal key scope from a declared keymap, the toast host as a prop, the main button's Enter rule) and `KeyedButton.vue` (a label and a `ScopedKey`), which `ExportFirstButton` becomes a use of.
- **Guard:** a signature: `@escape-key-down.prevent` outside `FormDialog.vue` and `ConfirmDialog.vue`.
- **Status:** open

#### R-716 The same words written in a component and in a logic module
- **Reviewers:** U-8
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** minor.
- **Evidence:** "Earliest first" / "Latest first": `logic/editor.ts:111` (the grouping's directions) and `ViewLayout.vue:80-81` (*Times first*'s). Help's *In a view* quotes three of the editor's labels that are literals in `DropRulesEditor.vue:30,71` and core's `ruleActionLabel`; a test holds the two copies equal by reading the components' source (`logic/editor.test.ts:308-320`), which is a second copy with a guard, not one owner.
- **Canonical approach:** the direction words once in `logic/editor.ts`, read by both; the editor's two labels exported from `logic/editor.ts` beside `ENTER_A_VALUE`, read by `DropRulesEditor` and by core's help text's test.
- **Status:** open

#### R-717 Six guard tests read components' source text with six hand-written readers; one fixed a parsing hole the others still have
- **Reviewers:** U-9
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger. Its signature is a new check (Q159: not until the shared reader exists).
- **Reviewer's severity:** minor (lesson 8's class, inside the test suite; the nearest of the minor ones to debt).
- **Evidence (each its own file walker and its own regex):**
  - `logic/checkbox-tap.test.ts:22-36`: `/<input\b[^>]*type="checkbox"[^>]*>/`, then `/@change="[^"]*takeCheckboxTap\(/` on the tag. A `>` inside a quoted attribute before `type=` ends the match early, so that checkbox is not found at all (none today).
  - `logic/command-labels.test.ts:21-30`: `attributesFrom`, written for exactly that hole ("one inside a quoted value … is the value's (review F1 of 2423cda)"). The fix stayed in the file that was reviewed.
  - `logic/view-icons.test.ts:9-23`: reads `Icon.vue`'s map as text (`/^\s+'?([\w-]+)'?: (\w+),/gm`, sliced between `const ICONS = {` and `} as const`) and its import statement by splitting on spaces. The map's type already holds name to drawing (`Icon.vue:133`, `satisfies Record<IconName, Component>`); the test pins the map's layout to add "every drawing is Lucide's".
  - `logic/key-glyphs.test.ts:16-38`, `logic/design.test.ts` (about twenty readers of `.vue` and `.css` text), `logic/editor.test.ts:311-313`.
  - The directories searched are listed by hand three ways: `checkbox-tap.test.ts:22` (components, the app), `command-labels.test.ts:13` (components, stories, the app), `key-glyphs.test.ts:12` (components, logic, the app, core).
- **Why it matters:** these are guards (rule 4), and they hold only for the template form their author saw. A reformat of `Icon.vue`'s map fails a test though nothing changed; a checkbox written the unseen way passes.
- **Canonical approach:** one reader of a Vue file in `scripts/lib/` (beside `codeOf`, which all six already import): its tags with their attributes (quote-aware, `attributesFrom` moved there), its script, its style; and one list of where shown code lives. The six tests ask it. `view-icons.test.ts` imports the map instead of reading it (export `ICONS` from a `.ts` beside `Icon.vue`), so the check is on values.
- **Migration:** move `attributesFrom`; port `checkbox-tap`'s reader first (it is the one with the hole), then the others as they are next touched.
- **Guard:** the shared reader's own tests name the forms it must read (lesson 8's guard); `name-only-outside-lib`'s twin for "a `.vue` file read with a regex outside `scripts/lib`" would hold it, a new signature (rule 11).
- **Lesson:** 8 and 15. Lesson 8's guard is "each signature's tests name what it must catch and let through"; these are not signatures, so `scripts/arch`'s discipline never reached them.
- **Status:** open

#### R-718 Small things in ui, one line each
- **Reviewers:** U-10
- **Severity:** minor
- **Merger:** The reviewer's evidence as written; not re-read by the merger.
- **Reviewer's severity:** minor.
- `DetailPane.vue:2` says "serif title (26px)"; the size is a token (`tokens.css:229`, `--text-pane-title`) that grows with the text size. A comment that no longer describes the code.
- `QuickFilterBar.vue:199` `flex: 1 1 calc(100% - 40px)`: a length in pixels that is a size, not a position, so outside B-232's list.
- Shown text says "License" throughout (`logic/screens.ts:70-71`, core's `help.licence` title, `packages/core/src/commands/trash.ts:86`) while every identifier says "Licence" (`LICENCE_NAME`, `LicenceHelp.vue`, `openLicence`). Checked: nothing on screen disagrees; named only so the next reader does not take it for two words.
- **Status:** open

## Open questions for the owner

Each with its options marked as the owner asks (Cheapest: the least work and risk now; Cleanest: by design; Recommended: the merger's judgement, with one line why). Where the merger's recommendation differs from the reviewer's, it says so.

**Answered (the owner, 2026-12-09, in conversation: "All as recommended"):** Q152–Q163, each as its recommendation says; the author's two amendments offered beside them (a length bound on a title for Q154; an exit review after the rollout's fixes for Q158) were not taken.

- **Q152** (R-649, R-675; S's Q-S1) **Which comes first: 0.10.2, or the agent's week?**
  - (a) 0.10.2 first (the native apps, then the web app), then the week on a throwaway account made in the released app. ADR 250's own order. **Cleanest. Recommended:** it is what the accepted ADR already says, it ends R-649 and R-675 instead of guarding them, the week then tests what a stranger will have, and nothing in the agent's code waits on it. Its cost is a release before the week, and B-246 with R-710 before that.
  - (b) The week first, on an account whose zone a build from `main` set (the dev app or a debug Mac build), 0.10.2 after. **Cheapest** now: the runbook and `docs/progress.md` change by a line. The web app stays unfixable meanwhile, and the week runs against an app nobody else has.
- **Q153** (R-650; S's Q-S2, C's Q-C1) **Should a token be bounded in what it adds to the account, not only in the tasks it changes?**
  - (a) Leave it; the README's *What to know* says what the ceiling does not bound, and the relay's README tells a self-hoster to watch the quota. **Cheapest.**
  - (b) The ceiling's owner counts two things more, per token and hour, in its own rows: every step that changes no task as one, and the bytes a step writes as sync measures them; past either the person is asked as past the task ceiling. **Cleanest. Recommended, in two parts:** a task-less step counting one (C's: a line in `stepTaskCount` and a sentence in [AGENT-30]) before unit 8, the bytes before the real account. It wins because this is the one harm no undo and no later fix takes back, a count per hour is the same kind of rail as the task ceiling (ADR 250's principle 3: speed and scale), and the app's own rules stay the agent's. The reviewers each recommended one half; the merger takes both.
  - (c) A cap on one field's size from the agent alone (notes, a view's filter), no hourly count. Cheaper than (b)'s second part and stops the worst single calls, but it is a rule the app doesn't have, and it leaves many middling ones.
- **Q154** (R-654; C's Q-C2) **What may a title, and every other one-line name, hold?**
  - (a) Normalise on write: a line break (and a tab) becomes a space, as [UI-68] already says of the entry row; no longest title. **Cheapest and Cleanest. Recommended:** it extends the rule the spec already states to every writer instead of adding a second behaviour, it never refuses a dictated or pasted line, and readers need only the same collapse for what is stored. (C called a refusal the cleanest; the merger disagrees: the entry row would then flatten what the agent refuses.)
  - (b) Refuse a line break, and a title past a stated length, in words. Nothing is silently changed, but a pasted paragraph is refused where the app's own entry helps, and a length needs choosing, a reader for longer stored titles, and an import's answer.
  - A longest title on top of (a) is not recommended now: Q153's bytes bound what an agent can add, and no surface breaks on a long title that the row's cut and `quotedTitle` don't already handle.
- **Q155** (R-652; T's Q-T1) **May the agent be released without a Mac release?** **(Answer replaced 2026-12-09 by the owner: (b), ADR 253.)**
  - (a) No: its downloads are files of the app's release, made and published by `release:mac` under the same gates. **Cheapest. Recommended:** one version, one gate, one tag; the README's URLs already assume it, and an agent fix can ride a patch version.
  - (b) Yes: its own version, tag (`agent-v…`), publish command and "newer than" check. **Cleanest** for an independent cadence, at the cost of a second version to hold everywhere (`help`, the README's URLs, ADR 250 decision 11's gate) for a need not yet seen.
- **Q156** (R-660, R-661; T's Q-T3, S's Q-S4) **Does the first public README claim Linux on ARM64 and WSL before either has run once?**
  - (a) The README says "built, not yet tried" for both until an install is logged. **Cheapest.**
  - (b) Run each once by hand before the public release, recorded in the runbook. **Cleanest.**
  - (c) ARM64 run once (a Linux VM on the Mac; an hour), WSL as (a) until a Windows user asks. **Recommended:** ARM64 is a shipped binary nobody has loaded, cheap to check once; WSL adds no binary, only an install path, and R-661's refusal for a machine without systemd covers its common failure.
- **Q157** (R-651; S's Q-S3) **What does "the agent as a third replica" under the chaos test mean?**
  - (a) Core's agent runner as a third device in `tests/chaos/kit.ts`, its random actions tool steps and `undo`. **Cheapest and Cleanest. Recommended:** one kit, the write path the service uses; the wiring over HTTP already has `tests/sync/agent-serve.test.ts`.
  - (b) The served agent (HTTP, a token) beside two browsers in `browsers.spec.ts`: proves the wiring too, as a slow by-hand test with three moving parts.
- **Q158** (R-699; T's Q-T2) **Is this review Phase 8's exit review?** `phase:exit` will take it by its date, though unit 8 and this review's fixes come after it.
  - (a) It counts; the exit adds a scoped review of what came after. **Cheapest. Recommended:** the whole repo was read now as far as *What was read* says, and scoped reviews exist for exactly the range after; `docs/phases.md`'s exit line should say so.
  - (b) Another whole-repo review at the exit, as `docs/process.md` says. **Cleanest** by the letter, at the cost of a second six-reviewer run within weeks.
- **Q159** (rule 11: no new or wider gate without a measured failure and the owner's yes; S's Q-S5 and six findings) **Which of these checks get a yes?**
  1. `isCode` says what ships: a download's files outside `src/`, `infra/relay/**`, the packaging modules (R-653). Measured: a root-run script no gate watches.
  2. The `commit-msg` hook asks that a backlog id removed from `docs/backlog.md` is named in the message (R-700). Measured: three misses in two weeks.
  3. A commit says it fixes a review in a body line (`review-of: <sha>`), read by the scoped review's counter (R-673). Measured: a review called due at about half the units meant.
  4. `deploy:web` refuses a commit marked as writing a new stored form until a release holds it (R-675).
  5. `docs:check` checks `file:line` references in the backlog (R-676).
  6. `arch:check` fails a signature at three reasoned exceptions (R-708).
  7. A size rule for a component's `<script>` (R-680).
  8. A signature for a `.vue` file read with a regex outside `scripts/lib` (R-717).
  - **Cheapest:** none. **Cleanest:** all eight. **Recommended: 1, 2 and 3**, each with a measured failure and small. Not 4 if Q152 is (a) (the wait ends). Not 5 (line numbers drift with every edit; the entries should name things, not lines). Not 6 and 7 (the rule changes, and the logic moves, by the reviewer's item; `docs/architecture.md` §7 already says three exceptions mean the rule should change). Not 8 until R-717's shared reader exists to point at.
- **Q160** (R-661 item 4; G's Q-G2) **The port.**
  - (a) The README says how to change it by hand on each system. **Cheapest.**
  - (b) `cinnabar-agent port set <n>`, as `host add` is. **Cleanest. Recommended:** a clash stops the service at its first start, and on Linux the hand edit is of a file the person can't read.
- **Q161** (R-661 item 5; G's Q-G1) **Forgetting on the Mac without uninstalling.** Today: uninstall, install again, join.
  - (a) Leave it; the README's *Forget* says so plainly. **Cheapest. Recommended** now: it happens once per leaked phrase or account move, and R-655 first makes `uninstall`'s `forget` safe.
  - (b) `cinnabar-agent stop` and `start` on both systems. **Cleanest**, and new surface on two service managers; when a second person uses the agent.
  - (c) `forget` on an installed copy asks the installer to stop the service first, as `uninstall` does.
- **Q162** (R-661 item 7; G's Q-G3) **Is a browser-based client meant to work with a listed origin?**
  - (a) No: [AGENT-19] and the README say `origin` is for clients that aren't browsers. **Cheapest and Cleanest. Recommended:** no client in ADR 250 is a browser, and answering preflights widens who can reach the service.
  - (b) Yes: the service answers the preflight and sets CORS headers for listed origins; an ADR.
- **Q163** (R-689; G's Q-G5) **The bridge after its token is replaced, its port changed, or a token added after Claude Desktop started.**
  - (a) The README and the 401's words say "restart Claude Desktop". **Cheapest.**
  - (b) The bridge reads its token and port again where it opens a session again. **Cleanest. Recommended:** one path, already there for the service's restart; [AGENT-44] gains the clause.

**Not the owner's** (settled by reading; each is in its finding's **Merger** line):
- C's Q-C3, which reader a date property's `props` takes: the picker's. [AGENT-10] says "by its editor's", and a date property's editor is the picker (R-659).
- G's Q-G4, a call naming a tool that isn't the agent's: audited as `unknown`, as [AGENT-07] is written (R-663).
- AU's Q-AU1, whether task links are in 0.10.2: no. `docs/phases.md`'s Phase 8 says "Task links (ADR 250 decision 18) come with a later native release, off the critical path"; B-227 and `docs/progress.md` say the same after R-676's unit.
- AU's Q-AU2, the agent's text for a date property with a time: 24-hour, the form `formatValue(…, 'edit')` writes and `props` reads back (D124); one function, and [AGENT-22] gains the clause (R-705).
- U's Q-U1, where the app flattens a title pasted into the detail pane: as the person types, through the same function as the entry row, which calls core's. [UI-68] already promises that what is on screen is what is stored; it becomes a rule for every title field (R-654).
- U's Q-U2, the menu's state now or with B-69: the close counter, in the order of work below; it needs no new check (R-679).

## Suggested order of work

**0.10.2 and the rollout** (after Q152; as recommended, 0.10.2 first):
- **Depends on 0.10.2 shipping:** R-649 (the rollout needs the home time zone, which only `main` has: the native release, then the web app, then unit 8; `docs/progress.md`'s order and the runbook's "which app makes the throwaway account" follow the answer), R-675 (ends with it). Before 0.10.2's web deploy: B-246 with R-710 (the zones' one owner), as already planned. 0.10.2 is not held for any other finding here; R-654 rides it only if it is ready.

**Before unit 8** (the rollout: the owner's installs and his week on throwaway accounts):
- R-652's first part (S-4: the packaging commands; one unit, small): unit 8's first step fails without it.
- R-655 (the Mac's folder; one unit): before the owner's installs sit beside trial folders.
- R-656 with R-659 and R-682's doubled quotes (one unit: a date property's value read and answered by its owners): the week's clients would be told the wrong thing.
- R-650's first part after Q153 (a task-less step counts one).
- R-658's check on a throwaway Linux machine (ten minutes; it decides whether the fix is a ★ unit before the VPS install is relied on).
- R-651's plan: Q157, then the test's design in unit 8's plan and the runbook's three gates (the week, the chaos test, the export first). The test itself must pass **before the real account and the exit**, not before the week starts.
- One records unit: R-676, R-700's three entries, R-701, R-702, and `docs/progress.md`'s order.

**Before the real account** (ADR 250 decision 27): R-651's test passing; R-650's second part (bytes) if Q153 is (b); R-654 after Q154 (core's rule for every writer and the reader, then the pane and the agent's schemas; one unit of core, one of ui), which depends on nothing else.

**Before the agent's downloads go public** (a release that carries them):
- R-652's rest after Q155 (the release's files, the gates, the root README's mention of the agent, the CHANGELOG entry), with R-692's guard (the README's `curl` lines held to `archiveName`). R-695 moves the signing steps into the lib in the same unit.
- ~~R-653 after Q159 (what `isCode` covers), before the last changes to `install.sh` so they are reviewed by the gate.~~ Done.
- R-660 after Q156 (the test runs what ships; ARM64 once by hand); R-662 (the Node's hash on every run) done.
- ~~R-661's items 1 and 2 (the installer refuses in words), its README lines (the Mac's session, forgetting, the home time zone and the app version with R-649), and Q160 to Q162's answers.~~ Done (and R-689, Q163).
- ~~R-657 (the command's one owner and quoting)~~ done; ~~R-663 with R-664~~ done (one place that records a call; the preset's refusal inside the session), R-658's fix if confirmed, ~~R-693 (a phrase's `.tmp` surviving `forget`)~~ done.
- B-249's three Mac checks, as already planned.

**Debt, grouped by files** (after the rollout starts, none blocks it):
- The service: R-665, R-666, R-667, R-668, with the minor R-685, R-688, R-689 (after Q163), R-690, R-691.
- Core's agent and commands: R-669 (kind by kind behind its equality test), with the minor R-681, R-682's rest, R-683, R-684, R-686, R-687, R-705.
- Tests and tooling: R-671 (the test folder's owner moves; depends on nothing), R-672, R-670 (the agent's core tests on Evolu), R-674, R-673 (after Q159), with the minor R-694, R-696, R-697, R-698, R-699.
- The app: ~~R-677 (the store's surface, before B-238 turns the click guard on)~~ done, R-678 (the diagnostic log's names, one unit by the type checker), with the minor R-704, R-706, R-707, R-708, R-709, R-711.
- ui: R-679 (the menu's close counter; closes B-69), R-680 (one component a unit, the time box first), with the minor R-712 to R-718; R-717's shared reader before any signature for it.
- Docs and `infra/`: ~~R-703 when `infra/relay` is next touched~~ done.

**Phase 8's exit** depends on: R-651's test passing with the agent as a third replica; Hermes and Claude Code running Today, `create_task` and `move_task` end to end on an account with a home time zone ([AGENT-09], R-649); a full run on the last commit; and Q158's answer on whether this report is the exit's review, with a scoped review of what came after it.
