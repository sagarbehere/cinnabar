// [CMD-15] The undo history as the app's views see it: core's stack, whose availability is read through a ref that core's
// change listener bumps (every change `version` counts, a failed undo or redo included, R-288), so whatever asks what is
// available (a menu's items, the palette) follows the history as it follows the rest of the state (review of 2e42b08).
// Core has no Vue; every getter of core's stack is tracked here (`undo-history.test.ts` checks that none is missed).
import { UndoStack } from '@cinnabar/core';
import { shallowRef, type ShallowRef } from 'vue';

export class TrackedUndoStack extends UndoStack {
  private readonly moved: ShallowRef<number>;

  constructor() {
    const moved = shallowRef(0);
    super({ changed: () => void moved.value++ });
    this.moved = moved;
  }

  private read(): void {
    void this.moved.value; // tracks the history's changes for whoever reads it
  }

  override get canUndo() {
    this.read();
    return super.canUndo;
  }
  override get canRedo() {
    this.read();
    return super.canRedo;
  }
  override get nextUndo() {
    this.read();
    return super.nextUndo;
  }
  override get nextRedo() {
    this.read();
    return super.nextRedo;
  }
  override get version() {
    this.read();
    return super.version;
  }
}
