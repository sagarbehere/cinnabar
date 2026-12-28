/**
 * R-164, lesson 8's guard: each signature's tests name what it must catch and let through. One row per
 * signature, the list held to the catalogue (rule 4), so a new signature fails here until it has its row.
 * The detailed per-signature tests in arch.test.ts stay, testing more forms.
 */
import { describe, expect, it } from 'vitest';
import { scanFile, signaturesFor } from './scan';
import { SIGNATURES } from './signatures';

interface Case {
  /** A file the signature reads: in its scope, not its owner. */
  file: string;
  /** Text it must report. */
  caught: string;
  /** The nearest legitimate form, which it must let through. */
  passed: string;
}

const CASES = {
  'locale-date-format': {
    file: 'apps/app/src/state/panes.ts',
    caught: "created: new Date(t.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),",
    passed: 'created: formatShortDate(localIsoDate(String(t.created_at), d.clock.timeZone), state.today),',
  },
  'hand-made-one-waiting': {
    file: 'apps/app/src/changes.ts',
    caught:
      '  const changed = () => {\n    if (waiting) return;\n    waiting = true;\n    o.post(async () => {\n      waiting = false;',
    passed: '  if (want !== entries) {\n      waiting = true;\n      d.host.go(want - entries);\n    }',
  },
  'hand-made-queue': {
    file: 'apps/app/src/store.ts',
    caught: 'queue = queue.then(() => runNow(id));',
    passed: 'await runner.enqueue(() => runNow(id), id);',
  },
  'clock-zone': {
    file: 'packages/core/src/tasks.ts',
    caught: 'const ms = Date.parse(task.completed_at);',
    passed: 'const day = localIsoDate(now, ctx.clock.timeZone);',
  },
  'locale-compare': {
    file: 'packages/core/src/tags.ts',
    caught: 'names.sort((a, b) => a.localeCompare(b));',
    passed: 'names.sort(ordinal);',
  },
  'clock-now': {
    file: 'apps/app/src/state/loading.ts',
    caught: 'rowLeftAt = Date.now(); // [CMD-33] a row left this view’s list',
    passed: 'rowLeftAt = timerNow(); // [CMD-33] a row left this view’s list',
  },
  'completion-list-follow': {
    file: 'packages/ui/src/components/ValueBox.vue',
    caught: '  onCleanup(followShown(window.visualViewport, () => moved.value++, { win: window, ignore }));',
    passed: 'const { active, list, position, move, highlighted, take: choose } = useCompletionList({',
  },
  'hand-written-hidden-check': {
    file: 'packages/ui/src/components/TaskList.vue',
    caught: '  if (!rowProbe.value?.getClientRects().length) return;',
    passed: '  if (!isDrawn(rowProbe.value)) return;',
  },
  'clock-new-date': {
    file: 'packages/core/src/operations/trash.ts',
    caught: 'const purgedAt = new Date().toISOString();',
    passed: 'const purgedAt = ctx.clock.now();',
  },
  'builtin-field-list': {
    file: 'packages/core/src/placement.ts',
    caught: "for (const f of ['do_date', 'due_date', 'deadline'] as const) {",
    passed: 'for (const f of DATE_FIELDS) out.push(builtinName(f));',
  },
  'sql-tokeniser': {
    file: 'packages/ui/src/logic/editor.ts',
    caught: 'if (ch === "\'" || ch === \'"\') {',
    passed: 'const quote = "\'";',
  },
  'raw-sql-string-search': {
    file: 'packages/core/src/drop-rules.ts',
    caught: 'const raw = JSON.stringify(view.filter).includes(\'"sql"\');',
    passed: 'const raw = hasRawSql(view.filter);',
  },
  'order-key-generation': {
    file: 'packages/core/src/operations/tasks.ts',
    caught: 'const key = generateKeyBetween(prev?.order_key ?? null, null);',
    passed: 'const key = keyBetween(prev?.order_key ?? null, null, id);',
  },
  'date-group-write': {
    file: 'packages/core/src/operations/tasks.ts',
    caught: "await tx.update('task', id, { due_date: d, due_at: at });",
    passed: 'const rows = query<{ id: string; due_at: string | null }>(q);',
  },
  'lifecycle-write': {
    file: 'packages/core/src/operations/trash.ts',
    caught: "await tx.update('task', t, { purged_at: at });",
    passed: 'const rows = query<{ id: string; deleted_at: string | null }>(q);',
  },
  'status-read': {
    file: 'packages/core/src/query.ts',
    caught: "sql: `SELECT id FROM task WHERE status = 'open'`",
    passed: "sql: `SELECT id FROM task WHERE ${statusIs('open', 'task')}`",
  },
  'lifecycle-read': {
    file: 'packages/core/src/query.ts',
    caught: "sql: 'SELECT id FROM task WHERE purged_at IS NULL'",
    passed: "sql: 'SELECT id, deleted_at FROM task'",
  },
  'hand-written-plural': {
    file: 'packages/ui/src/components/SelectionBar.vue',
    caught: "const s = n === 1 ? '' : 's';",
    passed: "const label = `${plural(n, 'task', 'tasks')} selected`;",
  },
  'hand-written-pointer-filter': {
    file: 'packages/ui/src/logic/press-outside.ts',
    caught: 'if (e.pointerId !== lifting) return;',
    passed:
      'const down = (e: PointerEvent) => presses.down({ pointerId: e.pointerId, target: e.target as Element | null });',
  },
  'unfollowed-pointer-listener': {
    file: 'packages/ui/src/logic/drag-pointer.ts',
    caught: "d.win.addEventListener('pointerup', drop);",
    passed: "d.win.addEventListener('pointerdown', stop, capture);",
  },
  'tree-walk': {
    file: 'packages/core/src/query.ts',
    caught: 'UNION SELECT t.id FROM task t JOIN sub ON t.parent_id = sub.id',
    passed: "sql: `WITH RECURSIVE ${walkDown('sub', 'SELECT id AS root, id FROM task WHERE id = ?', live)}",
  },
  'iso-date-regex': {
    file: 'packages/core/src/tasks.ts',
    caught: String.raw`return v !== null && !/^\d{4}-\d{2}-\d{2}$/.test(v) ? 'not a date' : null;`,
    passed: "return v !== null && !isIsoDate(v) ? 'not a date' : null;",
  },
  'hand-written-ordinal': {
    file: 'packages/core/src/tags.ts',
    caught: 'rows.sort((a, b) => (a.id < b.id ? -1 : 1));',
    passed: 'rows.sort((a, b) => ordinal(a.id, b.id));',
  },
  'injected-day-formatter': {
    file: 'packages/core/src/destinations.ts',
    caught: 'export function destinationText(d: Destination, formatDate: (date: string) => string): string {',
    passed: "export function destinationText(d: Destination, clock: Pick<Clock, 'today'>): string {",
  },
  'near-day-literal': {
    file: 'packages/ui/src/logic/format.ts',
    caught: '  return date === today ? `Today ${time}` : formatDayDate(date, today);',
    passed: '  return near === NEAR_DAY_WORDS.today ? `${near} ${time}` : formatDayDate(date, today);',
  },
  'raw-timestamp-read': {
    file: 'packages/core/src/tasks.ts',
    caught: '  return rows.map((r) => ({ id: r.id, deletedAt: textOrNull(r.deleted_at) }));',
    passed: '  return rows.map((r) => ({ id: r.id, deletedAt: instantOrNull(r.deleted_at) }));',
  },
  'user-select-by-hand': {
    file: 'packages/ui/src/styles/app.css',
    caught: '  user-select: none;',
    passed: '  -webkit-user-select: none;',
  },
  'title-size-by-hand': {
    file: 'packages/ui/src/stories/ViewHeader.story.vue',
    caught: "const largestText = () => document.documentElement.style.setProperty('--title-size', '24');",
    passed: 'const largestText = () => setTextSize(TEXT_SIZES.max);',
  },
  'visually-hidden-by-hand': {
    file: 'packages/ui/src/components/Dialog.vue',
    caught: "import { DialogTitle, VisuallyHidden } from 'reka-ui';",
    passed: '<span class="visually-hidden">{{ label }}</span>',
  },
  'type-word-list': {
    file: 'packages/ui/src/logic/quick-entry.ts',
    caught: "const TYPES = { boolean: 'Checkbox', long_text: 'Long text' };",
    passed: "const label = typeLabel(p.type, 'hint');",
  },
  'done-copy-read-by-hand': {
    file: 'packages/core/src/query.ts',
    caught: "count(*) FILTER (WHERE ${statusIs('done', 't')} AND typeof(t.repeat_of) IS NOT 'text') AS done",
    passed: "count(*) FILTER (WHERE ${statusIs('done', 't')} AND NOT (${isCopySql('t')})) AS done",
  },
  'value-words': {
    file: 'apps/app/src/state/editor.ts',
    caught: "placeholder: prop.type === 'duration' ? '15m, 1h 30m…' : prop.name,",
    passed: 'placeholder: DURATION_EXAMPLE, note: notAValueNote(field.type),',
  },
  'key-or-danger-by-hand': {
    file: 'apps/app/src/App.vue',
    caught: 'app.provide(DANGER_OF, (id: string) => registry.get(id)?.danger === true);',
    passed: 'provide(KEY_OF, keyOfFor((id) => store.value?.keyOf(id), platform));',
  },
  'weekday-names': {
    file: 'packages/ui/src/logic/calendar.ts',
    caught: "const DAYS = ['Mon', 'Tue', 'Wed'];",
    passed: 'const head = `${weekdayName(today)}, ${d}`;',
  },
  'default-chips': {
    file: 'apps/app/src/state/chips.ts',
    caught: 'const keys = s.properties.filter((p) => p.show_as_chip).map((p) => p.key);',
    passed: 'const keys = defaultChips(s.properties).map((p) => p.key);',
  },
  'month-names': {
    file: 'packages/ui/src/logic/calendar.ts',
    caught: "const MONTHS = ['Jan', 'Feb', 'Mar'];",
    passed: 'const head = formatHeaderDate(state.today);',
  },
  'date-parts-by-hand': {
    file: 'packages/core/src/repeat-phrase.ts',
    caught: 'const dateText = (d: IsoDate): string => `${Number(d.slice(8))} ${d.slice(0, 4)}`;',
    passed: 'const { y, m, day } = dateParts(start);',
  },
  'weekday-code-by-hand': {
    file: 'packages/core/src/repeat-engine.ts',
    caught: 'const isoWeekday = (d: Weekday) => WEEKDAYS.indexOf(d) + 1;',
    passed: 'const ws = addDays(startOfWeek(start, isoDayOf(rule.weekStart)), 7);',
  },
  'evolu-system-column': {
    file: 'packages/core/src/export.ts',
    caught: 'const stamp = (r: Row) => String(r.updatedAt ?? r.createdAt);',
    passed: 'const when = ctx.storage.columns.changed;',
  },
  'repair-outside-maintenance': {
    file: 'apps/app/src/state/loading.ts',
    caught: 'const fixed = await repairOrphans(d.core);',
    passed: 'const fixed = await maintenance(d.core);',
  },
  'hand-signed-write': {
    file: 'packages/core/src/tasks.ts',
    caught: "await tx.update('task', id, { title, updated_by: ctx.device });",
    passed: "await tx.touch('task', id);",
  },
  'task-option-table': {
    file: 'packages/core/src/properties.ts',
    caught: 'sql: `SELECT option_id FROM task_option WHERE task_id = ?`,',
    passed: 'await writeOptionRows(tx, ctx, slot);',
  },
  'quadratic-group': {
    file: 'scripts/test-impact/analysis.ts',
    caught:
      'const next = [...(byMode.get(keyOf(r, mode)) ?? []), r]; // set on the next line, by a key with a comma (R-251)',
    passed: "groupBy(fast, (r) => r.mode ?? '?');",
  },
  'storage-outside-core': {
    file: 'apps/app/src/state/loading.ts',
    caught: "await o.storage.query({ sql: 'SELECT 1', params: [] });",
    passed: 'o.storage.onChange(changed);',
  },
  'own-column-in-ui': {
    file: 'packages/ui/src/logic/pane.ts',
    caught: 'if (task.someday__own === true) on();',
    passed: 'if (holdsOwn(ownValues(task, schema), field)) on();',
  },
  'core-write-in-ui': {
    file: 'packages/ui/src/components/TaskRow.vue',
    caught: "import { setFlagTx } from '@cinnabar/core';",
    passed: "import type { Tx } from '@cinnabar/core';",
  },
  'id-formula': {
    file: 'packages/core/src/tags.ts',
    caught: 'const id = ctx.storage.idFromString(`task_tag:${task}:${tag}`);',
    passed: 'const id = taskTagId(ctx, task, tag);',
  },
  'tx-call-in-command': {
    file: 'packages/core/src/commands/defaults.ts',
    caught: 'await deleteTaskTx(tx, ctx.core, id);',
    passed: 'await inTx(ctx.core, (tx) => work(tx));',
  },
  'filter-leaf-walk': {
    file: 'packages/core/src/views.ts',
    caught: 'if (isAll(f)) return f.all.flatMap(fieldsOf);',
    passed: 'return { all: f.all.map((x) => rewrite(x)) };',
  },
  'sql-ident-quote': {
    file: 'packages/core/src/query.ts',
    caught: 'const sql = `SELECT "${property.key}" FROM task_prop`;',
    passed: 'const sql = `SELECT ${quoteIdent(property.key)} FROM task_prop`;',
  },
  'sql-literal-quote': {
    file: 'packages/core/src/query.ts',
    caught: "const sql = `WHERE property_id = '${id}'`;",
    passed: 'const sql = `WHERE property_id = ${quoteLiteral(id)}`;',
  },
  'literal-property-key': {
    file: 'apps/app/src/state/pickers.ts',
    caught: "const p = findPropertyByKey(schema, 'priority');",
    passed: 'const p = propertyForP(loaded);',
  },
  'literal-display-name': {
    file: 'packages/core/src/reminders.ts',
    caught: "refused: 'macOS has notifications off for Cinnabar',",
    passed: 'refused: `macOS has notifications off for ${APP_DISPLAY_NAME}`,',
  },
  'literal-agent-command': {
    file: 'apps/agent/src/serve.ts',
    caught: "const NOT_JOINED = 'This installation hasn’t joined an account: cinnabar-agent join first.';",
    passed: 'const NOT_JOINED = `This installation hasn’t joined an account: ${agentCommand`join`} first.`;',
  },
  'literal-device-label': {
    file: 'apps/app/src/state/device.ts',
    caught: "if (label === 'hermes') say();",
    passed: 'const device = await deviceLabel(local, platformName(ua, 0));',
  },
  'recurrence-null-check': {
    file: 'packages/core/src/operations/tasks.ts',
    caught: 'const repeats = row.recurrence !== null && row.recurrence !== undefined;',
    passed: 'const repeats = hasRepeat(row.recurrence);',
  },
  'hand-written-recurrence': {
    file: 'packages/ui/src/stories/sample.ts',
    caught: `const MON = '{"v":1,"rule":"FREQ=WEEKLY;BYDAY=MO","from":"schedule","anchor":"do"}';`,
    passed: "const MON = recurrenceText('FREQ=WEEKLY;BYDAY=MO', 'schedule', 'do');",
  },
  'hand-quoted-title': {
    file: 'packages/core/src/cycles.ts',
    caught: 'return `Moved “${only.title}” to the top level.`;',
    passed: 'throw new CommandError(`“${commandTitle(command, ctx.loaded)}” isn’t available right now.`);',
  },
  'phrase-store': {
    file: 'apps/app/src/storage.ts',
    caught: "const mnemonic = localStorage.getItem('cinnabar:owner');",
    passed: "const theme = localStorage.getItem('cinnabar:theme');",
  },
  'page-session-outside-owner': {
    file: 'apps/app/src/App.vue',
    caught: 'linker: deviceLinker(props.host, sessionStorage),',
    passed: 'linker: deviceLinker(props.host, pageSession),',
  },
  'task-address-literal': {
    file: 'apps/app/src/state/addresses.ts',
    caught: 'const link = `cinnabar://task/${id}`;',
    passed: 'const link = taskAddress(id);',
  },
  'page-life-listener': {
    file: 'apps/app/src/state/loading.ts',
    caught: "document.addEventListener('visibilitychange', check);",
    passed: 'onShown(() => tick.check());',
  },
  'is-tauri-outside-platform': {
    file: 'apps/app/src/App.vue',
    caught: 'notifier: isTauri ? tauriNotifier(opened.localState) : null,',
    passed: 'notifier: props.host.notifier ? tauriNotifier(opened.localState) : null,',
  },
  'core-device-assignment': {
    file: 'apps/app/src/store-start.ts',
    caught: 'if (label !== undefined) d.core.device = d.state.settings.device = label;',
    passed: 'if (label !== undefined) d.state.settings.device = label;',
  },
  'test-timeout-literal': {
    file: 'tests/e2e/support/import.ts',
    caught: "await expect(toast(page)).toContainText('Imported', { timeout: 30_000 });",
    passed: "await expect(toast(page)).toContainText('Imported', within(30_000));",
  },
  'tsx-child-unbounded': {
    file: 'apps/agent/src/cli.test.ts',
    caught: "const r = spawnSync(join(REPO_ROOT, 'node_modules/.bin/tsx'), [CLI, 'status'], { encoding: 'utf8' });",
    passed: "const r = spawnSync(process.execPath, ['-e', 'process.exit(3)'], { encoding: 'utf8' });",
  },
  'slow-machine-stretch': {
    file: 'playwright.config.ts',
    caught: '  timeout: scaledTimeout(slowMachine() ? 90_000 : 30_000),',
    passed: '  timeout: hangBoundMs(30_000),',
  },
  'held-settings-brand': {
    file: 'apps/agent/src/commands.ts',
    caught: 'saveSettings({ dir: x.dir } as HeldSettings, x, stored);',
    passed: 'changingSettings(x, (file, held) => saveSettings(held, x, stored));',
  },
  'project-links-read': {
    file: 'scripts/release-mac.ts',
    caught: "const links = JSON.parse(readFileSync(join(REPO_ROOT, 'project-links.json'), 'utf8'));",
    passed: '// the website, from `project-links.json`\nconst { website } = projectLinks();',
  },
  'capitalised-by-hand': {
    file: 'packages/ui/src/logic/quick-entry.ts',
    caught: 'const capitalised = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);',
    passed: "return [{ label: sentence(builtinName(f, 'word')), value, kind: 'field' }];",
  },
  'desktop-app-wording': {
    file: 'apps/app/src/state/updates.ts',
    caught: '// none in the desktop app.',
    passed: "// none in a native app; the desktop's arrangement is another phrase.",
  },
  'navigator-platform': {
    file: 'apps/app/src/App.vue',
    caught: "const platform = /Mac|iPhone|iPad/.test(navigator.platform) ? 'mac' : 'other';",
    passed: 'const platform = keyPlatform(platformName(navigator.userAgent, navigator.maxTouchPoints));',
  },
  'literal-key-glyph': {
    file: 'packages/ui/src/components/ChipChooser.vue',
    caught: '<kbd class="hint">⌘K</kbd>',
    passed: '<kbd v-if="hint" class="hint">{{ hint }}</kbd>',
  },
  'local-read-change-write': {
    file: 'packages/core/src/keeping.ts',
    caught:
      'async function take(local) {\n  if ((await readLocal(local, ASK_TO_KEEP)) !== true) return false;\n  await writeLocal(local, ASK_TO_KEEP, null);\n}',
    passed:
      'async function carry(from, to) {\n  const kept = await readLocal(from, THEME);\n  await writeLocal(to, THEME, kept);\n}',
  },
  'failure-named-by-hand': {
    file: 'apps/agent/src/settings.ts',
    caught: "return { problem: `isn't JSON (${error instanceof Error ? error.name : 'unknown error'}).` };",
    passed: "const failure = error instanceof Error ? error : new Error('not an Error');",
  },
  'json-read-by-hand': {
    file: 'packages/core/src/tx.ts',
    caught: 'try {\n  return canonicalJson(JSON.parse(text));\n} catch {\n  return null;\n}',
    passed: 'const tree = JSON.parse(JSON.stringify(v));',
  },
  'timer-literal': {
    file: 'apps/app/src/state/export.ts',
    caught: 'setTimeout(() => URL.revokeObjectURL(url), 1000);',
    passed: 'setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_MS);',
  },
  'timer-in-component': {
    file: 'packages/ui/src/components/TaskList.vue',
    caught: "editTimer = setTimeout(() => run('task.rename', {}), DOUBLE_CLICK_MS);",
    passed: 'const intent = createClickIntent({ timers: windowTimers });',
  },
  'page-wait-by-hand': {
    file: 'apps/app/src/reload.ts',
    caught: '  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),',
    passed: '  wait: windowWait,',
  },
  'catch-to-fallback': {
    file: 'apps/app/src/store.ts',
    caught: 'load().catch(() => null);',
    passed: 'load().catch((e: unknown) => Promise.reject(problem(e)));',
  },
  'command-id-list': {
    file: 'apps/app/src/store.ts',
    caught: "if (id === 'task.delete') return;",
    passed: "run('task.rename', edit);",
  },
  'hint-with-command': {
    file: 'apps/app/src/App.vue',
    caught: ':title="`New task (${store.keyOf(\'task.new\')})`"',
    passed: '<span>{{ keyOf(c.command) }}</span>',
  },
  'key-handler': {
    file: 'packages/ui/src/components/TitleInput.vue',
    caught: '<input @keydown="onKey" />',
    passed: '<input @keyup="syncCaret" />',
  },
  'menu-parts': {
    file: 'packages/ui/src/components/TaskRow.vue',
    caught: '<ContextMenuRoot @update:open="open">',
    passed: '<ContextMenu label="Task actions" :items="menu">',
  },
  'popover-parts': {
    file: 'packages/ui/src/components/TextSizePanel.vue',
    caught: "import { PopoverContent, PopoverRoot } from 'reka-ui';",
    passed: '<ChipChooser :session="session" />',
  },
  'reka-style-element': {
    file: 'packages/ui/src/components/Combobox.vue',
    caught: "import { ComboboxContent, ComboboxViewport } from 'reka-ui';",
    passed: '<div class="pk-viewport" role="presentation">',
  },
  'switch-by-hand': {
    file: 'packages/ui/src/components/ViewEditor.vue',
    caught: '<input type="checkbox" role="switch" class="switch" />',
    passed: '<Switch :checked="on" label="Pin to sidebar" @change="pin" />',
  },
  'danger-by-hand': {
    file: 'packages/ui/src/components/TrashScreen.vue',
    caught: '<CommandButton command="task.delete" label="Delete tasks" class="action danger">',
    passed: '<CommandButton command="task.delete" label="Delete tasks" class="action">',
  },
  'store-state-assignment': {
    file: 'apps/app/src/App.vue',
    caught: '@close="store.state.editor = null"',
    passed: 'v-if="store.state.screen === \'editor\' && store.state.editor"',
  },
  'e2e-wait-literal': {
    file: 'tests/e2e/linger.spec.ts',
    caught: 'await page.waitForTimeout(700);',
    passed: 'await page.waitForTimeout(pastDoubleClick());',
  },
  'e2e-platform': {
    file: 'tests/e2e/keys.spec.ts',
    caught: "const mod = process.platform === 'darwin' ? 'Meta' : 'Control';",
    passed: 'await page.keyboard.press(`${mod}+Enter`);',
  },
  'e2e-app-url': {
    file: 'tests/e2e/linger.spec.ts',
    caught: 'await page.goto(`${APP}&linger=${lingerMs(3000)}`);',
    passed: 'await openApp(page, { linger: lingerMs(3000) });',
  },
  'command-context-by-hand': {
    file: 'packages/core/src/commands/commands.test.ts',
    caught: 'const ctx = { core: t.ctx, undo, selection: [], editing: false, loaded: NOTHING_LOADED, schema };',
    passed: 'const { ctx, calls } = commandContext(t, { undo });',
  },
  'e2e-app-handle': {
    file: 'tests/e2e/queue.spec.ts',
    caught: 'await withHooks(page, (h) => h.__cinnabar.testing.idle());',
    passed: 'await queueIdle(page);',
  },
  'dev-hook-by-cast': {
    file: 'tests/e2e/support/queue.ts',
    caught: 'await page.evaluate(() => (window as unknown as { __holdQueue: () => Promise<void> }).__holdQueue());',
    passed: 'await withHooks(page, (h) => h.__holdQueue());',
  },
  'e2e-landmark': {
    file: 'tests/e2e/sidebar.spec.ts',
    caught: "const bar = page.getByRole('complementary', { name: 'Views' });",
    passed: "const pane = page.getByRole('complementary', { name: 'Help: Filter syntax' });",
  },
  'location-reload-outside-owner': {
    file: 'apps/app/src/App.vue',
    caught: 'const reload = () => location.reload();',
    passed: 'const reload = reloadPage;',
  },
  'text-selected-by-hand': {
    file: 'packages/ui/src/components/AddDeviceDialog.vue',
    caught: "    copy: () => (document.getSelection()?.isCollapsed === false ? undefined : () => emit('copy')),",
    passed: "    copy: () => (textSelected() ? undefined : () => emit('copy')),",
  },
  'evolu-opened-by-hand': {
    file: 'tests/integration/evolu-adapter.test.ts',
    caught: "  const opened = await openEvoluNode({ appName: 'todos-test', dir: tmpdir(), memoryOnly: true });",
    passed: "  const opened = await openTestEvolu('todos-test');",
  },
  'other-device-literal': {
    file: 'tests/e2e/support/device.ts',
    caught: "      const signed = signers.includes(table) ? { updated_by: 'other-device' } : {};",
    passed: '      const signed = signers.includes(table) ? { updated_by: otherDevice } : {};',
  },
  'process-alive-copy': {
    file: 'scripts/test-impact/tier-lock.ts',
    caught: '    process.kill(pid, 0);',
    passed: "    process.kill(child.pid, 'SIGTERM'); const alive = isRunning(pid);",
  },
  'html5-drag': {
    file: 'packages/ui/src/components/Sidebar.vue',
    caught: '          draggable="true"',
    passed: '          @pointerdown="press.down(item, $event)" :data-kind="\'drop\'" @click="run(\'drop\')"',
  },
  'hide-time-copy': {
    file: 'apps/app/src/resume-probe.ts',
    caught: '    hiddenAt = now();',
    passed: '  return { hiddenAfter: (at) => changes.find((c) => c.at > at)?.at ?? null };',
  },
  'log-fake-by-hand': {
    file: 'apps/app/src/state/reminders.test.ts',
    caught: '    logTogether: async (lines: { step: string; detail: string }[]) => {',
    passed: "    ...memoryLog({ onLine: ({ step, detail }) => void logged.push(`${step} ${detail ?? ''}`) }),",
  },
  'hide-listener': {
    file: 'apps/app/src/follow-showings.ts',
    caught: '  life.onHidden(() => {',
    passed: '      if (showing.hiddenAgainAt() !== null) return;',
  },
  'e2e-screen-open': {
    file: 'tests/e2e/trash.spec.ts',
    caught: 'await page.keyboard.press(`${mod}+7`); // All tasks',
    passed: 'await page.keyboard.press(`${mod}+k`);',
  },
  'e2e-storage': {
    file: 'tests/e2e/sync.spec.ts',
    caught: "await storage.query({ sql: 'SELECT 1', params: [] });",
    passed: "await storedTask(page, 'x');",
  },
  'key-written-out': {
    file: 'apps/app/src/drag.ts',
    caught: 'const t = `${formatKeys(ESCAPE, d.platform)} cancels`;',
    passed: 'const t = `${key(`keys:${DRAG_KEYS.cancel.keys[0]}`)} cancels`;',
  },
  'key-notation': {
    file: 'packages/ui/src/components/HelpText.vue',
    caught: 'const keyText = useKeyNotation();',
    passed: 'const keyText = useHelpKeys();',
  },
  'format-keys-outside-owner': {
    file: 'apps/app/src/drag.ts',
    caught: 'const c = formatKeys(DRAG_KEYS.cancel.keys[0], d.platform);',
    passed: 'const c = key(`keys:${DRAG_KEYS.cancel.keys[0]}`);',
  },
  'help-keys': {
    file: 'packages/ui/src/components/ConfirmDialog.vue',
    caught: 'const notation = useHelpKeys();',
    passed: 'const notation = useKeyNotation();',
  },
  'store-testing-in-product': {
    file: 'apps/app/src/App.vue',
    caught: ':view="store.testing.view.value"',
    passed: ':views="store.settings.views.value"',
  },
  'command-wrapper-action': {
    file: 'apps/app/src/state/settings.ts',
    caught: "    exportData: () => d.run('data.export'),",
    passed:
      "    deviceName: (label: string) => d.runThen('settings.renameDevice', { label }, { field: (problem) => (state.settings.deviceError = problem) }),",
  },
  'comment-stripped-by-hand': {
    file: 'tests/integration/objc-selectors.test.ts',
    caught: "  const code = headers.replace(/\\/\\*[\\s\\S]*?\\*\\//g, '').replace(/\\/\\/.*$/gm, '');",
    passed: "  const code = codeOf('headers.h', headers);",
  },
  'temp-dir-by-hand': {
    file: 'scripts/lib/jsonl.test.ts',
    caught: "const dir = mkdtempSync(join(tmpdir(), 'jsonl-'));",
    passed: "const dir = testDir('jsonl');",
  },
  'done-copy-by-hand': {
    file: 'packages/core/src/repeat-shown.test.ts',
    caught:
      "await writtenElsewhere(t, ids.map((id) => ({ table: 'task' as const, id, values: { status: 'done', repeat_of: series } })));",
    passed: 'await doneCopyStored(t, series, week, { sub: step, parent: copy });',
  },
  'completion-write': {
    file: 'packages/core/src/operations/tasks.ts',
    caught: "await tx.update('task', id, { status: 'done', completed_at: tx.time() });",
    passed: "await tx.update('task', id, { status: 'open', completed_at: null });",
  },
  'test-storage': {
    file: 'packages/core/src/tasks.test.ts',
    caught: "await t.storage.mutate([{ type: 'update', table: 'task', id, values: { parent_id } }]);",
    passed: "await writtenElsewhere(t, 'task', id, { parent_id });",
  },
  'fixture-date-literal': {
    file: 'packages/core/src/dates.test.ts',
    caught: "const today = '2026-09-27';",
    passed: "await storedAs(t, { completed_at: '2026-09-27T08:00:00.000Z' });",
  },
  'relative-path': {
    file: 'tests/integration/web-manifest.test.ts',
    caught: "const tokens = readFileSync('packages/ui/tokens.css', 'utf8');",
    passed: "const tokens = readFileSync(join(REPO_ROOT, 'packages/ui/tokens.css'), 'utf8');",
  },
  'user-agent-read-twice': {
    file: 'apps/app/src/keep-data.ts',
    caught: '  iosSafari: isIosSafari(platform, nav.userAgent),',
    passed: '  iosSafari: isIosSafari(browser.platform, browser.userAgent),',
  },
  'platform-read-twice': {
    file: 'apps/app/src/keep-data.ts',
    caught: "  const ios = ['iPhone', 'iPad'].includes(platformName(host.userAgent, host.maxTouchPoints));",
    passed: '  iosSafari: isIosSafari(platform, nav.userAgent),',
  },
  'unreadable-words': {
    file: 'packages/core/src/query.ts',
    caught: "const OPTIONS_UNREADABLE = 'Its options aren’t readable.';",
    passed: "ctx.logger.warn(`setting ${key}: the stored value isn't readable; the default is used (ADR 124)`);",
  },
  'view-read-unchecked': {
    file: 'packages/core/src/commands/views.ts',
    caught:
      "    run: (ctx) => undoable(ctx, 'Delete view', (tx) => deleteView(tx, ctx.core, { id: (ctx.view as View).id })),",
    passed: '      made = await createTask(tx, ctx.core, schema, { ...input, viewId: ctx.view?.id });',
  },
  'property-command-by-key': {
    file: 'packages/core/src/commands/properties.ts',
    caught: 'add<{ key: string; edit: PropertyEdit }>({',
    passed: 'add<{ id: string; newKey: string; confirmed?: boolean }>({',
  },
  'option-known-by-hand': {
    file: 'apps/app/src/state/loading.ts',
    caught: 'const ok = (property.options ?? []).some((o) => o.id === set);',
    passed: 'const option = p.options.find((o) => o.id === value)?.label;',
  },
  'property-lookup': {
    file: 'apps/app/src/state/pickers.ts',
    caught: 'const prop = s.properties.find((x) => x.id === p.property);',
    passed: 'const option = p.options.find((o) => o.id === value);',
  },
  'json-equality': {
    file: 'apps/app/src/state/quick-filter.ts',
    caught: 'const changed = JSON.stringify(applied) !== JSON.stringify(q.applied);',
    passed: 'if (!sameJson(applied, q.applied)) reload();',
  },
  'prop-brand': {
    file: 'apps/app/src/state/pickers.ts',
    caught: 'const id = text as PropId;',
    passed: 'const state = { selectedProperty: null as PropId | null };',
  },
  'changed-brand': {
    file: 'apps/app/src/state/editor.ts',
    caught: "await run('view.save', { id, view: asChanged(draft) });",
    passed: 'const saveRowEdit = (id: string, edit: Changed<RowEdit>): Promise<void> => run(id, edit);',
  },
  'declare-class-in-source': {
    file: 'packages/core/src/changed.ts',
    caught: 'declare class ChangedBrand {',
    passed: "import type { ChangedBrand } from './changed-brand';",
  },
  'log-detail-brand': {
    file: 'apps/app/src/state/wakes.ts',
    caught: "await shell.log({ step: 'failed', detail: failedWords } as LogLine);",
    passed: 'await shell.log(logLines.failed(failureKind(error)));',
  },
  'one-line-brand': {
    file: 'packages/core/src/repairs/keys.ts',
    caught: "await tx.update('property_def', id, { name: typed as OneLine });",
    passed: "await tx.update('property_def', id, { name: oneLineName(typed) });",
  },
  'refusal-by-key': {
    file: 'packages/core/src/agent/steps/create-task.ts',
    caught: "  if ('kind' in task) return task;",
    passed: '  if (isRefusal(task)) return task;',
  },
  'screen-assignment': {
    file: 'apps/app/src/state/settings.ts',
    caught: "state.screen = 'settings';",
    passed: "d.showScreen('settings');",
  },
  'git-outside-lib': {
    file: 'scripts/verify-commit.ts',
    caught: "execFileSync('git', ['rev-parse', 'HEAD']);",
    passed: "git(['rev-parse', 'HEAD']);",
  },
  'gh-outside-lib': {
    file: 'scripts/release-mac.ts',
    caught: "return execFileSync('gh', args, { cwd: REPO_ROOT, encoding: 'utf8' });",
    passed: 'fail(versionProblem(APP_VERSION, latestTagOf(ghRead(latestTagArgs()))));',
  },
  'filter-text-surgery': {
    file: 'packages/ui/src/logic/builder.ts',
    caught: 'const m = formatFilter(f, schema, { symbols: true }).match(/x/);',
    passed: "const pretty = formatFilter(filter, schema, { symbols: true }) || 'all tasks';",
  },
  'git-question-outside-lib': {
    file: 'scripts/verify-commit.ts',
    caught: "git(['merge-base', '--is-ancestor', a, b], { allowFail: true });",
    passed: 'isAncestor(a, b);',
  },
  'test-key-by-hand': {
    file: 'scripts/test-impact/analysis.ts',
    caught: 'const k = `${r.project}|${r.id}`;',
    passed: 'const k = testKey(r);',
  },
  'name-only-outside-lib': {
    file: 'scripts/review/store.ts',
    caught: "git(['diff', '--name-only', a, b]);",
    passed: "git(['diff', '--name-status', a]);",
  },
  'test-name-apostrophe': {
    file: 'packages/core/src/tasks.test.ts',
    caught: "it('doesn't wait for itself', () => {",
    passed: "it('doesn’t wait for itself', () => {",
  },
  'stacked-doc-comment': {
    file: 'packages/core/src/tasks.ts',
    caught: '/** A. */\n/** B. */\nconst b = 1;',
    passed: '/** One-liner. */\nconst a = 1;\n/** Next. */\nconst b = 2;',
  },
  'detached-doc-comment': {
    file: 'packages/core/src/tasks.ts',
    caught: 'const a = 1;\n/** Orphan. */\n\nconst b = 2;',
    passed: 'const a = 1;\n/** Doc. */\nconst b = 2;',
  },
  'suppression-without-reason': {
    file: 'scripts/verify-fast.ts',
    caught: '// eslint-disable-next-line max-params',
    passed: '// eslint-disable-next-line max-params -- an adapter for a callback signature',
  },
  'exception-without-reason': {
    file: 'scripts/verify-fast.ts',
    caught: '// arch-exception(plural):',
    passed: '// arch-exception(plural): a unit, not English',
  },
} satisfies Record<string, Case>;

