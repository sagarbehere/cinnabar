import { EXPORT_DONE, EXPORT_NOT_SAVED, foldOf, isFolded, asChanged, type Schema } from '@cinnabar/core';
import { readTask, writtenElsewhere } from '@cinnabar/core/testing';
import { describe, expect, it } from 'vitest';
import { toRaw } from 'vue';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { currentSchema } from './commands';
import { createTestStore, inboxWith, jumpCommand, type TestStore } from './testing';
import type { Saved } from '../download';

type Store = TestStore['store'];
type Options = Parameters<typeof inboxWith>[1];

/** The Inbox with these tasks (`inboxWith`), the first selected. */
async function inboxSelected(titles: string[], options: Options = {}) {
  const t = await inboxWith(titles, options);
  t.store.testing.select(t.ids[0]!, 'replace');
  await t.store.testing.idle();
  return t;
}
/** Whether the palette offers a command now. */
async function offers(store: Store, id: string) {
  await store.run('palette.open');
  const offered = store.pickerProps()!.items.some((i) => 'pick' in i && i.pick.kind === 'command' && i.pick.id === id);
  store.closePicker();
  return offered;
}

describe('the command runner (ADR 112)', () => {
  it('[CMD-08] Tab in the Inbox, drawn newest first, indents under the task drawn above, not the stored one (ADR 166)', async () => {
    const { store, core, ids } = await inboxWith(['A', 'B', 'C']);
    for (const [i, id] of ids.entries())
      await writtenElsewhere(core, 'task', id, { created_at: `${FIXTURE_TODAY}T0${i + 1}:00:00.000Z` }); // made one after another
    await store.testing.idle();
    const drawn = store.listRows.value.flatMap((r) => (r.kind === 'task' ? [r.id] : []));
    expect(drawn).toEqual([ids[2], ids[1], ids[0]]); // C, B, A: stored A, B, C
    store.testing.select(ids[1]!, 'replace');
    await store.runKey('Tab');
    expect((await readTask(core, ids[1]!)).parent_id).toBe(ids[2]);
  });

  it('[CMD-28] B-58: characters pressed before the field a key before them opens go into it, in order, and run nothing; on the list they run as before', async () => {
    const typed: string[] = [];
    const { store, core, ids } = await inboxSelected(['Plan trip'], {
      typeAhead: async (what) => void typed.push('text' in what ? what.text : `[${what.press}]`),
    });
    const pressed = [
      store.runKey('Mod+N'),
      store.runKey('X', 'x'),
      store.runKey('Shift+B', 'B'),
      store.runKey('Enter'),
    ]; // all queued before the entry row opens
    await Promise.all(pressed);
    expect(store.state.entry).not.toBeNull();
    expect(typed).toEqual(['x', 'B', '[Enter]']); // B-95, D101: an Enter behind characters typed for the field acts there
    expect((await readTask(core, ids[0]!)).status).toBe('open'); // X, the completion key, went into the field instead
    await store.runKey('Escape');
    await store.runKey('X', 'x');
    expect(typed).toEqual(['x', 'B', '[Enter]']); // on the list again: a shortcut
    expect((await readTask(core, ids[0]!)).status).toBe('done');
  });

  it('[CMD-28] B-95, D101: Enter or ⌫ typed before a field opens, with no character for it before them, stays dropped; behind one, ⌫ acts there too; Tab never', async () => {
    const typed: string[] = [];
    const { store } = await inboxSelected(['Plan trip'], {
      typeAhead: async (what) => void typed.push('text' in what ? what.text : `[${what.press}]`),
    });
    await Promise.all([
      store.runKey('Mod+N'),
      store.runKey('Enter'),
      store.runKey('Backspace'),
      store.runKey('a', 'a'),
      store.runKey('Backspace'),
      store.runKey('Tab'),
      store.runKey('b', 'b'),
    ]);
    expect(typed).toEqual(['a', '[Backspace]', 'b']);
    expect(store.typingAhead()).toBe(false); // nothing waits once they have run
  });

  it('[CMD-28] B-95, D101 (review F2 of c045c61): an Enter behind a key the burst dropped is dropped too, so it chooses nothing unseen; a new burst starts afresh', async () => {
    const typed: string[] = [];
    const { store } = await inboxSelected(['Plan trip'], {
      typeAhead: async (what) => void typed.push('text' in what ? what.text : `[${what.press}]`),
    });
    await Promise.all([
      store.runKey('Mod+N'),
      store.runKey('a', 'a'),
      store.runKey('ArrowDown'),
      store.runKey('Tab'),
      store.runKey('Enter'),
    ]);
    expect(typed).toEqual(['a', '[ArrowDown]']); // Tab dropped, so the Enter after it too
    await Promise.all([store.runKey('b', 'b'), store.runKey('Enter')]); // the entry row has the focus now: a new burst
    expect(typed).toEqual(['a', '[ArrowDown]', 'b', '[Enter]']);
  });

  it('[CMD-28] an Esc that closed the palette at its turn is no dropped key: a second palette’s Enter, behind its typed word, still acts there', async () => {
    const typed: string[] = [];
    const { store } = await inboxSelected(['Plan trip'], {
      typeAhead: async (what) => void typed.push('text' in what ? what.text : `[${what.press}]`),
    });
    await Promise.all([
      store.runKey('Mod+K'),
      store.runKey('a', 'a'),
      store.runKey('Escape'),
      store.runKey('Mod+K'),
      store.runKey('b', 'b'),
      store.runKey('Enter', undefined, { fromField: true }), // pressed in the second palette's field
    ]);
    expect(typed).toEqual(['a', 'b', '[Enter]']);
  });

  it('[CMD-28] an Enter acts only behind characters typed for the field open at its turn: none for the second palette, or a dropped key there, and it chooses nothing', async () => {
    const typed: string[] = [];
    const { store } = await inboxSelected(['Plan trip'], {
      typeAhead: async (what) => void typed.push('text' in what ? what.text : `[${what.press}]`),
    });
    const enter = () => store.runKey('Enter', undefined, { fromField: true });
    await Promise.all([
      store.runKey('Mod+K'),
      store.runKey('a', 'a'),
      store.runKey('Escape'),
      store.runKey('Mod+K'),
      enter(),
    ]);
    expect(typed).toEqual(['a']); // nothing typed for the second palette: its first item, unseen, isn't chosen
    await store.runKey('Escape');
    typed.length = 0;
    await Promise.all([
      store.runKey('Mod+K'),
      store.runKey('a', 'a'),
      store.runKey('Tab'),
      store.runKey('Escape'),
      store.runKey('Mod+K'),
      store.runKey('b', 'b'),
      enter(),
    ]);
    expect(typed).toEqual(['a', 'b', '[Enter]']); // the Tab was dropped in the first palette, which the Esc closed
    await store.runKey('Escape');
    typed.length = 0;
    await Promise.all([store.runKey('J', 'j'), store.runKey('Mod+K'), enter()]); // a shortcut's letter ran on the list
    expect(typed).toEqual([]);
  });

  it('[CMD-28] a palette’s Enter that chose closes it: an Enter behind a later ⌘K, or behind a click that closed it and a shortcut, chooses nothing unseen', async () => {
    const typed: string[] = [];
    let clickAfterWord = false;
    let opensPicker = false;
    const { store } = await inboxSelected(['Plan trip'], {
      typeAhead: async (what) => {
        typed.push('text' in what ? what.text : `[${what.press}]`);
        if ('press' in what && what.press === 'Enter') {
          store.closePicker(); // as choosing does
          if (opensPicker) (toRaw(store.state) as { picker: unknown }).picker = { kind: 'tags' }; // the command chosen opens a picker at once (the stub stands in for it)
        }
        if ('text' in what && clickAfterWord) store.closePicker(); // a click, right after the word
      },
    });
    const enter = () => store.runKey('Enter', undefined, { fromField: true });
    await Promise.all([store.runKey('Mod+K'), store.runKey('w', 'w'), enter(), store.runKey('Mod+K'), enter()]);
    expect(typed).toEqual(['w', '[Enter]']); // the second palette has nothing typed for it
    store.closePicker();
    typed.length = 0;
    await Promise.all([store.runKey('Mod+K'), store.runKey('w', 'w'), enter(), store.runKey('Enter')]); // pressed on the list, its turn after the palette closed: the list's, never the palette's
    expect(typed).toEqual(['w', '[Enter]']);
    await store.runKey('Escape'); // the row editor that Enter on the list opened
    typed.length = 0;
    opensPicker = true; // a second Enter behind one that chose, in the picker its command opened: nothing typed for it
    await Promise.all([store.runKey('Mod+K'), store.runKey('w', 'w'), enter(), enter()]);
    expect(typed).toEqual(['w', '[Enter]']);
    opensPicker = false;
    store.closePicker();
    typed.length = 0;
    // a click closes the palette after the word; the shortcut and ⌘K after it open a fresh one
    clickAfterWord = true;
    await Promise.all([
      store.runKey('Mod+K'),
      store.runKey('w', 'w'),
      store.runKey('J', 'j'),
      store.runKey('Mod+K'),
      enter(),
    ]);
    expect(typed).toEqual(['w']);
  });

  it('[CMD-28] B-192: ⌘K, a word and Esc pressed while a job runs, then ⌘Z pressed in the palette once it opened: the Esc closes it and ⌘Z undoes', async () => {
    let pressedInPalette = false;
    let undo: Promise<void> | undefined;
    const { store, core, ids } = await inboxSelected(['Plan trip'], {
      typeAhead: async () => {
        // the character's turn, behind ⌘K's: the palette is open and has the focus, and ⌘Z is pressed in its field, behind the Esc
        pressedInPalette = store.state.picker?.kind === 'palette';
        undo = store.runKey('Mod+Z', undefined, { fromField: true });
      },
    });
    await store.runKey('X', 'x'); // completed: a step to undo
    expect((await readTask(core, ids[0]!)).status).toBe('done');
    await Promise.all([store.runKey('Mod+K'), store.runKey('S', 'S'), store.runKey('Escape')]);
    await undo; // the ⌘Z, queued behind them
    expect(pressedInPalette).toBe(true);
    expect(store.state.picker).toBeNull();
    expect((await readTask(core, ids[0]!)).status).toBe('open');
  });

  it('[CMD-28] a key isn’t a shortcut while a text field has the focus, or while the row editor is open', async () => {
    let focused = false;
    const { store, core, ids } = await inboxSelected(['Plan trip'], { textFocused: () => focused });
    focused = true;
    await store.runKey('X');
    expect((await readTask(core, ids[0]!)).status).toBe('open');
    focused = false;
    await store.run('task.rename'); // the row editor opens
    expect(store.state.editingId).toBe(ids[0]);
    expect(store.takesKey('?')).toBe(true); // the list judges its keys at their turn
    await store.runKey('X');
    expect((await readTask(core, ids[0]!)).status).toBe('open');
    store.endRename();
    await store.runKey('X');
    expect((await readTask(core, ids[0]!)).status).toBe('done');
  });

  it('[CMD-51] a key on another screen runs only what that screen takes; one for the list closes Settings first', async () => {
    const { store, core, ids } = await inboxSelected(['Plan trip']);
    await store.run('help.shortcuts');
    await store.runKey('X'); // the list's key: Help doesn't take it
    await store.runKey('N'); // nor this one, which needs no selection
    expect([store.state.screen, store.state.entry, (await readTask(core, ids[0]!)).status]).toEqual([
      'help',
      null,
      'open',
    ]);

    await store.openSettings('general');
    await store.runKey('Mod+2'); // a key that works anywhere, for the list
    expect([store.state.screen, store.testing.view.value?.name]).toEqual(['list', 'Today']);
  });

  it('[CMD-51] a command for the list run from the Trash shows the list first; one run by a Settings control stays in Settings', async () => {
    const { store } = await inboxSelected(['Plan trip']);
    await store.run('trash.open');
    await store.run('task.new', { title: 'Book train' });
    expect(store.state.screen).toBe('list');

    await store.openSettings('properties');
    await store.run('property.create', { key: 'effort', name: 'Effort', type: 'duration' });
    expect(store.state.screen).toBe('settings');
  });

  it('[UI-74] ↓ in Settings moves only in a section that is a list', async () => {
    const { store } = await inboxSelected(['Plan trip']);
    await store.openSettings('general');
    expect(store.takesKey('ArrowDown')).toBe(false);
    await store.openSettings('views');
    expect(store.takesKey('ArrowDown')).toBe(true);
  });

  it('[VIEW-17] a pinned task’s view knows its task: in the Trash, the view offers to restore it', async () => {
    const { store, ids } = await inboxSelected(['Plan trip']);
    await store.run('task.pinAsView', { groupId: null });
    const pinned = store.testing.view.value!.id;
    expect(store.testing.view.value?.name).toBe('Plan trip'); // a view it created is opened
    expect(await offers(store, 'view.restoreTask')).toBe(false);
    await store.run('view.jump.1');
    await store.run('task.delete', undefined, store.testing.on([ids[0]!]));
    await store.run(jumpCommand(store.sidebar.value.builtin.length + 1));
    expect(store.testing.view.value?.id).toBe(pinned);
    expect(await offers(store, 'view.restoreTask')).toBe(true);
  });

  it('[CMD-07] P is offered only once the property it sets is loaded', async () => {
    const { store } = await inboxSelected(['Plan trip']);
    expect(await offers(store, 'task.setPriority')).toBe(false);
    await store.run('property.create', {
      key: 'priority',
      name: 'Priority',
      type: 'select',
      options: [{ label: 'P1' }],
    });
    expect(await offers(store, 'task.setPriority')).toBe(true);
  });

  it('[UI-72] a change says what it did with Undo; ⌘Z, which shows nothing of its own, takes that Undo away', async () => {
    const { store } = await inboxSelected(['Plan trip']);
    await store.run('task.toggleComplete');
    expect(store.state.toast?.undoVersion).toEqual(expect.any(Number)); // an Undo toast
    await store.run('edit.undo');
    expect(store.state.toast).toBeNull();
  });

  it('[EXP-01] Export saves the file, named for the app and the day', async () => {
    const files: { name: string; text: string }[] = [];
    const { store } = await inboxSelected(['Plan trip'], {
      download: async (name, text) => (files.push({ name, text }), 'saved' as const),
    });
    await store.run('data.export');
    expect(files.map((f) => f.name)).toEqual([
      expect.stringMatching(new RegExp(`^[a-z-]+-export-${FIXTURE_TODAY}\\.json$`)),
    ]);
    expect(JSON.parse(files[0]!.text)).toMatchObject({ tables: expect.any(Object) });
    expect(files[0]!.text).toContain('\n  "'); // indented, for people to read (the owner, 2026-11-08)
  });

  it('[UI-91] [EXP-01] “Exported all data” only once the file is saved: none when the dialog closed unsaved; a failed write says it couldn’t finish ([UI-73]); a sheet that didn’t open with no download behind it says nothing was saved', async () => {
    const outcomes: (() => Promise<Saved>)[] = [
      async () => 'closed',
      async () => 'saved',
      async () => {
        throw new Error('The disk is full.');
      },
      async () => 'unsaved',
    ];
    let next = 0;
    const { store } = await inboxSelected(['Plan trip'], { download: () => outcomes[next++]!() });
    const toastAfter = async () => {
      await store.run('data.export');
      await new Promise((settled) => setTimeout(settled));
      return store.state.toast?.message ?? null;
    };
    expect(await toastAfter()).toBeNull();
    expect(await toastAfter()).toBe(EXPORT_DONE);
    expect(await toastAfter()).toBe('Couldn’t finish “Export all data (JSON)”.');
    expect(await toastAfter()).toBe(EXPORT_NOT_SAVED);
  });

  it('[EXP-08] the import takes a file’s text: one that isn’t JSON is refused in core’s words (R-74)', async () => {
    const { store } = await inboxSelected(['Plan trip']);
    await store.run('data.import', { text: 'not an export', mode: 'merge' });
    expect(store.state.toast?.message).toBe('This isn’t an export from this app (or it’s from a newer version).');
    const files: string[] = [];
    const { store: source } = await inboxSelected(['Book train'], {
      download: async (_, text) => (files.push(text), 'saved' as const),
    });
    await source.run('data.export');
    await store.run('data.import', { text: files[0]!, mode: 'merge' });
    expect(store.state.toast?.message).toMatch(/^Merged: 1 added/);
  });

  it('[EXP-10] an import says what it does from its turn until it ends; another command says nothing (ADR 182)', async () => {
    const files: string[] = [];
    const { store: source } = await inboxSelected(['Book train', 'Pack'], {
      download: async (_, text) => (files.push(text), 'saved' as const),
    });
    await source.run('data.export');
    const seen: (string | null)[] = [];
    let working = (): string | null => null; // the store's words, once it is built
    const { store } = await inboxSelected(['Plan trip'], { onStorage: () => void seen.push(working()) });
    working = () => store.state.working?.text ?? null;
    seen.length = 0;
    await store.run('data.import', { text: files[0]!, mode: 'merge' });
    expect(seen).toContain('Importing 2 tasks…'); // while its reads and writes ran
    expect(store.state.working).toBeNull();
    await store.run('data.import', { text: 'not an export', mode: 'merge' }); // refused: the dialog still goes
    expect(store.state.working).toBeNull();
    seen.length = 0;
    await store.run('edit.undo'); // [EXP-07] the import's Undo: the history's command, which shows no dialog (ADR 182 decision 5, R-250)
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((w) => w === null)).toBe(true);
    seen.length = 0;
    await store.run('task.toggleComplete');
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((w) => w === null)).toBe(true);
  });

  it('[CMD-19] [CMD-27] a new task is selected, a collapsed parent opens to show it; one typed in the entry row isn’t selected', async () => {
    const { store, ids } = await inboxSelected(['Plan trip', 'Call mum']);
    await store.run('task.newSubtask', { title: 'Book train' });
    store.testing.select(ids[0]!, 'replace');
    await store.testing.idle();
    await store.run('tree.collapse');
    expect(isFolded(foldOf(store.state.folds, store.state.viewId), ids[0]!)).toBe(true);
    await store.run('task.newSubtask', { title: 'Book hotel' });
    expect(isFolded(foldOf(store.state.folds, store.state.viewId), ids[0]!)).toBe(false);
    expect(store.state.rows.get(store.state.selection[0]!)?.title).toBe('Book hotel');

    store.testing.select(ids[1]!, 'replace');
    await store.testing.idle();
    await store.run('task.new'); // the entry row
    await store.entry.submit('Pack');
    expect(store.state.selection).toEqual([ids[1]]);
  });

  it('[UI-73] a command that fails says so in a toast; a form gets the error under its field instead', async () => {
    const failing = { on: false };
    const { store } = await inboxSelected(['Plan trip'], { failing });
    failing.on = true;
    await store.run('task.toggleComplete');
    expect(store.state.toast?.message).toMatch(/^Couldn’t/);
    failing.on = false;
  });

  it('[CMD-44] the row editor’s change goes to its task, whatever is selected when it runs', async () => {
    const { store, core, ids } = await inboxSelected(['Plan trip', 'Call mum']);
    store.testing.select(ids[1]!, 'replace');
    await store.testing.idle();
    await store.runControl('task.rename', { args: asChanged({ title: 'Plan the trip' }), tasks: [ids[0]!] }); // as the list runs it (ADR 164)
    expect([(await readTask(core, ids[0]!)).title, (await readTask(core, ids[1]!)).title]).toEqual([
      'Plan the trip',
      'Call mum',
    ]);
  });

  it('[TREE-11] completing a task with open subtasks asks; no answer does nothing, an answer completes the task asked about', async () => {
    const { store, core, ids } = await inboxSelected(['Plan trip', 'Call mum']);
    const sub = await core.task({ title: 'Book train', parentId: ids[0]! });
    await store.testing.idle();
    await store.run('task.toggleComplete');
    expect(store.state.ask).not.toBeNull();
    await store.answerAsk(null);
    expect([store.state.ask, (await readTask(core, ids[0]!)).status]).toEqual([null, 'open']);

    await store.run('task.toggleComplete');
    store.testing.select(ids[1]!, 'replace'); // selected by the time the answer runs
    await store.testing.idle();
    await store.answerAsk('all');
    expect([
      store.state.ask,
      (await readTask(core, ids[0]!)).status,
      (await readTask(core, sub)).status,
      (await readTask(core, ids[1]!)).status,
    ]).toEqual([null, 'done', 'done', 'open']);
  });
  it('[TREE-11] [DROP-01] a drop onto the Logbook asks the same question, and the answer drops the same tasks again (ADR 131)', async () => {
    const { store, core, ids } = await inboxSelected(['Plan trip', 'Call mum']);
    const sub = await core.task({ title: 'Book train', parentId: ids[0]! });
    await store.testing.idle();
    const logbook = store.state.views.find((v) => v.name === 'Logbook')!.id;
    await store.run('task.moveTo', { view: logbook }, store.testing.on([ids[0]!])); // as a drag runs it
    expect(store.state.ask).toMatchObject({ again: { command: 'task.moveTo', args: { view: logbook } } });
    expect((await readTask(core, ids[0]!)).status).toBe('open');
    store.testing.select(ids[1]!, 'replace');
    await store.testing.idle();
    await store.answerAsk('all');
    expect([
      (await readTask(core, ids[0]!)).status,
      (await readTask(core, sub)).status,
      (await readTask(core, ids[1]!)).status,
    ]).toEqual(['done', 'done', 'open']);
    expect(store.state.toast?.message).toBe('Status → done · out of the Inbox'); // as its callout says (ADR 229: one order); the drop's toast ([DROP-09], [DROP-05]), not completing's: the drop ran again
  });
});

