// [CMD-15] The undo history's availability is followed by Vue: a computed that asks it is worked out again after each
// command recorded, undo and redo, with nothing else it reads changed (review of 2e42b08).
import { createDefaultRegistry } from '@cinnabar/core';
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
});
