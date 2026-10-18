import { describe, expect, it } from 'vitest';
import type { ArgsOf, CommandId } from './args';
import { createDefaultRegistry } from './defaults';
import type { CommandContext } from './registry';

// ADR 138: a command's arguments are typed by its id, at every call (decision 1, 4).
describe('command arguments', () => {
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
    // @ts-expect-error task.setPriority takes no key: it acts on P's property (review F5)
    call('task.setPriority', { key: 'energy', value: 'High' });
    // @ts-expect-error task.setProperty needs the key
    call('task.setProperty', { value: 3 });
    expect(typeof call('task.setNotes', { notes: 'x' })).toBe('function');
    expect(typeof call('task.delete')).toBe('function'); // a key or the palette runs it without
  });

  it('text becomes an id only through the registry, which refuses one no command has; the palette, one it doesn’t offer', () => {
    const r = createDefaultRegistry();
    expect(r.idOf('task.delete')).toBe('task.delete');
    expect(() => r.idOf('task.nope')).toThrow('Unknown command "task.nope".');
    expect(r.paletteIdOf('task.delete')).toBe('task.delete');
    expect(() => r.paletteIdOf('task.setNotes')).toThrow('The palette has no command "task.setNotes".');
  });
});