const rows = Object.entries(CASES).map(([id, row]) => ({ id, ...row }));
const signature = (id: string) => SIGNATURES.filter((s) => s.id === id);

describe('desktop-app-wording reads the spec and infra too (review F3 of 3d854a9)', () => {
  it.each(['docs/spec/ui.md', 'infra/relay/README.md'])('%s', (file) => {
    expect(scanFile(file, 'Never in the desktop app.', signature('desktop-app-wording')).hits).not.toEqual([]);
    expect(
      scanFile(file, 'Never in a native app; on a desktop browser, the arrangement.', signature('desktop-app-wording'))
        .hits,
    ).toEqual([]);
  });
});

describe('test-timeout-literal: a number bounding a wait, in every tier', () => {
  it.each([
    ['tests/e2e/large-list.spec.ts', 'await expect.poll(count, { timeout: 15_000 }).toBeGreaterThan(900);'],
    ['tests/e2e/support/import.ts', "await expect(toast(page)).toContainText('Imported', { timeout: 30_000 });"],
    ['tests/e2e/offline.spec.ts', 'test.setTimeout(240_000);'],
    ['tests/perf/sweep.spec.ts', '  test.setTimeout(1_800_000);'],
    ['tests/chaos/replicas.test.ts', '{ timeout: 60_000 },'],
    ['packages/core/src/x.test.ts', "it('slow', { timeout: 10_000 }, async () => {});"],
    ['tests/integration/vite-config.test.ts', '    }, 30_000);'],
    ['tests/perf/budget.test.ts', '}, 300_000);'],
    [
      'tests/chaos/browsers.spec.ts',
      'const AGREE_MS = 90_000;\nawait expect(green).toBeVisible({ timeout: AGREE_MS });',
    ],
    ['tests/e2e/x.spec.ts', 'const LONG_MS =\n  240_000;\ntest.setTimeout(LONG_MS);'],
    // ADR 217's amendment: a bound on a line of its own, as the formatter splits a long test; a helper's exported bound
    ['packages/core/src/x.test.ts', "it('slow', async () => {\n  await run();\n},\n30_000,\n);"],
    [
      'packages/core/src/x.test.ts',
      "const SLOW_MS = 30_000;\nit('slow', async () => {\n  await run();\n},\nSLOW_MS,\n);",
    ],
    ['packages/core/src/testing.ts', 'export const MANY_WRITES_MS = 30_000;'],
    ['apps/app/src/state/testing.ts', 'export const SETTLE_MS = 2_000;'],
    ['apps/agent/src/lock.test.ts', "it('waits', () => {\n  take();\n},\n3 * LOCK_WAIT_MS + 5_000,\n);"],
    ['tests/sync/agent-join.test.ts', 'expect(await joinAccount(asked, options(REPLICA_TEST_MS / 2))).toEqual({'],
  ])('catches %s: %s', (file, line) => {
    expect(scanFile(file, line, signature('test-timeout-literal')).hits).not.toEqual([]);
  });
  it('lets a name through when it is stretched where this file defines it, or defined in another module', () => {
    const sig = signature('test-timeout-literal');
    for (const text of [
      'const AGREE_MS = hangMs(90_000);\nawait expect(green).toBeVisible({ timeout: AGREE_MS });',
      'const SETTLE_MS =\n  scaledTimeout(30_000);\nawait settled({ timeout: SETTLE_MS });',
      "import { START_OVER_MS } from './support/timing';\nawait expect(tree).toBeFocused({ timeout: START_OVER_MS });",
      "import { MANY_WRITES_MS } from './testing';\nit('slow', async () => {\n  await run();\n},\nMANY_WRITES_MS,\n);",
      "const SLOW_MS = scaledTimeout(30_000);\nit('slow', async () => {\n  await run();\n},\nSLOW_MS,\n);",
    ])
      expect(scanFile('tests/chaos/browsers.spec.ts', text, sig).hits, text).toEqual([]);
    for (const text of [
      'export const MANY_WRITES_MS = scaledTimeout(30_000);',
      'await opened.whenCaughtUp(replicaTimeoutMs() / 2);',
      "it('waits', () => {\n  take();\n},\nscaledTimeout(3 * LOCK_WAIT_MS + 5_000),\n);",
      'export const FIXTURE_TODAY = 20;',
      'const rows = [\n  {},\n  3,\n];',
      'expect(sum(\n  1,\n  2,\n)).toBe(3);',
    ])
      expect(scanFile('packages/core/src/testing.ts', text, sig).hits, text).toEqual([]);
  });
  it('lets a bound through its owner, a named promptness bound, and the owner itself through', () => {
    const sig = signature('test-timeout-literal');
    for (const line of [
      'await expect(x).toBeVisible(within(30_000));',
      'test.setTimeout(hangMs(240_000));',
      '  }, scaledTimeout(30_000));',
      '  }, [a, b]);',
      '{ timeout: scaledTimeout(LONG ? 300_000 : 60_000) },',
      'await expect(row).toHaveCount(0, { timeout: LINGER / 2 });',
      'await expect(row).toHaveCount(0, { timeout: pastCountdown(WATCHED) });',
    ])
      expect(scanFile('tests/e2e/x.spec.ts', line, sig).hits, line).toEqual([]);
    expect(signaturesFor('tests/e2e/support/timing.ts', sig)).toEqual([]);
  });
});

