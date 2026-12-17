# Scoped review: aa8ccec3..0018e79d

Reviewed up to: `0018e79`

- **The sweep** (ADR 186 decision 4): the author ran `npm run perf:sweep` alone at `0018e79d` on a quiet machine. It **passed**, both projects, in 29.3 min. It printed 8 notes "a job over its ceilings":
  - `task.delete`, `task.somedayYes` and `task.toggleComplete` (palette commands, each in both projects, about 80 queries);
  - the Trash's set-up after every task was deleted (`task.delete`, 207 queries).

  **These are not a finding.** Each note comes from the sweep's excused list (`tests/perf/sweep.spec.ts:393-396`, "excused (B-101: writes every task)"): the command is in `WRITES_EVERY_TASK` (`:51-63`), or the set-up is an `atScale` context. The owner excused these by name (B-101, 2026-11-03), and the soft check that fails the sweep (`:397`) reads only `overCeilings`. Earlier sweeps printed the same jobs at 101–107 and 202–203 queries (`docs/reviews/2026-11-03-scoped-review.md:12`, `2026-11-04-scoped-review.md:12`). Today they are lower, 80 and 207. The sweep's comment still gives "101 and 202 queries" (`sweep.spec.ts:50`), which is folded into R-733.
- **The arch baseline:** 3745 → 3729 (−16). No file's count rose. Two entries left with their files: `packages/ui/src/logic/one-line*` and `tests/chaos/replicas.test.ts`.
- **The full run** of `0018e79d` passed (13.7 min).
- **The backlog:**
  - B-19, B-223, B-228 and B-246 left, each with its commit.
  - B-255–B-258, B-260, B-261, B-264 and B-269 were opened and closed inside the range, each with its commit.
  - **B-262 is still listed though ADR 258 built it** (see R-734).
- **The 2026-12-09 review's findings:**
  - Two marked fixed are only half fixed: R-654 (R-720) and R-653 (R-721).
  - R-649 and R-675 are fixed in substance (0.11.0 out everywhere; the README says the home zone and the version, `apps/agent/README.md:108`, held by `deploy-readmes.test.ts:154`), but their status lines still say open (R-734).
  - R-658's stale-lock code is wholly gone (ADR 256). R-655, R-657, R-663/R-664 and R-689 hold.

**What the range touches:**
- **The agent's locks:** held by the system (ADR 256), with one lock owner in storage shared with the full run (ADR 257).
- **The agent's installs and commands:**
  - `cinnabar-agent connect` (ADR 258);
  - the Mac's launcher app (ADR 259);
  - the folder named by every Mac install command (R-655);
  - every shown command built by one function (R-657);
  - `port set`;
  - the Linux install's refusals.
- **The service and bridge:** the bridge's re-read and its replaced connections; the service's pre-check of a call (R-663/R-664).
- **Core's agent:**
  - the byte bound on what a token adds, and a step that changes no task counting one (R-650);
  - a date property's value read by the picker's reader (R-656/R-659).
- **Names:** a name is one line, by core's rule (R-654, [DATA-68]).
- **Releases:**
  - the agent's own version, release and update notice (ADR 253);
  - releases in order, under one mark (ADR 254), with the Mac's *Check for updates*.
- **Settings:** the "This device" pill (ADR 255); the zone picker's current names (B-246).
- **Tooling:**
  - product code that ships from outside a `src` (R-653);
  - the job ceilings' rows (B-261), and a test's own reads (B-255);
  - the chaos test with the agent as a third replica (R-651).

**What held:**
- **One owner each:**
  - one process-lock owner (`packages/storage/src/process-lock.ts`), used by the agent and `tier-lock.ts`; no takeover or pid code is left;
  - one `isNewerVersion`;
  - one owner of which ops are local (`isLocalMutation`);
  - one `deviceZones`;
  - ui's `one-line.ts` calls core's `flattenLines`.
- **The agent's settings and installs:**
  - lock order is consistent, and `join` and `forget` hold both locks;
  - Claude Desktop's configuration is edited in one place, kept safe (it refuses a link, checks again before writing, writes by temporary file and rename, and rolls back);
  - `help` is built from `SHAPES`, and the README's table is held to it;
  - the launcher reads its paths from the download's layout.
