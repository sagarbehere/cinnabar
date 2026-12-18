import type { ArgsOf, ArgsThen, CommandId } from './args';
import { beforeEach, describe, expect, it } from 'vitest';
import { CoreError } from '../context';
import { getTask, propertyByKey } from '../query';
import { SCHEMA } from '@cinnabar/storage';
import {
  addMockProperties,
  childTitles,
  commandContext,
  liveTasks,
  optionId,
  propertyDef,
  taskByTitle,
  testCore,
  type TestCore,
  writtenElsewhere,
  runOp,
  propertyIdOf,
  storedRows,
  readTask,
  seedThenRepair,
} from '../testing';
import { asPropKey, parseFilter, type Filter } from '@cinnabar/filter';
import { parseQuickEntry } from '../quick-entry';
import { seedNewAccount, getView, loadSidebarGroups, loadViews, viewNeedsRepair, type View } from '../views';
import { viewBranch } from '../view-branch';
import { builtinViewId } from '../ids';
import { exportData } from '../export';
import { inTx } from '../tx';
import { listTrash } from '../trash';
import { createDefaultRegistry } from './defaults';
import { DATE_FIELD_COMMANDS, moveToTargets } from './tasks';
import { CommandRegistry, commandTitle, formatKeys, offeredOf, shownOf, type CommandContext } from './registry';
import { UndoStack } from './undo';
import { createView, pinTaskAsView, resetView } from '../operations/views';
import { NOTHING_LOADED, propertyForP } from '../property-for-p';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { createProperty } from '../operations/properties';
import { asChanged } from '../changed';

const byTitle = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  String(a.title).localeCompare(String(b.title));

let t: TestCore;
let ctx: CommandContext;
/** A property for `P` (ADR 108): the test core starts with none, as a new install does. */
const forP = { properties: [propertyDef('priority', 'Priority', 'select', ['P1', 'P2'])], pBinding: undefined };
const registry = createDefaultRegistry();
let uiCalls: string[];

beforeEach(async () => {
  t = await testCore();
  await seedNewAccount(t.ctx);
  ({ ctx, calls: uiCalls } = commandContext(t));
});

const run = <K extends CommandId>(id: K, ...[args, over = {}]: ArgsThen<K, Partial<CommandContext>>) =>
  registry.run(id, { ...ctx, ...over }, ...([args] as ArgsOf<K>)); // `args` is typed by `ArgsThen`
const title = async (id: string) => (await getTask(t.ctx, await t.schema(), id))?.title;
const view = (key: string) => getView(t.ctx, builtinViewId(t.ctx, key));

// The seed keymap from docs/spec/commands.md, in the registry's notation.
const KEYMAP: [string, string[]][] = [
  ['palette.open', ['Mod+K']],
  ['task.new', ['Mod+N']],
  ['task.newBelow', ['N']],
  ['task.delete', ['Backspace', 'Delete']],
  ['selection.all', ['Mod+A']],
  ['task.newSubtask', ['Shift+N']],
  ['selection.down', ['ArrowDown', 'J']],
  ['selection.up', ['ArrowUp', 'K']],
  ['selection.extendDown', ['Shift+ArrowDown']],
  ['selection.extendUp', ['Shift+ArrowUp']],
  ['task.rename', ['Enter']],
  ['detail.open', ['Space', 'Mod+ArrowDown']],
  ['detail.close', ['Escape']],
  ['task.indent', ['Mod+]', 'Tab']],
  ['task.outdent', ['Mod+[', 'Shift+Tab']],
  ['task.moveUp', ['Alt+ArrowUp']],
  ['task.moveDown', ['Alt+ArrowDown']],
  ['tree.expand', ['ArrowRight']],
  ['tree.collapse', ['ArrowLeft']],
  ['task.toggleComplete', ['X', 'Mod+.']],
  ['task.moveTo', ['M']],
  ['view.quickFilter', ['F']],
  ['task.setDoDate', ['D']],
  ['task.setDueDate', ['Shift+D']],
  ['task.setDeadline', ['Shift+L']],
  ['task.setTags', ['#']],
  ['task.setRepeat', ['R']],
  ['task.setPriority', ['P']],
  ['task.setProperty', ['.']],
  ['view.editFilter', ['/']],
  ...Array.from({ length: 9 }, (_, i) => [`view.jump.${i + 1}`, [`Mod+${i + 1}`]] as [string, string[]]),
  ['edit.undo', ['Mod+Z']],
  ['edit.redo', ['Shift+Mod+Z']],
  ['task.markProcessed', ['E']],
  ['help.shortcuts', ['?']],
  ['trash.restore', ['R']],
  ['trash.purge', ['Backspace', 'Delete']],
];

