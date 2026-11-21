import { repeatShown, DEFAULT_WORKDAYS } from '@cinnabar/core';
import { readTask, repeatStored } from '@cinnabar/core/testing';
import { addDays } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import type { PickerItem, PickValue } from '@cinnabar/ui/logic';
import { describe, expect, it } from 'vitest';
import { inboxWith, type TestStore } from './testing';

type Store = TestStore['store'];
type Shown = {
  title: string;
  search: (q: string) => PickerItem<PickValue>[];
  preview: (q: string) => { lines: readonly string[]; muted: boolean } | null;
};
const shown = (store: Store) => store.pickerProps() as unknown as Shown;
const rows = (store: Store, q = '') =>
  shown(store)
    .search(q)
    .map((i) => ('pick' in i ? [i.label, i.hint ?? ''] : [`(${i.label})`, '']));

async function selectTasks(store: Store, ids: string[]) {
  await store.rowsInView(ids);
  ids.forEach((id, i) => store.select(id, i === 0 ? 'replace' : 'toggle'));
  await store.idle();
}

describe('the repeat picker (ADR 204 decisions 12 and 13)', () => {
  it('[UI-102] while its tasks load it names none: the command’s title, no rows, no line (review F4 of 0ae67ff)', async () => {
    let held: Promise<void> | null = null;
    const { store, ids } = await inboxWith(['Water plants'], {
      onStorage: (event) => (event === 'query' ? (held ?? undefined) : undefined),
    });
    await selectTasks(store, ids);
    let release = () => {};
    held = new Promise<void>((r) => (release = r));
    const opened = store.run('task.setRepeat');
    await new Promise((r) => setTimeout(r, 0));
    expect(shown(store).title).toBe('Repeat…');
    expect(rows(store)).toEqual([]);
    expect(shown(store).preview('every mon')).toBeNull();
    held = null;
    release();
    await opened;
    await store.idle();
    expect(shown(store).title).toBe('Repeat “Water plants”');
  });

  it('[UI-102] [CMD-58] R opens it for the selected task: the current repeat checked, the suggestions from its date, Skip with its next date, Remove', async () => {
    const { store, core, ids } = await inboxWith(['Water plants'], { task: { do_date: FIXTURE_TODAY } }); // Sun 27 Sep
    const [id] = ids as [string];
    await repeatStored(core, id, 'FREQ=WEEKLY;WKST=MO;BYDAY=SU');
    await store.idle();
    await selectTasks(store, [id]);
    const version = store.testing.undoVersion();
    await store.runKey('R');
    expect(shown(store).title).toBe('Repeat “Water plants”');
    expect(rows(store)).toEqual([
      ['Every Sun', 'current'],
      ['Every day', ''],
      ['Every workday', ''],
      ['Every month on the 27th', ''],
      ['Every month on the 4th Sun', ''],
      ['Every year on 27 Sep', ''],
      ['Every year on the 4th Sun of Sep', ''],
      ['Custom…', 'any rule'],
      ['Skip this one', 'next Sun 4 Oct'],
      ['Remove repeat', ''],
    ]);
    await store.onPick({ kind: 'keep-repeat' }); // the current one: closes, writing nothing
    expect(store.state.picker).toBeNull();
    await store.idle();
    expect(store.testing.undoVersion()).toBe(version);
  });

  it('[UI-102] [UI-103] a repeat that can’t be read is a note with the ↻’s own words, core’s (R-469)', async () => {
    const { store, core, ids } = await inboxWith(['Old import']);
    const [id] = ids as [string];
    await repeatStored(core, id, 'FREQ=FORTNIGHTLY');
    await store.idle();
    await selectTasks(store, [id]);
    await store.runKey('R');
    const [note] = rows(store);
    expect(note).toEqual([`(${repeatShown(await readTask(core, id), DEFAULT_WORKDAYS)?.label})`, '']);
    expect(note?.[0]).toBe('(Repeat can’t be read)');
  });

  it('[UI-102] [CMD-58] typed: the phrase it reads as, and the line saying what it would do; picked, it is set, with its toast', async () => {
    const { store, core, ids } = await inboxWith(['Water plants'], { task: { do_date: FIXTURE_TODAY } });
    const [id] = ids as [string];
    await selectTasks(store, [id]);
    await store.run('task.setRepeat');
    expect(rows(store, 'every 2 weeks on tue')).toEqual([
      ['Every 2 weeks on Tue', ''],
      ['Custom…', ''],
    ]);
    expect(shown(store).preview('every 2 weeks on tue')).toEqual({
      lines: ['Every 2 weeks on Tue · Tue 29 Sep, Tue 13 Oct, Tue 27 Oct', 'Do date moves to Tue 29 Sep'],
      muted: false,
    });
    expect(shown(store).preview('whenever')).toEqual({
      lines: ['Not a repeat: try “every mon” or Custom…'],
      muted: true,
    });
    expect(rows(store, 'whenever')).toEqual([['Custom…', '']]); // the builder, on it
    await store.onPick({ kind: 'repeat', phrase: 'every 2 weeks on tue' });
    await store.idle();
    expect(store.state.picker).toBeNull();
    expect(await readTask(core, id)).toMatchObject({ do_date: addDays(FIXTURE_TODAY, 2) });
    expect(store.state.toast?.message).toBe('Repeats every 2 weeks on Tue · do moved to Tue 29 Sep');
  });

  it('[UI-102] several tasks: the suggestions that name no day; Skip only while every one can be skipped', async () => {
    const { store, core, ids } = await inboxWith(['A', 'B'], { task: { do_date: FIXTURE_TODAY } });
    await repeatStored(core, ids[0] as string, 'FREQ=DAILY');
    await store.idle();
    await selectTasks(store, ids);
    await store.run('task.setRepeat');
    expect(shown(store).title).toBe('Repeat 2 tasks');
    expect(rows(store).map(([label]) => label)).toEqual([
      'Every day',
      'Every workday',
      'Every week',
      'Every month',
      'Every year',
      'Custom…',
      'Remove repeat',
    ]);
  });
});

