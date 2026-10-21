import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { describe, expect, it } from 'vitest';
import { COLLAPSED, setCollapsed } from './local-state';
import { readLocal } from './local-value';

describe('collapsed rows, kept on this device (ADR 167)', () => {
  it('[DATA-13] a collapse or an expand changes that task alone, so what another window kept stays', async () => {
    const local = createMemoryLocalState({ collapsed: ['a'] }); // another window collapsed a
    await setCollapsed(local, 'b', true);
    expect(await readLocal(local, COLLAPSED)).toEqual(['a', 'b']);
    await setCollapsed(local, 'a', false);
    expect(await readLocal(local, COLLAPSED)).toEqual(['b']);
  });

  it('[DATA-13] writes nothing when the list as kept already says so; one that doesn’t read starts empty', async () => {
    const local = createMemoryLocalState({ collapsed: ['a'] });
    let writes = 0;
    local.onChange(() => (writes += 1));
    await setCollapsed(local, 'a', true);
    await setCollapsed(local, 'b', false);
    expect(writes).toBe(0);
    const unreadable = createMemoryLocalState({ collapsed: 'a' });
    await setCollapsed(unreadable, 'b', true);
    expect(await readLocal(unreadable, COLLAPSED)).toEqual(['b']);
  });
});