describe('registry', () => {
  it('[CMD-01] every keymap action is a registered command, and the palette is built from the registry', () => {
    for (const [id] of KEYMAP) expect(registry.get(id), id).toBeDefined();
    const everything = {
      ...ctx,
      selection: ['x'],
      view: { sort: { kind: 'manual' } } as View,
      trash: { selected: 'x' },
      loaded: forP,
    };
    expect(registry.available(everything).map((c) => c.id)).toEqual(
      expect.arrayContaining(
        KEYMAP.map(([id]) => id).filter((id) => id !== 'edit.undo' && id !== 'edit.redo' && id !== 'task.setRepeat'),
      ),
    ); // R is Restore while the Trash is open ([CMD-58])
    expect(registry.get('task.delete')).toBeDefined(); // actions without a default key are still commands
  });

  it('[CMD-03] a command is offered and runnable only when its when() is true', async () => {
    expect(registry.available(ctx).map((c) => c.id)).not.toContain('task.indent'); // nothing selected
    await expect(run('task.indent')).rejects.toThrow('“Indent” isn’t available right now.');
    expect(registry.available({ ...ctx, selection: ['a'] }).map((c) => c.id)).toContain('task.indent');
  });

  it('[CMD-04] registering a duplicate id fails', () => {
    const r = new CommandRegistry();
    r.register({ id: 'help.open', title: 'X', run: async () => {} });
    expect(() => r.register({ id: 'help.open', title: 'X again', run: async () => {} })).toThrow(
      'A command with id "help.open" is already registered.',
    );
  });

  it('[CMD-07] the default keymap binds the spec’s keys; Ctrl replaces ⌘ off macOS', () => {
    for (const [id, keys] of KEYMAP)
      expect(
        registry.get(id)!.keys!.map((k) => k.keys),
        id,
      ).toEqual(keys);
    expect(formatKeys('Mod+K', 'mac')).toBe('⌘K');
    expect(formatKeys('Mod+K', 'other')).toBe('Ctrl+K');
    expect(formatKeys('Shift+Mod+Z', 'mac')).toBe('⇧⌘Z');
    expect(formatKeys('Shift+Mod+Z', 'other')).toBe('Shift+Ctrl+Z');
    expect(formatKeys('Alt+ArrowUp', 'mac')).toBe('⌥↑');
    expect(formatKeys('Mod+.', 'mac')).toBe('⌘.');
  });

  it('[UI-61] a command’s key as shown is its first binding on the platform; none for a command without keys', () => {
    expect(registry.keyOf('edit.redo', 'mac')).toBe('⇧⌘Z');
    expect(registry.keyOf('edit.redo', 'other')).toBe('Shift+Ctrl+Z');
    expect(registry.keyOf('detail.open', 'mac')).toBe('Space'); // the first of its two bindings, not ⌘↓
    expect(registry.keyOf('task.pinAsView', 'mac')).toBeUndefined();
    expect(registry.keyOf('no.such.command', 'mac')).toBeUndefined();
  });

  it('[CMD-07] Enter is ⏎ on macOS and Enter elsewhere; Backspace and Esc are named off macOS (ADR 102, P3)', () => {
    expect(formatKeys('Enter', 'mac')).toBe('⏎');
    expect(formatKeys('Shift+Enter', 'mac')).toBe('⇧⏎');
    expect(formatKeys('Mod+Enter', 'mac')).toBe('⌘⏎');
    expect(formatKeys('Enter', 'other')).toBe('Enter');
    expect(formatKeys('Shift+Enter', 'other')).toBe('Shift+Enter');
    expect(formatKeys('Mod+Enter', 'other')).toBe('Ctrl+Enter');
    expect(formatKeys('Backspace', 'mac')).toBe('⌫');
    expect(formatKeys('Backspace', 'other')).toBe('Backspace');
    expect(formatKeys('Escape', 'mac')).toBe('Esc');
    expect(formatKeys('Escape', 'other')).toBe('Esc');
  });

  it('[CMD-12] Tab indents only when no text field is being edited; ⌘] always does', () => {
    const selected = { ...ctx, selection: ['a'] };
    expect(registry.commandForKeys('Tab', selected)?.id).toBe('task.indent');
    expect(registry.commandForKeys('Tab', { ...selected, editing: true })).toBeUndefined();
    expect(registry.commandForKeys('Mod+]', { ...selected, editing: true })?.id).toBe('task.indent');
    expect(registry.commandForKeys('Shift+Tab', { ...selected, editing: true })).toBeUndefined();
  });

  it('[CMD-51] [UI-74] ↑ ↓ J K move only where the screen shows a list; a key resolves only among the commands its screen takes', () => {
    expect(registry.commandForKeys('ArrowDown', ctx)?.id).toBe('selection.down');
    expect(registry.commandForKeys('J', { ...ctx, list: false })).toBeUndefined();
    expect(registry.commandForKeys('ArrowUp', { ...ctx, list: false })).toBeUndefined();
    const goes = (c: { screen?: string }) => c.screen === 'goes';
    expect(registry.commandForKeys('Mod+1', ctx, goes)?.id).toBe('view.jump.1');
    expect(registry.commandForKeys('Mod+K', ctx, goes)).toBeUndefined();
    expect([registry.isBound('Mod+K'), registry.isBound('Mod+K', goes), registry.isBound('Mod+,', goes)]).toEqual([
      true,
      false,
      true,
    ]);
  });

  it('[CMD-31] the palette lists only commands that run as they are: no argument-taking ones, navigation keys or view jumps', async () => {
    const listed = (over: Partial<CommandContext>) => registry.forPalette({ ...ctx, ...over }).map((c) => c.id);
    const empty = listed({});
    expect(empty).toEqual(
      expect.arrayContaining(['task.new', 'settings.open', 'view.new', 'data.export', 'help.shortcuts']),
    );
    for (const id of [
      'palette.open',
      'view.jump.1',
      'view.jump.9',
      'selection.down',
      'selection.extendUp',
      'detail.close',
      'settings.setInherited',
      'settings.setWeekStart',
      'view.save',
      'task.dropOnTask',
      'task.dropOnGroup',
      'property.create',
      'property.delete',
      'data.import',
    ])
      expect(empty, id).not.toContain(id);
    expect(listed({ selection: ['a'] })).not.toContain('tree.expand');
    // What it lists in any context comes from `paletteCommands`, which holds no command it never lists (ADR 186's sweep reads it).
    const all = registry.paletteCommands().map((c) => c.id);
    for (const over of [{}, { selection: ['a'] }]) for (const id of listed(over)) expect(all, id).toContain(id);
    for (const id of ['palette.open', 'view.jump.1', 'settings.setWeekStart', 'data.import'])
      expect(all, id).not.toContain(id);

    // Every listed command runs with no arguments, in every context the palette can be opened in.
    const a = await t.task({ title: 'a' });
    const today = await view('today');
    const contexts: Partial<CommandContext>[] = [{}, { view: today }, { view: today, selection: [a] }];
    for (const over of contexts) {
      for (const id of listed(over)) {
        // Its own core, never the file's `t`: a run that outlasts its timeout goes on, and would swap the next tests' core (the full run of 060d1d5).
        const own = await testCore();
        await seedNewAccount(own.ctx);
        const fresh = commandContext(own).ctx;
        const task = await own.task({ title: 'a' });
        const v = await getView(own.ctx, builtinViewId(own.ctx, 'today'));
        // A refusal the app shows as a toast (CoreError, e.g. "no task above to indent under") is fine; a crash isn't.
        const error = await registry
          .run(
            id,
            { ...fresh, ...(over.view ? { view: v } : {}), ...(over.selection ? { selection: [task] } : {}) },
            undefined,
          )
          .then(
            () => undefined,
            (e: unknown) => e,
          );
        if (error !== undefined) expect(error, id).toBeInstanceOf(CoreError);
      }
    }
  });

  it('UI-only commands delegate to the UI', async () => {
    await run('palette.open');
    await run('selection.down');
    await run('task.setDoDate', undefined, { selection: ['a'] });
    expect(uiCalls).toEqual(['palette', 'select 1 false', 'picker do_date']);
  });

  it('[CMD-48] Rename this device opens its field from the palette, and names the device with a name', async () => {
    expect(registry.forPalette(ctx).map((c) => c.id)).toContain('settings.renameDevice');
    await run('settings.renameDevice');
    await run('settings.renameDevice', { label: 'Studio' });
    expect(uiCalls).toEqual(['settings general device-name', 'device Studio']);
  });

  it('[CMD-49] Change theme opens the Theme picker from the palette, and sets the theme with a choice, with no undo step', async () => {
    expect(registry.forPalette(ctx).find((c) => c.id === 'settings.setTheme')).toMatchObject({
      title: 'Change theme…',
    });
    expect(registry.get('settings.setTheme')?.keys).toBeUndefined();
    await run('settings.setTheme');
    await run('settings.setTheme', { theme: 'dark' });
    expect(uiCalls).toEqual(['picker theme', 'theme dark']);
    expect(ctx.undo.canUndo).toBe(false);
  });

  it('[CMD-54] Text size… opens the panel from the palette, with no key; with a size it keeps it, and with none it forgets the choice', async () => {
    expect(registry.forPalette(ctx).find((c) => c.id === 'settings.textSize')).toMatchObject({ title: 'Text size…' });
    expect(registry.get('settings.textSize')?.keys).toBeUndefined();
    await run('settings.textSize');
    await run('settings.textSize', { size: 21 });
    await run('settings.textSize', { size: null });
    expect(uiCalls).toEqual(['text size panel', 'text size 21', 'text size null']);
    expect(ctx.undo.canUndo).toBe(false);
  });

  it('[CMD-54] [UI-94] a size outside the range, or between pixels, is kept as the command decides it: the nearest end, the nearest pixel (R-269)', async () => {
    await run('settings.textSize', { size: 30 });
    await run('settings.textSize', { size: 14.4 });
    await run('settings.textSize', { size: 2 });
    await run('settings.textSize', { size: 20.6 });
    expect(uiCalls).toEqual(['text size 24', 'text size 14', 'text size 14', 'text size 21']);
  });

  it('[CMD-54] Larger text and Smaller text change this device’s size by 1px, in the palette with no key, and do nothing at the range’s ends', async () => {
    for (const id of ['settings.largerText', 'settings.smallerText']) {
      expect(registry.forPalette(ctx).map((c) => c.id)).toContain(id);
      expect(registry.get(id)?.keys).toBeUndefined(); // ⌘+ and ⌘− stay the browser's zoom
    }
    await run('settings.largerText');
    await run('settings.smallerText');
    await run('settings.smallerText');
    expect(uiCalls).toEqual(['text size 18', 'text size 17', 'text size 16']);
    expect(ctx.undo.canUndo).toBe(false);
  });

  it('[CMD-54] at 24px Larger text keeps it, and at 14px Smaller text does', async () => {
    for (const [size, id] of [
      [24, 'settings.largerText'],
      [14, 'settings.smallerText'],
    ] as const) {
      await registry.run(id, { ...ctx, device: { ...ctx.device!, textSize: () => size } }, undefined);
    }
    expect(uiCalls).toEqual([]);
  });

  it('[CMD-49] R-143: a device’s own effect needs the device’s actions, the UI alone isn’t enough (the agent has neither)', async () => {
    const { device: _, ...uiOnly } = ctx;
    await expect(registry.run('settings.setTheme', uiOnly, { theme: 'dark' })).rejects.toThrow(
      'needs the app on a device',
    );
    await registry.run('settings.setTheme', uiOnly, undefined); // the picker is the UI's
    expect(uiCalls).toEqual(['picker theme']);
  });

  it('[CMD-07] ADR 055: `/` opens the editor on the text of the view its target pinned, as Edit view… does (R-152)', async () => {
    await run('view.editFilter', undefined, { view: { id: 'pinned' } as View });
    expect(uiCalls).toEqual(['editor pinned text']);
  });

  it('[CMD-50] Close side pane is offered only while a pane is open, has no key, and closes only the pane', async () => {
    expect(registry.forPalette(ctx).map((c) => c.id)).not.toContain('pane.close');
    expect(registry.forPalette({ ...ctx, pane: true }).find((c) => c.id === 'pane.close')).toMatchObject({
      title: 'Close side pane',
    });
    expect(registry.get('pane.close')?.keys).toBeUndefined();
    await run('pane.close', undefined, { pane: true });
    expect(uiCalls).toEqual(['pane']);
  });
});