describe('tsx-child-unbounded: a test starting a child that runs tsx, with no load-scaled bound', () => {
  const sig = signature('tsx-child-unbounded');
  const file = 'scripts/x/cli.test.ts';
  it.each([
    "const r = spawnSync(join(REPO_ROOT, 'node_modules/.bin/tsx'), [CLI, 'status']);",
    "const tsx = join(import.meta.dirname, '../../node_modules/.bin/tsx');",
    "const served = await serveProcess(join('node_modules', '.bin', 'tsx'), [entry]);",
    "const child = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script]);",
    "const child = spawn(process.execPath, [\n  '--import',\n  'tsx',\n  '-e',\n  script,\n]);",
    "args: ['--import', 'tsx', '--input-type=module', '-e', script],",
    'execSync(`node --import tsx -e ${JSON.stringify(script)}`);',
    "spawnSync(process.execPath, ['--import=tsx', 'x.ts']);",
    "const r = spawnSync('npx', ['tsx', 'scripts/check-browsers.ts', REPO_ROOT, 'chromium']);",
    "execSync('npx tsx scripts/x.ts');",
    "const r = spawnSync('tsx', ['scripts/x.ts']);",
    "const transport = new StdioClientTransport({ command: 'tsx', args: [entry] });",
  ])('catches %s', (text) => {
    expect(scanFile(file, text, sig).hits).not.toEqual([]);
    expect(scanFile('packages/storage/src/x.test.ts', text, sig).hits).not.toEqual([]);
  });
  it('lets through a plain Node child, a file with a load-scaled bound, and tsx named only in a comment or a string', () => {
    for (const text of [
      "const r = spawnSync(process.execPath, ['-e', 'process.exit(3)']);",
      "const child = spawn('node', ['-e', 'setInterval(() => {}, 1000)']);",
      "spawnSync('node', [join(REPO_ROOT, 'scripts/review/guard-hook.mjs')]);",
      "const r = spawnSync('npx', ['tsx', 'scripts/x.ts']);\n  }, replicaTimeoutMs());",
      "describe('x', { timeout: replicaTimeoutMs() }, () => {\n  spawnSync(join(REPO_ROOT, 'node_modules/.bin/tsx'), [s]);",
      "const SPAWNS = { timeout: scaledTimeout(30_000) };\nargs: ['--import', 'tsx', '-e', script],",
      "it('x', async () => void spawn(process.execPath, ['--import', 'tsx', s]), hangBoundMs(10_000));",
      "spawn(process.execPath, ['-e', s]); // not node_modules/.bin/tsx, nor '--import', 'tsx'",
      "expect(() => scriptSteps('npm run lint && tsx scripts/x.ts')).toThrow(/tsx scripts\\/x.ts/);",
      "for (const cache of ['tsx-501', 'node-compile-cache']) mkdirSync(join(dir, cache));",
      "expect(scripts['arch:check']).toBe('tsx scripts/arch/check.ts');",
    ])
      expect(scanFile(file, text, sig).hits, text).toEqual([]);
    // a bound named only in a comment is none
    expect(scanFile(file, "spawnSync('npx', ['tsx', s]); // replicaTimeoutMs()", sig).hits).not.toEqual([]);
  });
  it('lets through a file every project running it bounds by replicaTimeoutMs (the sync project), read from vitest.config.ts', () => {
    expect(signaturesFor('tests/sync/agent-serve.test.ts', sig)).toEqual([]);
    expect(signaturesFor('tests/sync/agent-package.test.ts', sig)).toEqual([]);
    // the Evolu project's files run in the unit project too, at its default
    expect(signaturesFor('packages/core/src/commands/erase.test.ts', sig)).not.toEqual([]);
    expect(signaturesFor('scripts/review/guard-hook.test.ts', sig)).not.toEqual([]);
  });
});

