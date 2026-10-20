import { describe, expect, it } from 'vitest';
import type { ArgsFor, ArgsOf, CommandId } from './args';
import { createDefaultRegistry } from './defaults';
import type { Add } from './kit';
import type { CommandContext } from './registry';

// ADR 138: a command's arguments are typed by its id, at every call (decision 1, 4).
describe('command arguments', () => {
  it('a command is registered with the arguments its entry names: `run` taking others doesn’t compile (review F3, F6)', () => {
    const added: string[] = [];
    const add: Add = (c) => void added.push(c.id);
    // @ts-expect-error task.setNotes's entry is { notes }, not { note }
    add({ id: 'task.setNotes', title: 'Edit notes', palette: false, run: async (_ctx, args: { note: number }) => void args });
    // @ts-expect-error a command that needs its arguments has no key (a key passes none)
    add({ id: 'task.setNotes', title: 'Edit notes', palette: false, keys: [{ keys: 'N' }], run: async () => {} });
    expect(added).toEqual(['task.setNotes', 'task.setNotes']); // run all the same: the types are the check
  });

  it('an id no command has, or arguments of the wrong shape, don’t compile; a command that runs without may leave them out', () => {
    const r = createDefaultRegistry();
    const call = <K extends CommandId>(id: K, ...args: ArgsOf<K>) => () => r.run(id, {} as CommandContext, ...args); // built, never run
    // @ts-expect-error no command has this id
    call('task.nope');
    // @ts-expect-error task.setNotes takes { notes }
    call('task.setNotes', { note: 'x' });
    // @ts-expect-error task.setNotes can't run without its arguments
    call('task.setNotes');
    const either = 'task.delete' as 'task.delete' | 'task.setNotes'; // a variable naming one of two commands
    // @ts-expect-error one of them needs its arguments, so they can't be left out (a union isn't split, review F1)
    call(either);
    const property = 'task.setProperty' as 'task.setPriority' | 'task.setProperty';
    // @ts-expect-error two commands whose arguments differ can't share them: a key P's command doesn't take (review F1)
    call(property, { key: 'energy', value: 'High' });
    const date = 'task.setDueDate' as 'task.setDoDate' | 'task.setDueDate'; // commands alike may share them
    expect(typeof call(date, { date: '2026-10-18' })).toBe('function');
    const bare = 'task.delete' as 'task.delete' | 'tag.show'; // a key's or a menu's command: none, never another's
    expect(typeof call(bare)).toBe('function');
    // @ts-expect-error and not one command's arguments for another
    call(bare, { tag: 'home' });
    const then = <K extends CommandId>(_id: K, _args: ArgsFor<K>) => undefined; // `runThen`'s and `runNow`'s arguments (review F2)
    // @ts-expect-error the same for a call that passes them as a value
    then(bare, { tag: 'home' });
    then(date, { date: null });
    // @ts-expect-error task.setPriority takes no key: it acts on P's property (review F5)
    call('task.setPriority', { key: 'energy', value: 'High' });
    // @ts-expect-error task.setProperty needs the property's id
    call('task.setProperty', { value: 3 });
    // @ts-expect-error task.setProperty names the property by id, never by key (ADR 125 decision 5, R-127)
    call('task.setProperty', { key: 'estimate', value: 3 });
    expect(typeof call('task.setNotes', { notes: 'x' })).toBe('function');
    expect(typeof call('task.delete')).toBe('function'); // a key or the palette runs it without
  });

  it('the palette’s pick becomes an id only through the registry, which refuses a command the palette doesn’t offer', () => {
    const r = createDefaultRegistry();
    expect(r.paletteIdOf('task.delete')).toBe('task.delete');
    expect(() => r.paletteIdOf('task.nope')).toThrow('The palette has no command "task.nope".');
    expect(() => r.paletteIdOf('task.setNotes')).toThrow('The palette has no command "task.setNotes".');
  });
});