describe('complete and reopen', () => {
  it('[CMD-33] the toast names what was completed or reopened', async () => {
    const events: unknown[] = [];
    const trip = await t.task({ title: 'Plan trip' });
    await t.task({ title: 'Book flights', parentId: trip });
    await t.task({ title: 'Pack', parentId: trip });
    const a = await t.task({ title: 'A' });
    const b = await t.task({ title: 'B' });
    events.push(...(await run('task.toggleComplete', { subtasks: 'all' }, { selection: [trip] })));
    events.push(...(await run('task.toggleComplete', undefined, { selection: [trip] })));
    events.push(...(await run('task.toggleComplete', undefined, { selection: [a, b] })));
    events.push(...(await run('task.toggleComplete', undefined, { selection: [a, b] })));
    events.push(...(await run('task.toggleComplete', { subtasks: 'only-this' }, { selection: [trip] })));
    expect(events.map((e) => (e as { label: string }).label)).toEqual([
      'Completed “Plan trip” and 2 subtasks',
      'Reopened “Plan trip”',
      'Completed 2 tasks',
      'Reopened 2 tasks',
      'Completed “Plan trip”',
    ]);
  });
});

describe('renaming onto a key views still use (ADR 069)', () => {
  it('[CMD-44] a row edit that leaves the title alone keeps a title changed on another device, and its undo step is named for the task (ADR 126)', async () => {
    const x = await t.task({ title: 'Plan trip' });
    await writtenElsewhere(t, 'task', x, { title: 'Plan the trip' });
    const events = await run('task.rename', asChanged({ values: { tags: [], do_date: '2026-10-05', props: {} } }), {
      selection: [x],
    });
    expect(await readTask(t, x)).toMatchObject({ title: 'Plan the trip', do_date: '2026-10-05' });
    expect(JSON.stringify(events)).toContain('Plan the trip');
  });

  it('[DATA-39] with two live properties sharing a key until the repair runs, Delete by id removes the one named, not the other (ADR 125)', async () => {
    await runOp(t, createProperty, { key: 'zone', name: 'Zone', type: 'text' });
    await runOp(t, createProperty, { key: 'zone_2', name: 'Zone too', type: 'text' });
    const ids = [await propertyIdOf(t, 'zone'), await propertyIdOf(t, 'zone_2')];
    await writtenElsewhere(t, 'property_def', ids[1]!, { key: 'zone' }); // as two devices can leave it
    const shown = await propertyIdOf(t, 'zone'); // the schema keeps the key for one of them (the lower id) until the repair
    const other = ids.find((id) => id !== shown)!;
    await run('property.delete', { id: shown });
    const live = (await storedRows(t, 'property_def')).filter((r) => r.isDeleted === 0).map((r) => r.id);
    expect(live).toContain(other);
    expect(live).not.toContain(shown);
  });

  it('[PROP-24] the rename asks first, naming the views; confirmed, it renames and the views read this property', async () => {
    await addMockProperties(t);
    const viewId = await runOp(t, createView, {
      pinned: true,
      name: 'Long ones',
      filter: { sql: 'estimate > 30' },
      chip_props: [],
    });
    await run('property.delete', { id: await propertyIdOf(t, 'estimate') });
    expect(viewNeedsRepair(await t.schema(), await getView(t.ctx, viewId))).toBe(true);
    await run('property.rename', { id: await propertyIdOf(t, 'energy'), newKey: 'estimate' });
    expect(uiCalls).toEqual([
      'takeover estimate: 1 view uses `estimate` and will start using this property: Long ones.',
    ]);
    expect((await t.schema()).properties.map((p) => p.key)).toContain('energy'); // nothing renamed yet
    await run('property.rename', { id: await propertyIdOf(t, 'energy'), newKey: 'estimate', confirmed: true });
    expect((await t.schema()).properties.map((p) => p.key)).toContain('estimate');
    expect(viewNeedsRepair(await t.schema(), await getView(t.ctx, viewId))).toBe(false);
  });
});

describe('a new property (ADR 127 decision 4)', () => {
  it('[PROP-24] without a key, property.create picks the next free key and name itself and reports the new id', async () => {
    const first = await run('property.create', { type: 'text' });
    const second = await run('property.create', { type: 'text' });
    const schema = await t.schema();
    const made = [first, second].map((events) => {
      const e = events.find((x) => x.type === 'property-created');
      return e?.type === 'property-created' ? schema.properties.find((p) => p.id === e.id) : undefined;
    });
    expect(made.map((p) => [p?.key, p?.name])).toEqual([
      ['property_1', 'Property 1'],
      ['property_2', 'Property 2'],
    ]);
  });
});

describe('completing a task with open subtasks (ADR 044)', () => {
  it("[TREE-11] asks first, counting open subtasks once; plain tasks and reopening don't ask; with no UI, nothing completes without a choice", async () => {
    const trip = await t.task({ title: 'Plan trip' });
    const flights = await t.task({ title: 'Book flights', parentId: trip });
    await t.task({ title: 'Seats', parentId: flights });
    const done = await t.task({ title: 'Visa', parentId: trip });
    await run('task.toggleComplete', { subtasks: 'all' }, { selection: [done] });
    const plain = await t.task({ title: 'Plain' });
    const status = async (id: string) => (await getTask(t.ctx, await t.schema(), id))?.status;

    await run('task.toggleComplete', undefined, { selection: [trip] });
    await run('task.toggleComplete', undefined, { selection: [trip, flights, plain] }); // Seats once; Book flights is selected
    expect(uiCalls).toEqual([
      'ask Complete “Plan trip” and its 2 open subtasks? / Only this one',
      'ask Complete 3 tasks and their 1 open subtask? / Only these',
    ]);
    expect(await status(trip)).toBe('open'); // nothing happened yet

    await run('task.toggleComplete', undefined, { selection: [plain] }); // no subtasks: at once
    expect(await status(plain)).toBe('done');
    await run('task.toggleComplete', undefined, { selection: [plain] }); // reopening never asks
    expect(await status(plain)).toBe('open');

    await run('task.toggleComplete', { subtasks: 'only-this' }, { selection: [trip] });
    expect([await status(trip), await status(flights)]).toEqual(['done', 'open']);
    await run('task.toggleComplete', undefined, { selection: [trip] }); // reopen
    const { ui: _, ...noUi } = ctx;
    // No UI and no choice: core needs the choice (ADR 077), so nothing is completed.
    await expect(registry.run('task.toggleComplete', { ...noUi, selection: [trip] }, undefined)).rejects.toThrow(
      'needs the app’s user interface',
    );
    expect([await status(trip), await status(flights)]).toEqual(['open', 'open']);
    expect(uiCalls).toHaveLength(2);
  });
});

describe('a view of a finished branch (ADR 044)', () => {
  it('[VIEW-17] follows its task: done, in the Trash (Restore task), deleted forever (needs repair)', async () => {
    const trip = await t.task({ title: 'Plan trip' });
    await t.task({ title: 'Book flights', parentId: trip });
    const viewId = await runOp(t, pinTaskAsView, { taskId: trip, groupId: null });
    const branch = async () => viewBranch(await t.schema(), (await getView(t.ctx, viewId))!);
    const repair = async () => viewNeedsRepair(await t.schema(), (await getView(t.ctx, viewId))!);
    expect(await branch()).toEqual({ id: trip, state: 'open', title: 'Plan trip', kind: 'task' });

    await run('task.toggleComplete', { subtasks: 'all' }, { selection: [trip] });
    expect((await branch())?.state).toBe('done');
    await run('task.toggleComplete', undefined, { selection: [trip] });
    await run('task.delete', undefined, { selection: [trip] });
    const b = await branch();
    expect(b?.state).toBe('trash');
    expect(await repair()).toBe(false);
    const withBranch = { branch: b! };
    expect(registry.forPalette({ ...ctx, ...withBranch }).map((c) => c.id)).toContain('view.restoreTask');
    expect(registry.forPalette(ctx).map((c) => c.id)).not.toContain('view.restoreTask');
    await run('view.restoreTask', undefined, withBranch);
    expect((await branch())?.state).toBe('open');

    await run('task.delete', undefined, { selection: [trip] });
    await run('trash.purge', undefined, { trash: { selected: trip } });
    expect((await branch())?.state).toBe('gone');
    expect(await repair()).toBe(true);
    // A view naming several tasks follows none of them.
    const other = await t.task({ title: 'Other' });
    expect(viewBranch(await t.schema(), { filter: { any: [{ under: trip }, { under: other }] } })).toBeNull();
  });
});

