// Command-level undo/redo: a local stack of change sets, never synced ([CMD-15]–[CMD-17]).
import type { CoreContext } from '../context';
import { reapply, revert, type ChangeSet } from '../tx';

export interface UndoEntry {
  label: string;
  set: ChangeSet;
}

export class UndoStack {
  private done: UndoEntry[] = [];
  private undone: UndoEntry[] = [];
  private changes = 0;

  constructor(private readonly limit = 200) {}

  get canUndo() {
    return this.done.length > 0;
  }
  get canRedo() {
    return this.undone.length > 0;
  }
  get nextUndo(): string | undefined {
    return this.done.at(-1)?.label;
  }
  get nextRedo(): string | undefined {
    return this.undone.at(-1)?.label;
  }
  /**
   * Counts every recorded command, undo and redo: compare it before and after a command to know
   * whether it changed data. (Comparing `nextUndo` doesn't work: two "Set do date" in a row have
   * the same label.)
   */
  get version(): number {
    return this.changes;
  }

  /** Records a completed command. A new command clears the redo stack ([CMD-17]). */
  push(entry: UndoEntry): void {
    if (entry.set.forward.length === 0) return;
    this.changes++;
    this.done.push(entry);
    if (this.done.length > this.limit) this.done.shift();
    this.undone = [];
  }

  /** Reverts the last command as one transaction ([CMD-16]). */
  async undo(core: CoreContext): Promise<UndoEntry | undefined> {
    const entry = this.done.pop();
    if (!entry) return undefined;
    await revert(core, entry.set);
    this.changes++;
    this.undone.push(entry);
    return entry;
  }

  /** Re-applies the last undone command ([CMD-17]). */
  async redo(core: CoreContext): Promise<UndoEntry | undefined> {
    const entry = this.undone.pop();
    if (!entry) return undefined;
    await reapply(core, entry.set);
    this.changes++;
    this.done.push(entry);
    return entry;
  }
}
