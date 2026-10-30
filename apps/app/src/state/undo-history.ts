// [CMD-15] The undo history as the app's views see it: core's stack, whose availability is read through a ref that each
// change bumps (a command recorded, an undo, a redo, also one that failed after taking its step off the stack), so
// whatever asks what is available (a menu's items, the palette) follows the history as it follows the rest of the state
// (review of 2e42b08). Core has no Vue.
import { UndoStack, type CoreContext, type StepResult, type UndoEntry } from '@cinnabar/core';
import { shallowRef } from 'vue';

export class TrackedUndoStack extends UndoStack {
  private readonly moved = shallowRef(0);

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

  override push(entry: UndoEntry): void {
    super.push(entry);
    this.moved.value++;
  }
  override async undo(core: CoreContext): Promise<StepResult | undefined> {
    try {
      return await super.undo(core);
    } finally {
      this.moved.value++; // also when it threw: core takes the step off before it writes (review F1 of d469aa0)
    }
  }
  override async redo(core: CoreContext): Promise<StepResult | undefined> {
    try {
      return await super.redo(core);
    } finally {
      this.moved.value++; // also when it threw: core takes the step off before it writes (review F1 of d469aa0)
    }
  }
}