describe('the schema a command reads (R-112)', () => {
  it('[SYNC-03] a property renamed elsewhere while the job before refreshes: the command queued behind it finds the new key', async () => {
    // The rename lands at the second query after the first job's write: its catch-up refresh has read the schema by
    // then, so the copy it keeps predates the rename. Measured: queries 2–10 there fail with the old wiring
    // (`d.schema.value ?? loadSchema`), and pass now; later ones land inside the second command, after its own read.
    let rename: (() => Promise<void>) | null = null;
    let queries = -1;
    const { store, core, faults } = await createTestStore({
      answersLater: true,
      onStorage: async (event) => {
        if (event === 'wrote' && rename && queries < 0) queries = 0;
        else if (event === 'query' && rename && queries >= 0 && ++queries === 2) {
          const r = rename;
          rename = null;
          await r();
        }
      },
    });
    await store.run('property.create', { key: 'zone', name: 'Zone', type: 'text' });
    await store.testing.idle();
    const zone = (await core.schema()).properties.find((p) => p.key === 'zone')!.id;
    const task = await core.task({ title: 'Survey the north', inbox: true });
    await store.testing.idle();
    rename = () => writtenElsewhere(core, 'property_def', zone, { key: 'region' });
    const first = store.run('property.create', { key: 'area', name: 'Area', type: 'text' }); // writes, then catches up
    // Queued before the rename arrives, naming the property by its id, as a person picks it (ADR 125 decision 5).
    const named = store.run('task.setProperty', { id: zone, value: 'north' }, store.testing.on([task]));
    await first;
    await named;
    await store.testing.idle();
    expect(rename).toBeNull(); // it landed
    expect(await readTask(core, task)).toMatchObject({ region: 'north' });
    expect(faults).toEqual([]);
  });

  it('[SYNC-03] the last refresh’s copy only while no change has come since it; else loaded again', async () => {
    const cached = { properties: [] } as unknown as Schema;
    const fresh = { properties: [{ key: 'region' }] } as unknown as Schema;
    const load = async () => fresh;
    expect(await currentSchema({ upToDate: () => true }, cached, load)).toBe(cached);
    expect(await currentSchema({ upToDate: () => false }, cached, load)).toBe(fresh); // a property renamed on another device, not yet shown
    expect(await currentSchema({ upToDate: () => true }, null, load)).toBe(fresh); // nothing loaded yet
  });
});