describe('declare-class-in-source: a class declared in a source a test runner transforms', () => {
  it.each([
    'declare class ChangedBrand {',
    'export declare class ChangedBrand {',
    'export declare abstract class Shape {',
    '  declare class Nested {',
  ])('catches %s', (line) => {
    expect(scanFile('packages/core/src/x.ts', line, signature('declare-class-in-source')).hits).not.toEqual([]);
    expect(scanFile('packages/core/src/x.test.ts', line, signature('declare-class-in-source')).hits).not.toEqual([]);
  });
  it('lets through a declared constant, module or global, a type import, and the brand’s own .d.ts', () => {
    const sig = signature('declare-class-in-source');
    for (const line of [
      'declare const FAILURE_KIND: unique symbol;',
      "declare module '*.vue' {",
      'declare global {',
      "import type { ChangedBrand } from './changed-brand';",
      'class Plain {',
    ])
      expect(scanFile('packages/core/src/x.ts', line, sig).hits, line).toEqual([]);
    expect(scanFile('packages/core/src/changed-brand.d.ts', 'export declare class ChangedBrand {', sig).hits).toEqual(
      [],
    );
  });
});

describe('page-wait-by-hand: a promise around a timer, in the forms the product wrote', () => {
  it.each([
    ['apps/app/src/reload.ts', '  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),'],
    ['apps/app/src/x.ts', 'const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));'],
    [
      'apps/app/src/resume-probe.ts',
      'pageTimer: () => new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 0)),',
    ],
    ['packages/ui/src/logic/x.ts', 'await new Promise((next) => setTimeout(next, 0));'],
  ])('catches %s: %s', (file, line) => {
    expect(scanFile(file, line, signature('page-wait-by-hand')).hits).not.toEqual([]);
  });
  it('lets the owner, its callers, a timer raced with an answer, and test code through', () => {
    const sig = signature('page-wait-by-hand');
    for (const line of [
      'pageTimer: () => windowWait(0).then(() => undefined),',
      '  wait: windowWait,',
      'await new Promise<void>((done) => {\n  const timer = setTimeout(done, waitMs);',
    ])
      expect(scanFile('apps/app/src/x.ts', line, sig).hits, line).toEqual([]);
    expect(signaturesFor('packages/ui/src/logic/timing.ts', sig)).toEqual([]);
    expect(signaturesFor('apps/app/src/state/keeping.test.ts', sig)).toEqual([]);
  });
});

