// Command-level undo/redo: a local stack of change sets, never synced ([CMD-15]–[CMD-17]).
import type { StorageAdapter } from '@cmtodo/storage/adapter';
import type { ChangeSet } from '../tx';

export interface UndoEntry {
  label: string;
  set: ChangeSet;
}

export class UndoStack {
  private done: UndoEntry[] = [];
  private undone: UndoEntry[] = [];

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

  /** Records a completed command. A new command clears the redo stack ([CMD-17]). */
  push(entry: UndoEntry): void {
    if (entry.set.forward.length === 0) return;
    this.done.push(entry);
    if (this.done.length > this.limit) this.done.shift();
    this.undone = [];
  }

  /** Reverts the last command as one transaction ([CMD-16]). */
  async undo(storage: StorageAdapter): Promise<UndoEntry | undefined> {
    const entry = this.done.pop();
    if (!entry) return undefined;
    await storage.mutate(entry.set.inverse);
    this.undone.push(entry);
    return entry;
  }

  async redo(storage: StorageAdapter): Promise<UndoEntry | undefined> {
    const entry = this.undone.pop();
    if (!entry) return undefined;
    await storage.mutate(entry.set.forward);
    this.done.push(entry);
    return entry;
  }
}