describe('trash commands', () => {
  it("[CMD-32] Restore (R) and Delete forever (⌫) act on the Trash's selected row; Empty trash on all", async () => {
    const a = await t.task({ title: 'Plan trip' });
    const b = await t.task({ title: 'Old notes' });
    await run('task.delete', undefined, { selection: [a] });
    await run('task.delete', undefined, { selection: [b] });
    expect(registry.commandForKeys('R', ctx)).toBeUndefined(); // the Trash isn't open
    const inTrash = (selected: string | null) => ({ ...ctx, trash: { selected } });
    expect(registry.commandForKeys('R', inTrash(null))).toBeUndefined(); // nothing selected in it
    expect(registry.commandForKeys('R', inTrash(a))?.id).toBe('trash.restore');
    expect(registry.commandForKeys('Backspace', inTrash(a))?.id).toBe('trash.purge');
    const events: unknown[] = [];
    events.push(...(await run('trash.restore', undefined, { trash: { selected: a } })));
    events.push(...(await run('trash.purge', undefined, { trash: { selected: b } })));
    expect(events).toEqual([
      { type: 'undoable', label: 'Restored “Plan trip”' },
      { type: 'undoable', label: 'Deleted “Old notes” forever' },
    ]);
    expect(await title(a)).toBe('Plan trip');
    await run('task.delete', undefined, { selection: [a] });
    await run('trash.empty', undefined, { trash: { selected: null } });
    expect(await listTrash(t.ctx)).toEqual([]);
  });
});