describe('slow-machine-stretch: a slow machine asked about outside its owners, in configs, scripts and tests', () => {
  it.each([
    ['playwright.config.ts', 'const slow = slowMachine();'],
    ['vitest.config.ts', '    testTimeout: slowMachine() ? replicaTimeoutMs() : scaledTimeout(5_000),'],
    ['tests/e2e/support/timing.ts', 'export const scaledMs = (ms: number) => (slowMachine() ? ms * 5 : ms);'],
    ['tests/sync/x.test.ts', "const slow = process.env['E2E_SLOW_MACHINE'] === '1';"],
    ['scripts/x.ts', 'if (env[SLOW_ENV]) stretch = 3;'],
  ])('catches %s: %s', (file, line) => {
    expect(scanFile(file, line, signature('slow-machine-stretch')).hits).not.toEqual([]);
  });
  it('lets the owners, their tests, and a comment naming the variable through', () => {
    const sig = signature('slow-machine-stretch');
    expect(
      scanFile('playwright.config.ts', '// E2E_SLOW_MACHINE=1 (set on the VPS) is for a slower machine', sig).hits,
    ).toEqual([]);
    for (const file of [
      'scripts/lib/load-limits.ts',
      'tests/e2e/support/server.ts',
      'tests/integration/e2e-server.test.ts',
    ])
      expect(signaturesFor(file, sig), file).toEqual([]);
  });
});