describe('the repeat builder (ADR 204 decision 14)', () => {
  type Builder = Store['repeatBuilder'];
  const props = (b: Builder) => b.props()!;

  it('[UI-102] Custom… opens it in the picker’s place on what was typed; the controls and the phrase line write each other; Repeat sets it', async () => {
    const { store, core, ids } = await inboxWith(['Water plants'], { task: { do_date: FIXTURE_TODAY } });
    const [id] = ids as [string];
    await selectTasks(store, [id]);
    await store.run('task.setRepeat');
    expect(rows(store, 'every 2 weeks on tue').map(([label]) => label)).toEqual(['Every 2 weeks on Tue', 'Custom…']);
    await store.onPick({ kind: 'custom-repeat', phrase: 'every 2 weeks on tue' });
    expect(store.state.picker).toBeNull();
    const b = store.repeatBuilder;
    expect(props(b)).toMatchObject({
      title: 'Custom repeat for “Water plants”',
      text: 'every 2 weeks on Tue',
      controls: { interval: 2, freq: 'weekly', weekDays: ['TU'] },
      ready: true,
    });
    b.setControls({ ...props(b).controls, weekDays: ['TU', 'FR'] });
    expect(props(b).text).toBe('every 2 weeks on Tue and Fri');
    b.setControls({ ...props(b).controls, weekDays: [] });
    expect(props(b)).toMatchObject({
      text: 'every 2 weeks on Tue and Fri',
      problem: 'Pick at least one day.',
      ready: false,
    });
    b.setText('every month on the 31st');
    expect(props(b)).toMatchObject({ controls: { freq: 'monthly', monthDays: [31] }, problem: null, ready: true });
    expect(props(b).warnings.map((w) => w.text)).toEqual(['Months without a 31st are skipped.']);
    b.setText('whenever');
    expect(props(b)).toMatchObject({ ready: false, preview: { reads: false } });
    b.setText('every month on the last day');
    await b.submit();
    await store.idle();
    expect(store.state.repeatBuilder).toBeNull();
    expect(await readTask(core, id)).toMatchObject({ do_date: '2026-09-30' });
    expect(store.state.toast?.message).toBe('Repeats every month on the last day · do moved to Wed 30 Sep');
  });

  it('[UI-102] [CMD-28] Back returns to the picker', async () => {
    const { store, ids } = await inboxWith(['Water plants'], { task: { do_date: FIXTURE_TODAY } });
    await selectTasks(store, ids);
    await store.run('task.setRepeat');
    await store.onPick({ kind: 'custom-repeat', phrase: '' });
    expect(props(store.repeatBuilder).text).toBe('every Sun'); // the anchor's day
    store.repeatBuilder.back();
    expect(store.state.repeatBuilder).toBeNull();
    expect(shown(store).title).toBe('Repeat “Water plants”');
  });
});