describe('task commands', () => {
  it('[TREE-11] [DROP-01] Move to… the Logbook with open subtasks asks, as completing does, and the answer drops them again (ADR 131)', async () => {
    const trip = await t.task({ title: 'Plan trip' });
    await t.task({ title: 'Pack', parentId: trip });
    const logbook = builtinViewId(t.ctx, 'logbook');
    await run('task.moveTo', { view: logbook }, { selection: [trip] });
    expect(uiCalls.at(-1)).toMatch(
      new RegExp(`^ask .*Plan trip.* / .* / again task\\.moveTo \\{"view":"${logbook}"\\}$`),
    );
    expect((await readTask(t, trip)).status).toBe('open'); // nothing written
    await run('task.moveTo', { view: logbook, subtasks: 'all' }, { selection: [trip] }); // the answer
    expect((await liveTasks(t)).map((r) => r.status)).toEqual(['done', 'done']);
  });

  it('[CMD-09] moving among siblings is only available in manually sorted views', async () => {
    const a = await t.task({ title: 'a' });
    const b = await t.task({ title: 'b' });
    const manual = { ...ctx, selection: [b], view: await view('today') };
    const sorted = { ...ctx, selection: [b], view: await view('upcoming') };
    expect(registry.available(manual).map((c) => c.id)).toContain('task.moveUp');
    expect(registry.available(sorted).map((c) => c.id)).not.toContain('task.moveUp');
    // …and only with exactly one task selected.
    expect(registry.available({ ...manual, selection: [] }).map((c) => c.id)).not.toContain('task.moveUp');
    expect(registry.available({ ...manual, selection: [a, b] }).map((c) => c.id)).not.toContain('task.moveUp');
    await registry.run('task.moveUp', manual, undefined);
    expect((await liveTasks(t)).map((r) => r.id)).toEqual([b, a]);
    // R-72: a sort this version can't read is manual for the keys as for drops and the entry row.
    expect(
      registry.available({ ...sorted, view: { ...sorted.view, sort: { kind: 'smart' } } }).map((c) => c.id),
    ).toContain('task.moveUp');
  });

  it('[CMD-10] new task in a view applies the view’s add rules', async () => {
    await run('task.new', { title: 'call mum' }, { view: await view('today') });
    await run('task.new', { title: 'someday maybe' }, { view: await view('someday') });
    const rows = (await liveTasks(t)).sort(byTitle).map((r) => [r.title, r.do_date__own, r.someday__own]);
    expect(rows).toEqual([
      ['call mum', FIXTURE_TODAY, null],
      ['someday maybe', null, true],
    ]);
  });

  it('[CMD-42] typed fields win over the view’s add rules; the view’s other rules still apply', async () => {
    await addMockProperties(t);
    const schema = await t.schema();
    const values = (text: string) =>
      parseQuickEntry(text, { properties: schema.properties, today: FIXTURE_TODAY, weekStart: 1 });
    const typed = values('Call mum tomorrow #calls');
    await run('task.new', { title: typed.title, values: typed.values }, { view: await view('today') });
    let viewId = '';
    await inTx(t.ctx, async (tx) => {
      const filter = parseFilter('priority = P2 & #work', schema.filter);
      if (!filter.ok) throw new Error('bad filter');
      viewId = await createView(tx, t.ctx, schema, { pinned: true, name: 'P2 work', filter: filter.filter });
    });
    const p1 = values('Fix gutter priority P1 #home');
    await run('task.new', { title: p1.title, values: p1.values }, { view: (await getView(t.ctx, viewId)) as View });
    const inbox = values('Think #idea');
    await run('task.new', { title: inbox.title, values: inbox.values }, { view: await view('inbox') });
    const rows = (await liveTasks(t)).sort(byTitle);
    // [DATA-63] a tag typed in the Inbox is a decision: the task can't stay there
    expect(rows.map((r) => [r.title, r.do_date__own, r.inbox__own])).toEqual([
      ['Call mum', '2026-09-28', null],
      ['Fix gutter', null, null],
      ['Think', null, false],
    ]);
    const task = async (title: string) =>
      getTask(t.ctx, await t.schema(), (rows.find((r) => r.title === title) as { id: string }).id);
    expect((await task('Call mum'))?.tags).toEqual(['calls']);
    expect((await task('Fix gutter'))?.priority).toBe(optionId(schema, 'priority', 'P1'));
    expect([...((await task('Fix gutter'))?.tags ?? [])].sort()).toEqual(['home', 'work']);
    expect((await task('Think'))?.tags).toEqual(['idea']);
  });

  it('[CMD-44] editing in the row saves the title and the field changes as one undo step', async () => {
    await addMockProperties(t);
    const schema = await t.schema();
    const [laptop, phone, p1, p2] = [
      optionId(schema, 'context', 'Laptop'),
      optionId(schema, 'context', 'Phone'),
      optionId(schema, 'priority', 'P1'),
      optionId(schema, 'priority', 'P2'),
    ];
    const parent = await t.task({ title: 'Trip', someday: true });
    const a = await t.task({
      title: 'Plan trip next week',
      parentId: parent,
      do_date: '2026-10-02',
      due_date: '2026-10-05',
      someday: false,
      tags: ['calls', 'home'],
      props: { priority: p1, estimate: 60, context: [laptop] },
    });
    const before = await getTask(t.ctx, schema, a);
    const events: unknown[] = [];
    events.push(
      ...(await run(
        'task.rename',
        asChanged({
          title: 'Plan the trip',
          values: { tags: ['travel'], do_date: '2026-10-03', props: { priority: p2, context: [phone] } },
          clear: { tags: ['calls'], fields: ['due_date', 'someday', 'estimate'] },
        }),
        { selection: [a] },
      )),
    );
    const after = await getTask(t.ctx, schema, a);
    // [DATA-64] its own Someday removed, it would follow its parent's yes: the date typed with it takes Someday away, as its own No
    expect(after).toMatchObject({
      title: 'Plan the trip',
      do_date: '2026-10-03',
      due_date: null,
      someday__own: false,
      someday: false,
      priority: p2,
      estimate: null,
    });
    expect(after?.tags).toEqual(['home', 'travel']); // a typed tag is added, a removed one goes
    expect(after?.context).toEqual([laptop, phone]); // typed options are added to the task's own
    expect(events).toEqual([{ type: 'undoable', label: 'Edited “Plan the trip”' }]);
    await run('edit.undo'); // one step undoes all of it
    const undone = await getTask(t.ctx, schema, a);
    expect(undone).toMatchObject({
      title: before?.title,
      do_date: before?.do_date,
      due_date: before?.due_date,
      someday__own: false,
      priority: p1,
      estimate: 60,
      tags: ['calls', 'home'],
      context: [laptop],
    });
  });

  it('[CMD-44] a title-only edit is a plain rename', async () => {
    const a = await t.task({ title: 'a' });
    const events: unknown[] = [];
    events.push(...(await run('task.rename', { title: 'b' }, { selection: [a] })));
    expect(await title(a)).toBe('b');
    expect(events).toEqual([{ type: 'undoable', label: 'Rename' }]);
    await run('task.rename', undefined, { selection: [a] });
    expect(uiCalls).toEqual(['rename']); // [UI-69] Enter opens the row editor
  });

  it('[CMD-22] N creates the task right below the selected one, under the same parent, with the view’s other rules', async () => {
    const parent = await t.task({ title: 'Plan trip' });
    const a = await t.task({ title: 'Book flights', parentId: parent });
    await t.task({ title: 'Pack', parentId: parent });
    await run('task.newBelow', { title: 'Book hotel' }, { selection: [a], view: await view('today') });
    const kids = (await liveTasks(t)).filter((r) => r.parent_id === parent).map((r) => [r.title, r.do_date__own]);
    expect(kids).toEqual([
      ['Book flights', null],
      ['Book hotel', FIXTURE_TODAY],
      ['Pack', null],
    ]);
    // Without one selected task it is ⌘N: a top-level task in the view.
    await run('task.newBelow', { title: 'Loose end' }, { selection: [], view: await view('today') });
    expect((await taskByTitle(t, 'Loose end')).parent_id).toBeNull();
    await run('task.newBelow', undefined, { selection: [a] });
    expect(uiCalls).toEqual(['new below']);
  });

  it('[CMD-22] N is called "New task at this level": where the task appears depends on the view’s sort', () => {
    expect(registry.get('task.newBelow')?.title).toBe('New task at this level');
  });

  it('[CMD-19] a new subtask becomes its parent’s first subtask, unless a position is given', async () => {
    const parent = await t.task({ title: 'Plan trip' });
    await t.task({ title: 'Pack', parentId: parent });
    await run('task.newSubtask', { title: 'Book flights' }, { selection: [parent] });
    await run('task.newSubtask', { title: 'Tip the driver', position: 'last' }, { selection: [parent] });
    expect(await childTitles(t, parent)).toEqual(['Book flights', 'Pack', 'Tip the driver']);
  });

  it('[UI-46] every task command says whether a task it edits lingers (ADR 064)', () => {
    const missing = registry
      .all()
      .filter((c) => c.id.startsWith('task.') && c.lingers === undefined)
      .map((c) => c.id);
    expect(missing).toEqual([]);
    const lingers = (id: string, args?: unknown) => {
      const l = registry.get(id)?.lingers;
      return typeof l === 'function' ? l(args) : l;
    };
    expect(['task.setDoDate', 'task.rename', 'task.setTags', 'task.indent'].map((id) => lingers(id))).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(['task.new', 'task.delete', 'task.pinAsView', 'task.undoCompletion'].map((id) => lingers(id))).toEqual([
      false,
      false,
      false,
      false,
    ]);
    expect(lingers('task.toggleComplete')).toBe('completion'); // [CMD-33] ADR 192
    expect([lingers('task.moveTo', { task: 'p' }), lingers('task.moveTo', { view: 'v' })]).toEqual([true, false]);
  });

  it('[CMD-32] commands say where they act: on their own screen, elsewhere, or on the list (ADR 064)', () => {
    const on = (screen: string | undefined) =>
      registry
        .all()
        .filter((c) => c.screen === screen)
        .map((c) => c.id)
        .sort();
    expect(on('stays')).toEqual([
      'app.back',
      'app.downloadUpdate',
      'app.hideUpdate',
      'app.update',
      'data.erase',
      'data.protect',
      'detail.close',
      'edit.redo',
      'edit.undo',
      'help.clearDiagnostics',
      'help.filterSyntax',
      'help.licence',
      'help.open',
      'help.openSource',
      'help.shortcuts',
      'help.source',
      'help.support',
      'help.website',
      'palette.open',
      'selection.done',
      'selection.down',
      'selection.nextGroup',
      'selection.previousGroup',
      'selection.start',
      'selection.up',
      'settings.detailedTimingOff',
      'settings.detailedTimingOn',
      'settings.largerText',
      'settings.macUpdatesOff',
      'settings.macUpdatesOn',
      'settings.morningSummaryOff',
      'settings.morningSummaryOn',
      'settings.notifyOff',
      'settings.notifyOn',
      'settings.notifySettings',
      'settings.setHomeTimeZone',
      'settings.setTheme',
      'settings.smallerText',
      'settings.textSize',
      'sync.addDevice',
      'sync.join',
      'sync.pause',
      'sync.remove',
      'sync.resume',
      'sync.start',
      'trash.empty',
      'trash.open',
      'trash.purge',
      'trash.restore',
    ]);
    expect(on('goes')).toEqual([
      'settings.open',
      'settings.renameDevice',
      'sync.setUp',
      'sync.status',
      ...Array.from({ length: 9 }, (_, i) => `view.jump.${i + 1}`),
      'view.showViews',
    ]);
  });

  it('the commands that delete something say so, and a control running them looks destructive (ADR 104)', () => {
    const danger = registry
      .all()
      .filter((c) => c.danger)
      .map((c) => c.id)
      .sort();
    expect(danger).toEqual([
      'data.erase',
      'group.delete',
      'property.delete',
      'sync.remove',
      'tag.delete',
      'task.delete',
      'trash.empty',
      'trash.purge',
      'view.delete',
    ]); // sync.remove: it forgets the relay (ADR 145); data.erase: this device's data (ADR 176); group.delete: a sidebar group (ADR 218)
    expect(danger.every((id) => registry.dangerOf(id)) && !registry.dangerOf('task.rename')).toBe(true);
  });

  it("[CMD-07] [UI-61] each built-in date has its command and key, the table the panes' date rows run (R-67)", () => {
    for (const [field, { command, keys }] of Object.entries(DATE_FIELD_COMMANDS)) {
      expect(registry.get(command)?.keys?.[0]?.keys, field).toBe(keys);
    }
    expect(Object.keys(DATE_FIELD_COMMANDS)).toEqual(['do_date', 'due_date', 'deadline']);
  });

  it('[CMD-07] P is offered only while a property is there for it: listed, keyed and run (ADR 108)', async () => {
    const a = await t.task({ title: 'a' });
    const on = { ...ctx, selection: [a], loaded: forP };
    const none = { ...on, loaded: NOTHING_LOADED };
    expect(registry.available(on).map((c) => c.id)).toContain('task.setPriority');
    expect(registry.commandForKeys('P', on)?.id).toBe('task.setPriority');
    expect(registry.available(none).map((c) => c.id)).not.toContain('task.setPriority');
    expect(registry.commandForKeys('P', none)).toBeUndefined(); // the key does nothing, and opens no picker
    await expect(registry.run('task.setPriority', none, undefined)).rejects.toThrow(/isn’t available/);
    expect(uiCalls).toEqual([]);
  });

  it('[CMD-15] the stack holds its last commands; the oldest goes first', async () => {
    // The depth's rule through real commands and undos on both adapters, at a limit of 3; the app's stack at its 200 is
    // undo.test.ts's, on SQLite only (400 writes: 10 s on Evolu alone, past its timeout beside the end-to-end tests).
    const undo = new UndoStack({ limit: 3 });
    for (let i = 0; i <= 3; i++) await run('task.new', { title: `Task ${i}` }, { undo });
    let undone = 0;
    while (undo.canUndo) {
      await undo.undo(t.ctx);
      undone++;
    }
    expect(undone).toBe(3);
    expect((await liveTasks(t)).map((r) => r.title)).toEqual(['Task 0']); // the oldest, out of reach
  });

  it('[CMD-07] [PROP-23] P is named after the property it sets, in the palette and everywhere a title is shown (ADR 108)', () => {
    const energy = propertyDef('energy', 'Energy', 'select', ['high']);
    const on = { ...ctx, selection: ['x'], loaded: { properties: [...forP.properties, energy], pBinding: energy.id } };
    const shown = registry.forPalette(on).find((c) => c.id === 'task.setPriority')!;
    expect(commandTitle(shown, on.loaded)).toBe('Energy');
    expect(commandTitle(shown, forP)).toBe('Priority');
  });

  it('[PROP-23] "Set with P" moves P and is one undo step, named for what it did', async () => {
    await addMockProperties(t);
    const events = [
      ...(await run('property.setP', { id: await propertyIdOf(t, 'energy'), on: true })),
      ...(await run('property.setP', { id: await propertyIdOf(t, 'energy'), on: false })),
    ];
    expect(events).toEqual([
      { type: 'undoable', label: 'Set with P: Energy' },
      { type: 'undoable', label: 'P unbound' },
    ]);
    expect(propertyForP(await t.schema())).toBeUndefined();
    await ctx.undo.undo(t.ctx);
    expect(propertyForP(await t.schema())?.key).toBe('energy');
    await ctx.undo.undo(t.ctx);
    expect(propertyForP(await t.schema())?.key).toBe('priority');
  });

  it("[UI-61] a property field runs its command with the id alone, which opens that property's values (ADR 064, ADR 125)", async () => {
    const a = await t.task({ title: 'a' });
    await addMockProperties(t);
    const estimate = await propertyIdOf(t, 'estimate');
    const priority = forP.properties[0]?.id; // the property `P` sets, as loaded
    const events = [
      ...(await run('task.setProperty', { id: estimate }, { selection: [a] })),
      ...(await run('task.setProperty', undefined, { selection: [a] })),
      ...(await run('task.setPriority', undefined, { selection: [a], loaded: forP })),
    ];
    expect(uiCalls.slice(-3)).toEqual([
      `picker property ${estimate}`,
      'picker property',
      `picker property ${priority}`,
    ]);
    expect(events).toEqual([]); // nothing was written
  });

  it('[CMD-25] the picker’s Clear for a multi-select (`value: null`) clears it (review F1 of 61f9ba0, ADR 129)', async () => {
    await addMockProperties(t);
    const s = await t.schema();
    const a = await t.task({ title: 'a', props: { context: [optionId(s, 'context', 'Laptop')] } });
    await run(
      'task.setProperty',
      { id: propertyByKey(s, 'context', { flagged: false }).id, value: null },
      { selection: [a] },
    );
    expect((await readTask(t, a)).context).toBeNull();
  });

  it('a command resolves to the events it emitted, in order (ADR 061)', async () => {
    const events = await run('task.new', { title: 'Buy milk' });
    const milk = await taskByTitle(t, 'Buy milk');
    expect(events).toEqual([
      { type: 'undoable', label: 'New task “Buy milk”' },
      { type: 'created', kind: 'task', id: milk.id },
    ]);
    expect(await run('selection.down')).toEqual([]);
  });

  it('[CMD-30] creating a task names it in the undo toast', async () => {
    const events: unknown[] = [];
    events.push(...(await run('task.new', { title: 'Buy milk' }, {})));
    const milk = await taskByTitle(t, 'Buy milk');
    events.push(...(await run('task.newBelow', { title: 'Buy bread' }, { selection: [milk.id] })));
    events.push(...(await run('task.newSubtask', { title: 'Oat milk' }, { selection: [milk.id] })));
    expect(events.filter((e) => (e as { type: string }).type === 'undoable')).toEqual([
      { type: 'undoable', label: 'New task “Buy milk”' },
      { type: 'undoable', label: 'New task “Buy bread”' },
      { type: 'undoable', label: 'New subtask “Oat milk”' },
    ]);
  });

  it('[CMD-30] [CMD-23] a toast names a long title by its first words, so what follows it stays (B-109): Delete, Complete', async () => {
    const parent = await t.task({ title: 'Plan the quarterly offsite with the whole team in Lisbon' });
    await t.task({ title: 'Book flights', parentId: parent });
    const deleted = await run('task.delete', undefined, { selection: [parent] });
    expect(deleted).toEqual([{ type: 'undoable', label: 'Deleted “Plan the quarterly offsite…” and 1 subtask' }]); // tasks.ts' own quote, before B-109
    await run('edit.undo');
    const completed = await run('task.toggleComplete', { subtasks: 'all' }, { selection: [parent] });
    expect(completed.filter((e) => (e as { type: string }).type === 'undoable')).toEqual([
      { type: 'undoable', label: 'Completed “Plan the quarterly offsite…” and 1 subtask' },
    ]);
  });

  it('[CMD-23] delete removes the selected tasks and their subtasks in one step, and the toast says what went', async () => {
    const parent = await t.task({ title: 'Plan trip' });
    const child = await t.task({ title: 'Book flights', parentId: parent });
    await t.task({ title: 'Seats', parentId: child });
    const other = await t.task({ title: 'Call plumber' });
    const events: unknown[] = [];
    events.push(...(await run('task.delete', undefined, { selection: [parent, child] })));
    expect(events).toEqual([{ type: 'undoable', label: 'Deleted “Plan trip” and 2 subtasks' }]);
    await run('edit.undo');
    events.push(...(await run('task.delete', undefined, { selection: [parent, other] })));
    expect(events.at(-1)).toEqual({ type: 'undoable', label: 'Deleted 2 tasks and 2 subtasks' });
    expect(await liveTasks(t)).toEqual([]);
  });

  it('[CMD-24] ⌘A selects all and Esc closes or clears, through the UI', async () => {
    await run('selection.all');
    await run('detail.close');
    expect(uiCalls).toEqual(['select all', 'close']);
    expect(registry.commandForKeys('Mod+A', { ...ctx, editing: true })).toBeUndefined(); // ⌘A in a text field selects text
  });

  it('[CMD-26] completing a mixed selection completes the open ones; only an all-done selection reopens', async () => {
    const open = await t.task({ title: 'open' });
    const done = await t.task({ title: 'done', status: 'done' });
    const statusOf = async (id: string) => (await getTask(t.ctx, await t.schema(), id))?.status;
    await run('task.toggleComplete', undefined, { selection: [open, done] });
    expect([await statusOf(open), await statusOf(done)]).toEqual(['done', 'done']);
    await run('task.toggleComplete', undefined, { selection: [open, done] });
    expect([await statusOf(open), await statusOf(done)]).toEqual(['open', 'open']);
  });

  it('[CMD-11] R-330: Move to… lists the tasks in the outline’s order, each followed by its open subtasks; one under a done task where that task is', async () => {
    const a = await t.task({ title: 'A' });
    const b = await t.task({ title: 'B' });
    await t.task({ title: 'B1', parentId: b });
    await t.task({ title: 'A1', parentId: a }); // made after B1: by order_key alone it would sit beside it
    const a1x = await t.task({
      title: 'A1x',
      parentId: (await moveToTargets({ ...ctx, selection: [] })).tasks.find((r) => r.title === 'A1')!.id,
    });
    const done = await t.task({ title: 'Done parent' });
    await run('task.toggleComplete', undefined, { selection: [done] });
    await t.task({ title: 'Under done', parentId: done }); // added under it since, as on another device
    await t.task({ title: 'Last' });
    const titles = (await moveToTargets({ ...ctx, selection: [a1x] })).tasks.map((r) => r.title);
    expect(titles).toEqual(['A', 'A1', 'B', 'B1', 'Under done', 'Last']);
  });

  it('[CMD-11] Move to… lists tasks and drop-target views; a task reparents, a view applies its rules', async () => {
    const project = await t.task({ title: 'Project' });
    const x = await t.task({ title: 'x' });
    await t.task({ title: 'x’s subtask', parentId: x }); // [TREE-03] its own subtree: not a place to move it (R-178)
    // Made as the app makes a view (pattern G): an id the stand-in accepted wasn't one Evolu would.
    const deadlines = await runOp(t, createView, {
      pinned: true,
      name: 'Deadlines ≤ 7 days',
      filter: { field: 'deadline', op: 'within', value: { rel: { nextDays: 7 } } } as Filter,
    });
    const done = await t.task({ title: 'Done already' });
    await run('task.toggleComplete', undefined, { selection: [done] });
    const deleted = await t.task({ title: 'Deleted' });
    await run('task.delete', undefined, { selection: [deleted] });
    const later = await t.task({ title: 'Another' }); // after Project in the list: listed after it, whatever the titles
    const targets = await moveToTargets({ ...ctx, selection: [x] });
    expect(targets.tasks.map((r) => r.title)).toEqual(['Project', 'Another']); // open, live, outside x's branch, in the list's order
    expect(targets.tasks.map((r) => r.id)).toEqual([project, later]);
    expect(targets.views.map((v) => v.name)).not.toContain('Deadlines ≤ 7 days');
    expect(targets.views.map((v) => v.name)).toContain('Today');
    await run('task.moveTo', { task: project }, { selection: [x] });
    expect((await getTask(t.ctx, await t.schema(), x))!.parent_id).toBe(project);
    await run('task.moveTo', { view: builtinViewId(t.ctx, 'today') }, { selection: [x] });
    expect((await getTask(t.ctx, await t.schema(), x))!.do_date).toBe(FIXTURE_TODAY);
    await expect(run('task.moveTo', { view: deadlines }, { selection: [x] })).rejects.toThrow(
      /can’t be moved to “Deadlines ≤ 7 days”/,
    );
  });
});