describe('capitalised-by-hand: every form of capitalising a first letter, in source, configs and tests', () => {
  it.each([
    ['packages/ui/src/logic/quick-entry.ts', 'const c = s.charAt(0).toUpperCase() + s.slice(1);'],
    ['packages/ui/histoire.config.ts', 'title: id[0]!.toUpperCase() + id.slice(1),'],
    ['packages/ui/src/logic/editor.test.ts', 'name: `${p.key[0]?.toUpperCase()}${p.key.slice(1)}`,'],
    ['apps/app/src/state/x.ts', 'const c = s[0].toUpperCase() + s.slice(1);'],
    ['scripts/lib/x.ts', 'const c = s.slice(0, 1).toUpperCase() + s.slice(1);'],
  ])('catches %s: %s', (file, line) => {
    expect(scanFile(file, line, signature('capitalised-by-hand')).hits).not.toEqual([]);
  });
  it('lets its owner and a call of it through', () => {
    const sig = signature('capitalised-by-hand');
    expect(scanFile('packages/core/src/plural.ts', 'text.charAt(0).toUpperCase() + text.slice(1)', sig).hits).toEqual(
      [],
    );
    expect(scanFile('packages/ui/histoire.config.ts', 'title: sentence(id),', sig).hits).toEqual([]);
  });
});