describe('Help → About’s commands (ADR 235)', () => {
  it('[UI-117] a link opens the build’s address (the support address as mail); Licence and All open-source licences load once and show under About', async () => {
    const opened: string[] = [];
    let loads = 0;
    const { store } = await createTestStore({
      about: {
        links: { source: 'https://github.com/example/todo', website: null, support: 'help@example.org' },
        open: async (url) => void opened.push(url),
        licences: async () => (loads++, [{ title: 'MIT License', text: 'Permission is hereby granted…' }]),
        openSource: async () => (
          loads++,
          { groups: [], unfiled: [{ name: 'x', version: '1.0.0', licence: 'MIT', copyright: [] }] }
        ),
      },
    });
    await store.run('help.source');
    await store.run('help.support');
    await store.run('help.website'); // a link this build hasn't: nothing opens
    expect(opened).toEqual(['https://github.com/example/todo', 'mailto:help@example.org']);
    await store.run('help.licence');
    await store.run('help.licence');
    expect([store.state.screen, store.state.helpPage, store.state.helpSubpage, loads]).toEqual([
      'help',
      'about',
      'licence',
      1,
    ]);
    expect(store.state.licenceTexts?.map((t) => t.title)).toEqual(['MIT License']);
    await store.run('help.openSource'); // All open-source licences: its list loaded once too
    await store.run('help.openSource');
    expect([store.state.helpSubpage, loads, store.state.openSource?.unfiled.length]).toEqual(['openSource', 2, 1]);
  });
});
