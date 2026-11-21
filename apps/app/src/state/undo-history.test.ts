// [CMD-15] The undo history's availability is followed by Vue: a computed that asks it is worked out again after each
// command recorded, undo and redo, with nothing else it reads changed (review of 2e42b08); core's listener says when (R-288).
import { createDefaultRegistry, UndoStack } from '@cinnabar/core';
import { commandContext, createTestCore } from '@cinnabar/core/testing';
import { describe, expect, it } from 'vitest';
import { computed } from 'vue';
import { TrackedUndoStack } from './undo-history';

describe('the undo history as the views see it', () => {
  it('[CMD-15] [UI-24] whether there is something to undo or redo follows a command, an undo and a redo', async () => {
    const t = createTestCore();
    const undo = new TrackedUndoStack();
    const registry = createDefaultRegistry();
    const { ctx } = commandContext(t, { undo });
    const shown = computed(() => [undo.canUndo, undo.canRedo, undo.nextUndo ?? null]);
    expect(shown.value).toEqual([false, false, null]);
    await registry.run('task.new', ctx, { title: 'Plan trip' });
    expect(shown.value).toEqual([true, false, 'New task “Plan trip”']);
    await registry.run('edit.undo', ctx);
    expect(shown.value).toEqual([false, true, null]);
    await registry.run('edit.redo', ctx);
    expect(shown.value).toEqual([true, false, 'New task “Plan trip”']);
  });

  it('[CMD-15] an undo whose write fails has still taken its step off: what the views show follows that too', async () => {
    const t = createTestCore();
    const undo = new TrackedUndoStack();
    const registry = createDefaultRegistry();
    await registry.run('task.new', commandContext(t, { undo }).ctx, { title: 'Plan trip' });
    const shown = computed(() => undo.canUndo);
    expect(shown.value).toBe(true);
    const failing = {
      ...t.ctx,
      storage: {
        ...t.storage,
        mutate: async () => {
          throw new Error('disk full');
        },
      },
    };
    await expect(undo.undo(failing)).rejects.toThrow('disk full');
    expect(shown.value).toBe(false);
  });

  it('[CMD-15] every getter of core’s stack is tracked: one added there fails here until it is (R-288)', () => {
    const getters = (proto: object) =>
      Object.entries(Object.getOwnPropertyDescriptors(proto))
        .flatMap(([name, p]) => (p.get ? [name] : []))
        .sort();
    expect(getters(TrackedUndoStack.prototype)).toEqual(getters(UndoStack.prototype));
  });
});
