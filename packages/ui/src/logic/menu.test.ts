import { describe, expect, it } from 'vitest';
import { menuItemFor } from './menu';

describe('a menu item (R-159)', () => {
  it('[UI-50] [UI-61] is the command’s title and key from the registry, or a label the menu words its own way', () => {
    const registry = {
      titleOf: (id: string) => `Title of ${id}`,
      keyOf: (id: string) => (id === 'task.moveTo' ? 'M' : undefined),
    };
    expect(menuItemFor('task.moveTo', registry)).toEqual({
      id: 'task.moveTo',
      label: 'Title of task.moveTo',
      keys: 'M',
    });
    expect(menuItemFor('task.delete', registry, 'Delete 3 tasks', true)).toEqual({
      id: 'task.delete',
      label: 'Delete 3 tasks',
      separator: true,
    });
  });
});