- **Core's agent:** `stepBytes` measures with storage's `syncBytes` and revert's `undoOp`.
- **The owner's details:** no script, `infra/` file or README names the owner's machines or accounts.

## Findings

#### R-719 ★ `serve` reads the phrase and the join state before it takes the lock. ADR 256's one-second wait turns that into a race with `forget`
- **Severity:** debt ★. It can sync an account back into a folder the person was told is forgotten. This was confirmed by reading the code, not reproduced.
- **Evidence:**
  - `apps/agent/src/serve.ts:122` (`joinedInstallation(dir)`: the phrase, relay and port) runs before `takeLock(files.lock)` at `:127`.
  - `takeLock` now waits up to `LOCK_WAIT_MS` = 1000 (`apps/agent/src/lock.ts:7,20-23`; ADR 256 decision 4). Before ADR 256 it refused at once.
  - `forgetInstallation` (`apps/agent/src/installation.ts:184-214`) takes the lock and removes `joined`, the phrase and the replica.
  - The race: a launchd/systemd restart (KeepAlive) reads the phrase, `forget` runs and lets go, and `serve` gets the lock within its second. It then opens a new replica with the phrase in memory (`serve.ts:133`) and syncs the account down again.
  - `joinAccount` already reads its state under the lock (`installation.ts:118-121`).
- **Canonical:** `startAgent` takes the lock first and reads `joinedInstallation` inside it. More broadly, every check-then-lock in the agent reads its state after the lock.
- **Guard:** a test in `apps/agent/src/serve.test.ts`. It holds the service lock, starts `startAgent`, forgets the installation, then lets go, and expects the not-joined refusal.
- **Spec/ADR:** none; [AGENT-33] already implies it.
- **Status:** fixed (b3e3e17)