describe('is-tauri-outside-platform: every form of asking for the shell (R-443, review F2 of be4d865)', () => {
  it.each([
    "const tauri = '__TAURI_INTERNALS__' in window;",
    "import { isTauri } from '@tauri-apps/api/core';",
    'if (isTauri()) keep();',
  ])('catches %s', (line) => {
    expect(scanFile('apps/app/src/storage.ts', line, signature('is-tauri-outside-platform')).hits).not.toEqual([]);
  });
  it('lets the host through, and a reading in platform.ts and host.ts', () => {
    expect(
      scanFile(
        'apps/app/src/storage.ts',
        'const phrases = devicePhrases(host, origin);',
        signature('is-tauri-outside-platform'),
      ).hits,
    ).toEqual([]);
    for (const file of ['apps/app/src/platform.ts', 'apps/app/src/host.ts'])
      expect(
        scanFile(file, 'const offers = isTauri ? ask() : null;', signature('is-tauri-outside-platform')).hits,
        file,
      ).toEqual([]);
  });
});

describe('every ownership signature catches one form and lets its nearest legitimate form through (R-164, lesson 8)', () => {
  it('has a row for every signature, and every row names one', () => {
    expect(Object.keys(CASES).sort()).toEqual(SIGNATURES.map((s) => s.id).sort());
  });

  it.each(rows)('$id: the row’s file is one the signature reads', ({ id, file }) => {
    expect(signaturesFor(file, signature(id)), file).toHaveLength(1);
  });

  it.each(rows)('$id: catches its form and lets the legitimate one through', ({ id, file, caught, passed }) => {
    expect(scanFile(file, caught, signature(id)).hits, caught).not.toEqual([]);
    expect(scanFile(file, passed, signature(id)).hits, passed).toEqual([]);
  });
  it.each(rows)(
    '$id: a form it catches, written in a comment, is no hit (but for a rule about comments)',
    ({ id, file, caught }) => {
      if (signature(id)[0]?.readsComments) return; // its own cases are the comments it reads
      const commented = caught
        .split('\n')
        .map((line) =>
          file.endsWith('.css') ? `/* ${line} */` : file.endsWith('.vue') ? `<!-- ${line} -->` : `// ${line}`,
        )
        .join('\n');
      expect(scanFile(file, commented, signature(id)).hits, commented).toEqual([]);
    },
  );
  it('title-size-by-hand: the size set on the root in a story, a component or a test, any quote; not a read of it, nor the owner', () => {
    const hits = (file: string, line: string) => scanFile(file, line, signature('title-size-by-hand')).hits.length;
    for (const [file, line] of [
      [
        'packages/ui/src/stories/TaskList.story.vue',
        "  document.documentElement.style.setProperty('--title-size', '24');",
      ],
      ['apps/app/src/App.vue', '  root.style.setProperty("--title-size", String(size));'],
      ['tests/e2e/settings.spec.ts', '  el.style.setProperty(`--title-size`, `${n}`)'],
    ] as const)
      expect(hits(file, line), line).toBe(1);
    for (const [file, line] of [
      ['tests/e2e/settings.spec.ts', "  getComputedStyle(document.documentElement).getPropertyValue('--title-size')"],
      [
        'packages/ui/src/logic/text-size.ts',
        "  setTextSize: (size) => doc.documentElement.style.setProperty('--title-size', String(size)),",
      ],
      ['packages/ui/src/stories/ViewHeader.story.vue', '  largestText();'],
    ] as const)
      expect(hits(file, line), line).toBe(0);
  });
  it('user-select-by-hand: a stylesheet’s rule and a component’s, `none` and `text`, alone or beside its prefix; not the prefixed line, nor a class (review F1 of 13c2b37, lesson 8)', () => {
    const hits = (file: string, line: string) => scanFile(file, line, signature('user-select-by-hand')).hits.length;
    for (const [file, line] of [
      ['packages/ui/src/styles/app.css', '  user-select: none;'],
      ['packages/ui/src/components/Foo.vue', '  user-select: text;'],
      ['packages/ui/src/components/Foo.vue', 'user-select:none'],
    ] as const)
      expect(hits(file, line), line).toBe(1);
    for (const line of [
      '  -webkit-user-select: none;',
      '  -webkit-user-select: text;',
      '<span class="n no-select">',
      '  user-select: all;',
    ])
      expect(hits('packages/ui/src/styles/app.css', line), line).toBe(0);
  });

  it("literal-display-name: also a template's text on a line of its own, and a tag's text; never in a comment (review F1 of 6257803, lesson 8)", () => {
    const check = (file: string, line: string) => scanFile(file, line, signature('literal-display-name')).hits;
    for (const caught of [
      '  Welcome to Cinnabar',
      '  Cinnabar keeps your data',
      '  Cinnabar.',
      '  {{ count }} tasks in Cinnabar',
      '  Sync (Cinnabar) keeps',
      '<span>About Cinnabar</span>',
      '      keeps outside Cinnabar’s encryption.`,',
      "{{ 'Cinnabar' }}",
    ])
      expect(check('packages/ui/src/components/About.vue', caught), caught).not.toEqual([]);
    const inScript = (code: string) => `<script setup lang="ts">\n${code}\n</script>`; // a comment where one is written
    for (const passed of [
      inScript("  // [UI-106] Settings → Notifications' link when macOS has notifications off for Cinnabar."),
      inScript('/**\n * which Cinnabar keeps\n */'),
      '<!-- Cinnabar -->',
      'const name = APP_DISPLAY_NAME;',
      "import { x } from '@cinnabar/core';",
    ])
      expect(check('packages/ui/src/components/About.vue', passed), passed).toEqual([]);
  });

  it('recurrence-null-check: also the comparison written the other way round (review F4 of 31c16d8)', () => {
    const caught = 'if (null === row.recurrence) return;';
    expect(
      scanFile('packages/core/src/operations/tasks.ts', caught, signature('recurrence-null-check')).hits,
      caught,
    ).not.toEqual([]);
    expect(
      scanFile(
        'packages/core/src/operations/tasks.ts',
        'if (!hasRepeat(row.recurrence)) return;',
        signature('recurrence-null-check'),
      ).hits,
    ).toEqual([]);
  });

  it('hand-written-recurrence: also the object a stored repeat is made from, in a test file (R-427, lesson 8)', () => {
    const caught = "const recurrence = JSON.stringify({ v: 1, rule: 'FREQ=DAILY', from: 'schedule', anchor: 'do' });";
    expect(
      scanFile('packages/ui/src/logic/format.test.ts', caught, signature('hand-written-recurrence')).hits,
      caught,
    ).not.toEqual([]);
    expect(
      scanFile(
        'packages/ui/src/logic/format.test.ts',
        "const recurrence = recurrenceText('FREQ=DAILY', 'schedule', 'do');",
        signature('hand-written-recurrence'),
      ).hits,
    ).toEqual([]);
  });

  it('date-group-write: also an instant made by hand, as a date property’s timed value would be ([PROP-27])', () => {
    const caught = 'const v = { date, time, zone, at: zonedInstant(date, time, zone) };';
    expect(scanFile('packages/core/src/tasks.ts', caught, signature('date-group-write')).hits, caught).not.toEqual([]);
    expect(
      scanFile('packages/core/src/tasks.ts', 'const v = dateValue(date, time, zone);', signature('date-group-write'))
        .hits,
    ).toEqual([]);
  });
  it('date-group-write: R-473: the columns from the catalogue, by name or computed from a group; reads, comparisons and types pass', () => {
    const caught = [
      "await tx.update('task', id, { deadline_zone: z });",
      "const row = { 'due_at': at };",
      'out[g.zone] = zone;',
      'out[ g.at ] = null;',
      'const row = { id, [g.at]: at };',
      'const row = { [group.zone]: z };',
      '    [g.at]: at,',
      'out[at] = x;',
      'out[zone] = z;',
      "row['due_at'] = x;",
    ];
    const passed = [
      'const zone = row[g.zone];',
      'if (row[g.at] === null) return;',
      'const v = ok ? row[g.at] : null;',
      'const v = ok ? row[at] : null;',
      'const [zone, at] = [row[g.zone], row[g.at]];',
      "if (row['due_at'] === null) return;",
      'type R = { due_at: string | null };',
      'const at = t.due_at;',
      'const x = ok ? t.due_at : null;',
      "sql: 'SELECT due_at FROM task'",
    ];
    for (const line of caught)
      expect(scanFile('packages/core/src/tasks.ts', line, signature('date-group-write')).hits, line).not.toEqual([]);
    for (const line of passed)
      expect(scanFile('packages/core/src/tasks.ts', line, signature('date-group-write')).hits, line).toEqual([]);
  });
});