describe('view commands', () => {
  it('[VIEW-16] a view made in the app starts in the sidebar, unless the new view’s editor switched it off: New view and Pin as view', async () => {
    const events = await run('view.save', { view: { name: 'Errands', filter: { all: [] } } });
    const created = events.find((e) => e.type === 'created') as { kind: string; id: string };
    expect(created.kind).toBe('view'); // R-140: the event says what was made
    expect((await getView(t.ctx, created.id)).pinned).toBe(true);
    const unpinned = (await run('view.save', { view: { name: 'Later', filter: { all: [] }, pinned: false } })).find(
      (e) => e.type === 'created',
    ) as { id: string };
    expect((await getView(t.ctx, unpinned.id)).pinned).toBe(false); // the new view's editor switched it off
    const task = await t.task({ title: 'Garden' });
    const pinned = await runOp(t, pinTaskAsView, { taskId: task, groupId: null });
    expect((await getView(t.ctx, pinned)).pinned).toBe(true);
    const viaCommand = (await run('task.pinAsView', { groupId: null }, { selection: [task] })).find(
      (e) => e.type === 'created',
    );
    expect(viaCommand).toMatchObject({ kind: 'view' }); // R-140
  });

  it('[VIEW-05] [DATA-44] New sidebar group says which group it made; Pin as view into it is a second change, so Undo takes the view, then the group (B-39)', async () => {
    const task = await t.task({ title: 'Garden' });
    const made = (await run('group.create', { name: 'Home' })).find((e) => e.type === 'created');
    expect(made).toMatchObject({ kind: 'group' });
    const groupId = (made as { id: string }).id;
    expect((await loadSidebarGroups(t.ctx)).map((g) => [g.id, g.name])).toEqual([[groupId, 'Home']]);
    const pinned = (await run('task.pinAsView', { groupId }, { selection: [task] })).find(
      (e) => e.type === 'created',
    ) as { id: string };
    expect((await getView(t.ctx, pinned.id)).sidebar_group_id).toBe(groupId);
    await run('edit.undo');
    expect((await loadViews(t.ctx)).some((v) => v.id === pinned.id)).toBe(false);
    expect((await loadSidebarGroups(t.ctx)).map((g) => g.name)).toEqual(['Home']);
    await run('edit.undo');
    expect(await loadSidebarGroups(t.ctx)).toEqual([]);
  });

  it('[VIEW-02] Reset is offered for a built-in view this version knows; one a later version added is refused as a newer version’s (R-176)', async () => {
    const later = t.storage.idFromString('view a later version added');
    const [today] = await storedRows(t, 'view', { id: builtinViewId(t.ctx, 'today') });
    const row = Object.fromEntries(Object.entries(today!).filter(([c]) => c in SCHEMA.view && c !== 'id'));
    await writtenElsewhere(t, 'view', later, { ...row, name: 'Waiting' }); // a built-in this version has no seed for
    const ids = async (v: View) => registry.available({ ...ctx, view: v }).map((c) => c.id);
    expect(await ids(await view('today'))).toContain('view.reset');
    expect(await ids(await getView(t.ctx, later))).not.toContain('view.reset');
    await expect(inTx(t.ctx, (tx) => resetView(tx, t.ctx, { id: later }))).rejects.toThrow(
      'This view was made by a newer version, which can reset it.',
    );
    const yours = await runOp(t, createView, { name: 'Yours', filter: { all: [] }, pinned: true });
    await expect(inTx(t.ctx, (tx) => resetView(tx, t.ctx, { id: yours }))).rejects.toThrow(
      'Only built-in views can be reset to their defaults.',
    );
  });

  it('[UI-04] [VIEW-18] ADR 212’s amendment, point 11: Group by… opens its menu; a choice regroups the view at once, a step named with the view; Undo; a grouping not allowed is refused', async () => {
    const id = await runOp(t, createView, { name: 'Calls', filter: { all: [] }, pinned: true });
    const on = async () => ({ view: await getView(t.ctx, id) });
    await run('view.groupBy', undefined, await on());
    expect(uiCalls).toEqual(['picker group-by']);
    await run('view.groupBy', { group_by: { by: 'field', field: 'due_date', dir: 'desc' } }, await on());
    expect((await getView(t.ctx, id)).group_by).toEqual({ by: 'field', field: 'due_date', dir: 'desc' });
    expect(ctx.undo.nextUndo).toBe('Calls: grouped by due date');
    await run('view.groupBy', { group_by: { by: 'field', field: 'due_date', dir: 'desc' } }, await on()); // the one ticked: no step
    expect(ctx.undo.nextUndo).toBe('Calls: grouped by due date');
    await run('edit.undo');
    expect((await getView(t.ctx, id)).group_by).toBeNull(); // so Undo undid the one regrouping
    await run('edit.redo');
    await run('view.groupBy', { group_by: null }, await on());
    expect(ctx.undo.nextUndo).toBe('Calls: not grouped');
    await run('edit.undo');
    expect((await getView(t.ctx, id)).group_by).toEqual({ by: 'field', field: 'due_date', dir: 'desc' });
    await writtenElsewhere(t, 'view', id, { group_by: JSON.stringify({ by: 'field', field: 'title' }) }); // a grouping this version can't read: read as none
    expect(viewNeedsRepair(await t.schema(), await getView(t.ctx, id))).toBe(true);
    await run('view.groupBy', { group_by: null }, await on()); // None, ticked as it reads, repairs it
    expect(viewNeedsRepair(await t.schema(), await getView(t.ctx, id))).toBe(false);
    await expect(
      run('view.groupBy', { group_by: { by: 'field', field: asPropKey('title') } }, await on()),
    ).rejects.toThrow('Views can be grouped by top-level task, do date, due date, deadline or a choice property.');
  });

  it('[VIEW-01] ADR 228: Change icon… opens its picker; a choice sets the icon at once, a step named with the view; the one it has writes nothing; Undo; Reset puts back a built-in view’s own', async () => {
    const id = await runOp(t, createView, { name: 'Work', filter: { all: [] }, pinned: true });
    const on = async () => ({ view: await getView(t.ctx, id) });
    await run('view.setIcon', undefined, await on());
    expect(uiCalls).toEqual(['picker view-icon']);
    await run('view.setIcon', { icon: 'briefcase' }, await on());
    expect((await getView(t.ctx, id)).icon).toBe('briefcase');
    expect(ctx.undo.nextUndo).toBe('Changed the icon of “Work”');
    await run('view.setIcon', { icon: 'briefcase' }, await on()); // the one ticked: no step
    await run('edit.undo');
    expect((await getView(t.ctx, id)).icon).toBeNull(); // so Undo undid the one change
    const today = await view('today');
    await run('view.setIcon', { icon: 'home' }, { view: today });
    expect((await view('today')).icon).toBe('home'); // a built-in view's too
    await run('view.reset', undefined, { view: await view('today') });
    expect((await view('today')).icon).toBe('star');
  });

  it('[VIEW-16] Unpin from sidebar and Pin to sidebar toggle a view, undoably', async () => {
    const task = await t.task({ title: 'Garden' });
    const id = await runOp(t, pinTaskAsView, { taskId: task, groupId: null });
    const ids = async (v: View) => registry.available({ ...ctx, view: v }).map((c) => c.id);
    expect(await ids(await getView(t.ctx, id))).toEqual(
      expect.arrayContaining(['view.unpin', 'view.delete', 'view.edit']),
    );
    expect(await ids(await getView(t.ctx, id))).not.toContain('view.pin');
    await run('view.unpin', undefined, { view: await getView(t.ctx, id) });
    expect((await getView(t.ctx, id)).pinned).toBe(false);
    expect(await ids(await getView(t.ctx, id))).toContain('view.pin');
    await run('edit.undo');
    expect((await getView(t.ctx, id)).pinned).toBe(true);
    await run('view.unpin', undefined, { view: await getView(t.ctx, id) });
    await run('view.pin', undefined, { view: await getView(t.ctx, id) });
    expect((await getView(t.ctx, id)).pinned).toBe(true);
  });

  it('[VIEW-02] built-in views can be unpinned and deleted, with Undo; Restore brings them back as first made', async () => {
    const ids = async (v: View) => registry.available({ ...ctx, view: v }).map((c) => c.id);
    const today = await view('today');
    expect(await ids(today)).toEqual(
      expect.arrayContaining(['view.edit', 'view.reset', 'view.unpin', 'view.delete', 'view.restoreBuiltins']),
    );
    await run('view.unpin', undefined, { view: today });
    expect((await view('today')).pinned).toBe(false);
    await run('view.pin', undefined, { view: await view('today') });

    // Edit the Inbox, then delete it: its tasks stay (they carry the Inbox flag, not the view).
    const capture = await t.task({ title: 'Buy stamps', inbox: true });
    const inboxId = builtinViewId(t.ctx, 'inbox');
    await writtenElsewhere(t, 'view', inboxId, { name: 'My inbox', pinned: 0 });
    await run('view.delete', undefined, { view: await view('inbox') });
    const names = async () => (await loadViews(t.ctx)).map((v) => v.name);
    expect(await names()).not.toContain('My inbox');
    expect(await title(capture)).toBe('Buy stamps');
    await run('edit.undo');
    expect(await names()).toContain('My inbox');
    await run('view.delete', undefined, { view: await view('inbox') });
    await seedThenRepair(t.ctx, { created: false }); // opening the account again doesn't bring back a deleted built-in (ADR 083)
    expect(await names()).not.toContain('My inbox');
    expect(await names()).not.toContain('Inbox');

    await run('view.restoreBuiltins');
    const inbox = await view('inbox');
    expect(inbox).toMatchObject({ name: 'Inbox', pinned: true, is_builtin: true });
    expect((await names())[0]).toBe('Inbox'); // back in its first place
    await run('edit.undo');
    expect(await names()).not.toContain('Inbox');
  });
});