#### R-720 R-654 is half fixed: the duplicate-key repair and the import write a property's name around core's one-line rule, and the import's refusals show names raw
- **Severity:** debt. A repair writes synced data against [DATA-68].
- **Evidence:**
  - The repair:
    - `packages/core/src/repairs/keys.ts:73-76` reads `SELECT id, key, name FROM property_def` into `KeyedProperty`, unread by `storedName`.
    - `:60` builds `` `${r.name} (${free.n})` ``, and `:80` writes it with `tx.update('property_def', …, { key, name })`.
    - A name stored with a line break keeps it. A null name would become `"null (2)"`.
  - The import: `packages/core/src/operations/import.ts:114-123` takes `String(r.name)`, and `:196`, `:202` write `to.name`. The renamed list it returns (`:208-213`) shows the name raw.
  - The import's refusals:
    - `packages/core/src/operations/import-checks.ts` shows names raw at `:88,95` (a property's), `:102,106` (a view's) and `:115-116` (a group's).
    - The file's property definitions and option labels are raw at `:160-166`, and they feed `NAMED_ROW` (`:211-215`).
    - In the same file, tasks do use `storedTitle` (`:70,131,218`).
- **Canonical:**
  - One reader of a property's row through `storedName`, shared by the repair and the import.
  - The renamed name made with `oneLineName`.
  - The import's checks reading names with `storedName`.
- **Guard:**
  - A branded one-line string, made only by `oneLineName` and `storedName`, that `Tx`'s value types require for `task.title`, `view.name`, `sidebar_group.name`, `property_def.name` and option labels.
  - Failing that, a signature flagging a `name:` or `title:` in a `tx.insert` or `tx.update` that isn't made by them.
- **Spec/ADR:** none ([DATA-68] says it). R-654's status line is reopened in part.
- **Status:** fixed (146912d)

#### R-721 R-653 is half fixed: "what ships from outside a `src`" is a hand-written list, and it leaves out modules that make a download
- **Severity:** debt
- **Evidence:**
  - `scripts/lib/paths.ts:120-127`: `SHIPPED` names `agent-package.ts`, `agent-service-app.ts` and `node-pin.ts` by hand. Its test in `scripts/lib/paths.test.ts` lists the same files again, by hand.
  - Not `isCode`, though they make or ship in a download (each probed false):
    - `scripts/lib/release-mac.ts` signs and notarizes the agent's SQLite and its service app (`agent-package.ts:29,328-341`). `paths.test.ts` pins it as `false`.
    - `scripts/lib/licences.ts` writes `THIRD-PARTY-LICENSES.txt` (`agent-package.ts:139-145`).
    - `scripts/lib/build-info.ts` and `project-links.json` are compiled into the bundle (`agent-package.ts:116`): the feed's address and the release links.
    - `scripts/lib/tauri-config.ts` sets the service app's `LSMinimumSystemVersion` (`agent-service-app.ts:12,22`).
  - ADR 047's amendment says "the modules that make a download".
- **Canonical:** derive the list rather than write it: the import closure of `scripts/lib/agent-package.ts` (esbuild's metafile or dependency-cruiser), plus the files it reads (`LAYOUT`, `LINKS_FILE`).
- **Guard:** a test that every module `buildDownloads` imports, and every file it reads, is `isCode`.
- **Spec/ADR:** ADR 047's amendment gains "and what they read".
- **Status:** open: deriving the list from `agent-package.ts`'s import closure takes in `release.ts` and through it `deploy-web.ts`, the test-impact modules, `git.ts` and `paths.ts` as product code, and ADR 047's amendment gains "and what they read": the owner decides (narrow the closure first, or accept it)

#### R-722 A shown argv is printed unquoted, beside R-657's rule that quotes every value; `connect` rewrites commands by hand
- **Severity:** debt. A copied dry-run line doesn't run as shown.
- **Evidence:**
  - `apps/agent/src/install/steps.ts:46,48`: `run:` and `wait` print `argv.join(' ')`.
  - On the Mac, the folder is `~/Library/Application Support/Cinnabar Agent` (`install/folder.ts:19`) and the app is `Cinnabar Agent.app` (`install/layout.ts:8`). So `--dry-run`'s `lsregister` step (`install/macos.ts:182`) and `uninstall`'s `forget --dir` (`:230`) print paths with spaces unquoted.
  - In `connect --dry-run` (`connect.ts:298-305`):
    - the token's step is quoted through `shellWord` (`connect-run.ts:134,166`), but the `claude mcp add-json … {json}` line beside it is not;
    - `failureLines` (`connect.ts:379`) and `StepFailed` (`install/apply.ts:134`) reuse the unquoted text.
  - Hand-built copies:
    - `writtenAndUndo` writes `claude mcp remove` again (`connect.ts:324`) rather than from the plan's argv (`:285,291`);
    - `finishCommand` adds `--ceiling` outside the builder (`:358`).
    - The dry-run heading is written twice (`connect.ts:301`, `install/apply.ts:125`).
- **Canonical:**
  - One `commandLine(argv)` in `steps.ts`, each word through `shellWord`, used by `stepText`, the token steps and the undo line.
  - `agentCommand` stays the builder for the agent's own commands.
  - `connect`'s dry run uses `applyPlan`'s listing.
- **Guard:** a `stepText` test with a path that holds a space. The `literal-agent-command` reviewer item also covers "a shown argv".
- **Spec/ADR:** none.
- **Status:** fixed (ecf1880)

#### R-723 `release:agent`'s entry point holds rules: the feed is added to the published files outside the lib, untested, and the publish sequence is a copy of `release:mac`'s
- **Severity:** debt (R-695's class come back: architecture.md §2, "an entry point only wires")
- **Evidence:**
  - `scripts/release-agent.ts:154` publishes `[...agentReleaseFiles(AGENT_VERSION), FEED_NAME]`. `agentReleaseFiles` (`scripts/lib/release-agent.ts:37-41`) leaves the feed out.
  - The test "a release holds every target's download and SHA256SUMS" (`scripts/lib/release-agent.test.ts:12`) never sees the feed. Dropping it would break every agent's daily check ([AGENT-46]'s forward, `feedForwardLine`), and no test would fail.
  - The entry point also decides:
    - which app version applies at build and at publish (`:113-123`);
    - the reason file's life and the flag's refusal at publish (`:133-143`);
    - the publish sequence (`:165-180`), a near-copy of `scripts/release-mac.ts:105-123`.

    `fail` is copied too (`release-mac.ts:67`, `release-agent.ts:64`).
- **Canonical:** `agentReleaseFiles` includes `FEED_NAME`, and one `publishRelease({ kind, version, files, notes, commit })` in the lib serves both releases.
- **Guard:** a lib test that the files published are exactly `agentReleaseFiles`, the feed among them.
- **Spec/ADR:** none.
- **Status:** fixed (f571c0b)

#### R-724 The "This device" pill is placed by hand on each row; core's list of device-kept settings is checked against the screen for three of its rows
- **Severity:** debt
- **Evidence:**
  - Core's list: `packages/core/src/local-state.ts:47-57` (`SETTINGS_KEPT_HERE`), holding each row's label as a copied string.
  - Each row writes its label, `<ThisDevice />` and `:aria-description` by hand:
    - `packages/ui/src/components/SettingsScreen.vue:299-304, 311-315, 321-327, 338-342`
    - `NotificationSettings.vue:37-41, 54-58`
    - `SyncSettings.vue:38-42, 53`
  - The one test tying list to screen is `tests/e2e/settings.spec.ts:112-119`. It runs in a browser, so it reaches Theme, Text size and This device's name only. *Check for updates*, *Show notifications*, *Morning summary*, *Sync* and *Relay* are unchecked; the stories' snapshots may catch them visually (a suspicion).
  - ADR 255 decision 6's guard ("can't be added without deciding its pill") holds at the list, not on the screen.
- **Canonical:** one label component given the setting (`:of="MAC_UPDATES"`). It reads the label from `SETTINGS_KEPT_HERE`, draws the pill and gives the screen reader's description.
- **Guard:** its prop typed to the list's keys.
- **Spec/ADR:** none.
- **Status:** fixed (43b0330)

#### R-725 The release feed's form `{"version": …}` is written twice and read twice
- **Severity:** minor
- **Evidence:**
  - Writers: `packages/core/src/agent/update-notice.ts:14` (`feedText`) and `scripts/lib/release-mac.ts:221` (`latestJson`), with identical bodies.
  - Readers: `update-notice.ts:33-38` (`feedVersion`) and the Mac shell's `version_in` (`apps/app/src-tauri/src/lib.rs:177-184`).
  - `update-notice.ts:1-3` claims its writer and reader "can't disagree on its form". The comparison has one owner (`isNewerVersion`).
- **Canonical:**
  - `feedText` and `feedVersion` move to `packages/core/src/updates.ts`, the one feed form.
  - `release-mac` uses `feedText`.
  - The shell hands back the body, and core reads it.
- **Guard:** `latestJson` deleted.
- **Status:** fixed in part (f571c0b: one feed form in core, `latestJson` deleted); the shell's own reader deferred, B-271

#### R-726 [AGENT-42]'s release gate is tested only under `scripts/`
- **Severity:** minor
- **Evidence:**
  - The gate's clauses (no stored form ahead of the mark, the recorded data check, `laterCode: 'refused'`) are tested only in:
    - `scripts/lib/release-agent.test.ts:11-30`;
    - `scripts/lib/stored-forms.test.ts` and `scripts/lib/runbook-records.test.ts` (no ID at all).
  - architecture.md §2 says a spec ID named only under `scripts/` counts for nothing.
  - [AGENT-42]'s other clauses are tested in `tests/integration/` (`node-version.test.ts:24`, `deploy-readmes.test.ts:142`, `licences.test.ts:151`), so `spec:check` passes without the gate. [SYNC-14]'s twin rule is placed right (`tests/integration/deploy-web.test.ts:125-164`).
- **Canonical:** a `tests/integration/release-agent.test.ts` naming [AGENT-42] for the gate.
- **Guard:** spec:check, once the test is there.
- **Status:** fixed (f571c0b)

#### R-727 The mark's app tag is resolved three ways; the stored-forms reason is read two ways
- **Severity:** minor
- **Evidence:**
  - "A tag not in this clone", three logics and wordings:
    - `scripts/lib/release-agent.ts:30-35` (`appTagProblem`, which asks GitHub);
    - `scripts/lib/deploy-web.ts:299-300`;
    - `scripts/lib/release-mac.ts:456` (`macOnlyRelease`).
  - GitHub's release list is parsed twice, at `release-mac.ts:129` and inline at `scripts/release-agent.ts:128`. The "prefix, then a digit" test is written twice (`release-mac.ts:120,130`).
  - `--stored-forms-checked` is read in two ways:
    - `formsCheckedArg` (`deploy-web.ts:273-279`) trims and refuses an empty reason;
    - `scripts/release-agent.ts:143` takes a bare `arg(…)`, so an empty reason passes when no owner changed.
- **Canonical:** one `markedTag(runbooks, { inClone, onGitHub })` used by all three tools, and `release:agent` reading the flag through `formsCheckedArg`.
- **Guard:** lib tests.
- **Status:** fixed (f571c0b)

#### R-728 A script's fetch fails in two wordings with two timeouts; the old form is left beside 9fd00b9's fix
- **Severity:** minor (lesson 1: fixed only where named)
- **Evidence:**
  - `scripts/release-agent.ts:73-80` words the feed check's failure through `failureKind`, with `FEED_CHECK.timeoutMs` (`scripts/lib/release-agent.ts:61`, "as askRelay's").
  - `askRelay` keeps Node's bare "fetch failed" and a literal `10_000` (`scripts/lib/deploy-web.ts:249-251`).
  - `pinnedNode`'s download has no timeout (`scripts/lib/agent-package.ts:165-169`).
- **Canonical:** one tested `askPage(url, timeoutMs)` in `scripts/lib/`, used by all three.
- **Guard:** the reviewer reruns `git grep -n "fetch(" scripts`.
- **Status:** fixed (f571c0b)

#### R-729 The service manager's commands are written by hand in three files; the Mac's "not running" names no way to start it
- **Severity:** minor
- **Evidence:**
  - `apps/agent/src/cli.ts:47-50` decides each system's restart command (`launchctl kickstart -k gui/<uid>/<label>`, `sudo systemctl restart …`) outside the install modules that own the service.
  - `sudo systemctl start …` is written again at `connect.ts:48,50` and `install/linux.ts:212-213`.
  - `connect`'s `notRunning` on the Mac says nothing of how to start the service.
- **Canonical:** `install/linux.ts` and `install/macos.ts` each export `serviceCommands = { start, restart }`, which `cli.ts` and `connect.ts` read.
- **Guard:** a test that each sentence holds its platform's commands.
- **Status:** fixed (ecf1880)

#### R-730 `connect`'s Linux half reads the agent's answers in three forms, one an unchecked `JSON.parse` that the signature misses
- **Severity:** minor (a guard with a hole, lesson 8)
- **Evidence:**
  - `apps/agent/src/connect-run.ts:167`: `JSON.parse(…) as AgentStatus`, with no shape check. A bad answer shows the person a raw `SyntaxError`.
  - `json-read-by-hand` (`scripts/arch/signatures.ts:153-156,680`) matches only a parse with a `try` near it.
  - Two more forms:
    - whether a token was replaced is read from prose, a stderr line starting with `REPLACED_NOTE` (`connect-run.ts:170`, `commands.ts:83`);
    - whether a name is taken is read from exit code 3.
- **Canonical:** read through `parsedJson` with a shape check. Better, `token add … --json`, one machine-readable form.
- **Guard:** `json-read-by-hand` widened to a bare `JSON.parse(…) as`, with a test of both forms.
- **Spec/ADR:** a `--json` on `token add` changes [AGENT-31].
- **Status:** fixed (ecf1880: the status read by its shape, the signature widened); `token add --json` not built, as it changes [AGENT-31]

#### R-731 Settings can be saved without their lock being held, and `join` writes them past `saveSettings`
- **Severity:** minor
- **Evidence:**
  - `saveSettings` (`apps/agent/src/commands.ts:161-165`) takes no proof that the settings lock is held; today every caller is wrapped (`:200,338,345,367,373,379`).
  - `joinAccount` writes the settings itself (`installation.ts:131-134,141`), skipping `withoutOldRemoved`.
- **Canonical:** `holdingSettings` hands a `HeldSettings` value that `saveSettings` requires, and `join` writes through it.
- **Guard:** the type.
- **Status:** fixed (ecf1880)

#### R-732 The byte limit's number and words are written outside `ceiling.ts`
- **Severity:** minor
- **Evidence:**
  - `apps/agent/src/reads/catalogues.ts:33` writes "10,000 bytes for each task" by hand. `BYTES_PER_TASK` is private (`packages/core/src/agent/ceiling.ts:20`).
  - "(its ceiling is X; its byte limit is Y)" is built at `ceiling.ts:224,229` and again at `packages/core/src/agent/words.ts:31`.
- **Canonical:** `ceiling.ts` exports the constant and one function for the bounds' words.
- **Guard:** the schema's text built from the constant.
- **Status:** fixed (ecf1880)

#### R-733 Small copies and stale literals the range added (one batch)
- **Severity:** minor
- **Evidence:**
  - **The agent's code:**
    - `connect.ts:217` `isObject` copies filter's `isRecord` (`packages/filter/src/ast.ts:168`), which `apps/agent/src/settings.ts:6` already imports.
    - The plist header and XML escaping are written twice (`install/macos.ts:46`, `scripts/lib/agent-service-app.ts:32`).
  - **Tests, the full run's lock and the job measure:**
    - `full-run.lock.sqlite` is written by hand in `scripts/review/guard-hook.test.ts:22` and `scripts/test-impact/tier-lock.test.ts:37`; `fullRunLock` (`tier-lock.ts:34`) isn't exported.
    - "Two frames after a job" is written in `apps/app/src/job-ceilings.ts:57-58` and in `tests/e2e/support/fixtures.ts`'s `twoFrames`, tied by a comment.
    - `QUERIES_GROW_WITH_INPUT` (`job-ceilings.ts:18`) is keyed by `string`, not `CommandId`.
    - `tests/perf/sweep.spec.ts:50` gives "101 and 202 queries", where today's sweep shows 80 and 207.
  - **Core:**
    - "A switch on this device, on unless turned off" is written twice (`packages/core/src/updates.ts:51-55`, `morning-summary.ts:24-29`).
    - `storedTitle` is a second name for `storedName` (`query.ts:407`).
    - The home zone is put into its current name by hand at two writers (`operations/settings.ts:68`, `settings.ts:161`), though the reader already does it.
  - **The release libraries:**
    - `scripts/lib/release-mac.ts` now owns both kinds of release, but it is named and commented as the Mac's (`:73` "the release's two files", `:224`).
    - `scripts/agent-package.ts:23` reads the signing keys without `buildNeeds`' file check (`release-mac.ts:326`).
    - "A Mac target" is judged two ways (`agent-package.ts:222` against `:356,372`).
    - `readAgentVersion` (`version-bump.ts:119`) has no caller but its test.
    - (Suspicion) `latestTagArgs`' cap of 100 (`release-mac.ts:105-113`) could read a kind's newest tag as "the first release".
- **Canonical:**
  - Import `isRecord`.
  - One `plistText`.
  - Export the lock's name and `JUDGED_AFTER_FRAMES`.
  - Key `QUERIES_GROW_WITH_INPUT` by `CommandId`.
  - One maker for a local switch with a default.
  - Drop the `storedTitle` alias.
  - Rename the library `release.ts`, with one `signingKeys()` and one `isMacTarget`.
- **Guard:** types where named; else a reviewer item (jscpd doesn't see these).
- **Status:** fixed (ecf1880, a201648); left with reasons in a201648: the home zone's two writers, `readAgentVersion`, the `latestTagArgs` suspicion

#### R-734 Stale words and records: the lock's "taken over", `--dir` for every command, two fixed findings still open, B-262 still listed
- **Severity:** minor
- **Evidence:**
  - **The agent's words:**
    - `apps/agent/src/cli.ts:80` says "its lock is taken over at the next start", but since ADR 256 nothing is taken over.
    - `help`'s header (`commands.ts:95`) and `apps/agent/README.md:328` say every command takes `--dir`, while `connect` on Linux refuses it (`connect.ts:43,76`; [AGENT-47]). This is apart from B-252.
  - **The records:**
    - `docs/reviews/2026-12-09-architecture-review.md`: R-649 and R-675 still say **Status:** open, though 0.11.0 is out everywhere and R-649's README step is done (`apps/agent/README.md:108`).
    - `docs/backlog.md:19` still lists B-262, which c48212f built (ADR 258). `docs/progress.md:23` still lists B-262 and B-264 under "Before the downloads go public".
- **Canonical:**
  - Rewrite the two sentences.
  - Close R-649 and R-675 with what fixed them.
  - Remove B-262 with its commit, and drop both from progress.md's list.
- **Guard:** for the words, the help test checks `--dir` against the commands that take it. The records need a reviewer item.
- **Status:** fixed (ecf1880, a201648); `docs/progress.md`'s list still names B-262 and B-264 until its next rewrite