describe('undo and redo', () => {
  it('[CMD-15] undo is a local stack of inverse operations, never synced', async () => {
    const a = await t.task({ title: 'a' });
    await run('task.rename', { title: 'renamed' }, { selection: [a] });
    expect(await title(a)).toBe('renamed');
    await run('edit.undo');
    expect(await title(a)).toBe('a');
    // Nothing about undo is stored in the (synced) database.
    expect(Object.keys(SCHEMA).some((table) => /undo|history/.test(table))).toBe(false);
  });

  it('[CMD-16] one command is one undo step, however many rows it changes', async () => {
    const ids = [await t.task({ title: 'a' }), await t.task({ title: 'b' }), await t.task({ title: 'c' })];
    await run('task.setTags', { add: ['work', 'calls'] }, { selection: ids });
    await run('task.toggleComplete', undefined, { selection: ids });
    await run('edit.undo'); // un-complete all three
    expect((await liveTasks(t)).map((r) => r.status)).toEqual(['open', 'open', 'open']);
    const tagCount = async () => (await liveTasks(t)).flatMap((r) => r.tags).length;
    expect(await tagCount()).toBe(6);
    await run('edit.undo'); // remove all six tags
    expect(await tagCount()).toBe(0);
  });

  it('[UI-72] an Undo for a version the history has left undoes nothing; for the current one it undoes the step', async () => {
    const a = await t.task({ title: 'a' });
    await run('task.rename', { title: 'first' }, { selection: [a] });
    const shown = ctx.undo.version; // a toast for "first"
    await run('task.rename', { title: 'second' }, { selection: [a] });
    await run('edit.undo', { version: shown });
    expect(await title(a)).toBe('second');
    await run('edit.undo', { version: ctx.undo.version });
    expect(await title(a)).toBe('first');
  });

  it('[UI-72] after an undo whose write failed, an Undo for the version shown before it undoes nothing: not the step below (R-288)', async () => {
    const a = await t.task({ title: 'a' });
    await run('task.setDoDate', { date: '2026-09-28' }, { selection: [a] }); // the step below
    await run('task.rename', { title: 'second' }, { selection: [a] });
    const shown = ctx.undo.version; // a toast for "second"
    const failing = {
      ...t.ctx,
      storage: {
        ...t.storage,
        mutate: async () => {
          throw new Error('disk full');
        },
      },
    };
    await expect(run('edit.undo', { version: shown }, { core: failing })).rejects.toThrow('disk full');
    await run('edit.undo', { version: shown }); // the toast's Undo, pressed again
    expect((await readTask(t, a)).do_date).toBe('2026-09-28');
  });

  it('[CMD-15] the undo stack counts every change, even two commands with the same label', async () => {
    const a = await t.task({ title: 'a' });
    const b = await t.task({ title: 'b' });
    const v0 = ctx.undo.version;
    await run('task.setDoDate', { date: '2026-09-28' }, { selection: [a] });
    const v1 = ctx.undo.version;
    await run('task.setDoDate', { date: '2026-09-28' }, { selection: [b] }); // the same label, "Do date → Mon 28 Sep"
    const v2 = ctx.undo.version;
    await run('edit.undo');
    expect([v1 > v0, v2 > v1, ctx.undo.version > v2]).toEqual([true, true, true]);
  });

  it('[CMD-15] [UI-63] undoing a new task removes it for good: not in the list, the Trash or an export; redo brings it back', async () => {
    await run('task.new', { title: 'Buy milk' });
    const milk = await taskByTitle(t, 'Buy milk');
    const exported = async () => ((await exportData(t.ctx)).tables.task ?? []).map((r) => r.id);
    await run('edit.undo');
    expect((await liveTasks(t)).map((r) => r.title)).not.toContain('Buy milk');
    expect(await listTrash(t.ctx)).toEqual([]);
    expect(await exported()).not.toContain(milk.id);
    await run('edit.redo');
    expect(await taskByTitle(t, 'Buy milk')).toMatchObject({ id: milk.id, status: 'open' });
    expect(await listTrash(t.ctx)).toEqual([]);
    expect(await exported()).toContain(milk.id);
  });

  it('[CMD-17] redo re-applies the last undone command; a new command clears redo', async () => {
    const a = await t.task({ title: 'a' });
    await run('task.rename', { title: 'b' }, { selection: [a] });
    await run('edit.undo');
    await run('edit.redo');
    expect(await title(a)).toBe('b');
    await run('edit.undo');
    expect(ctx.undo.canRedo).toBe(true);
    await run('task.rename', { title: 'c' }, { selection: [a] });
    expect(ctx.undo.canRedo).toBe(false);
    expect(registry.available(ctx).map((c) => c.id)).not.toContain('edit.redo');
  });
});

describe('a surface’s list of commands (B-36)', () => {
  it('[UI-57] offeredOf keeps the commands the registry offers, in the surface’s order, whatever order they are offered in', () => {
    expect(offeredOf(['view.delete', 'view.unpin', 'view.edit'], ['view.edit', 'view.reset', 'view.unpin'])).toEqual([
      'view.edit',
      'view.unpin',
    ]);
    expect(offeredOf([], ['view.edit'])).toEqual([]);
  });

  it('[UI-57] [UI-114] shownOf keeps every command of the surface’s order, each with whether the registry offers it now (ADR 218)', () => {
    expect(shownOf(['view.moveDown', 'view.edit'], ['view.moveUp', 'view.moveDown'])).toEqual([
      { id: 'view.moveUp', offered: false },
      { id: 'view.moveDown', offered: true },
    ]);
    expect(shownOf([], [])).toEqual([]);
  });
});

describe('[CMD-56] R-321: a command on a selection holding a task deleted meanwhile', () => {
  it('[CMD-56] Complete, Tags and Move to… change nothing and say so', async () => {
    const [a, b] = [await t.task({ title: 'Plan trip' }), await t.task({ title: 'Call mum' })];
    await writtenElsewhere(t, 'task', b, { isDeleted: 1, deleted_at: '2026-09-27T10:00:00.000Z' }); // in the Trash, on another device
    for (const attempt of [
      () => run('task.toggleComplete', undefined, { selection: [a, b] }),
      () => run('task.setTags', { add: ['work'] } as never, { selection: [a, b] }),
      () => run('task.moveTo', { view: builtinViewId(t.ctx, 'someday') }, { selection: [a, b] }),
    ])
      await expect(attempt()).rejects.toThrow('That task doesn’t exist.');
    expect([(await readTask(t, a)).status, (await readTask(t, a)).tags, (await readTask(t, a)).someday]).toEqual([
      'open',
      [],
      false,
    ]);
  });

  it('[CMD-56] Reopen on a done task and one deleted meanwhile changes nothing and says so (review F1 of 28744da: it reopened the done one)', async () => {
    const [a, b] = [await t.task({ title: 'Plan trip' }), await t.task({ title: 'Call mum' })];
    await run('task.toggleComplete', undefined, { selection: [a] });
    await writtenElsewhere(t, 'task', b, { isDeleted: 1, deleted_at: '2026-09-27T10:00:00.000Z' });
    await expect(run('task.toggleComplete', undefined, { selection: [a, b] })).rejects.toThrow(
      'That task doesn’t exist.',
    );
    expect((await readTask(t, a)).status).toBe('done');
  });
});
