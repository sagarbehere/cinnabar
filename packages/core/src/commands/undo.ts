// Command-level undo/redo: a local stack of change sets, never synced ([CMD-15]–[CMD-17]).
import type { CoreContext } from '../context';
import type { ChangeSet } from '../tx';
import { keptSummary, reapply, revert, type RedoOutcome, type UndoneRow, type UndoOutcome } from '../undo-rows';

export interface UndoEntry {
  label: string;
  set: ChangeSet;
}

/** An undone step: the rows the undo put back, each with what it wrote there, which redo must find ([CMD-17]). */
interface RedoEntry {
  label: string;
  rows: readonly UndoneRow[];
}

/** [CMD-46] What an undo or redo did: whether it put back anything, and what it kept because it changed since. */
export interface StepResult {
  label: string;
  applied: boolean;
  kept: { tasks: number; other: boolean } | null;
}

/** [CMD-46] What an undo or redo of the step `label` did, from its outcome: the app's history and the agent's `undo` read it. */
export const resultOf = (label: string, out: UndoOutcome | RedoOutcome): StepResult => ({
  label,
  applied: out.applied.rows.length > 0,
  kept: out.kept.length ? keptSummary(out.kept) : null,
});

/** How many steps the history keeps; the oldest goes first. */
export const UNDO_DEPTH = 200;

export interface UndoStackOptions {
  /** How many steps it keeps (`UNDO_DEPTH`). */
  limit?: number;
  /** Called after every change `version` counts: the one way to follow the history (the app's views, `undo-history.ts`). */
  changed?: () => void;
}

export class UndoStack {
  private done: UndoEntry[] = [];
  private undone: RedoEntry[] = [];
  private changes = 0;
  private readonly limit: number;
  private readonly changed: (() => void) | undefined;

  constructor(o: UndoStackOptions = {}) {
    this.limit = o.limit ?? UNDO_DEPTH;
    this.changed = o.changed;
  }

  private count(): void {
    this.changes++;
    this.changed?.();
  }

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
   * Counts every recorded command, undo and redo, also an undo or redo whose write failed (its step is off the
   * stack): compare it before and after a command to know whether it changed data. (Comparing `nextUndo` doesn't
   * work: two "Set do date" in a row have the same label.)
   */
  get version(): number {
    return this.changes;
  }

  /**
   * Records a completed command. A new command clears the redo stack ([CMD-17]). Returns its handle (the entry itself,
   * ADR 204 decision 22), or none for a step that wrote nothing and so isn't recorded.
   */
  push(entry: UndoEntry): UndoEntry | undefined {
    if (entry.set.forward.length === 0) return undefined;
    this.done.push(entry);
    if (this.done.length > this.limit) this.done.shift();
    this.undone = [];
    this.count();
    return entry;
  }

  /** [CMD-33] ADR 204 decision 22: whether the step `handle` names is still in the history (not undone, not dropped off its end). */
  has(handle: UndoEntry): boolean {
    return this.done.includes(handle);
  }

  /**
   * [CMD-33] ADR 204 decision 25: takes back the step `handle` names, wherever it is in the history, as an undo of it
   * would ([CMD-15]: rows changed since are kept), and removes it, the redo stack cleared; a step no longer in the
   * history is left alone (undefined).
   */
  async takeBack(core: CoreContext, handle: UndoEntry): Promise<StepResult | undefined> {
    const at = this.done.indexOf(handle);
    if (at < 0) return undefined;
    this.done.splice(at, 1);
    this.undone = [];
    try {
      return resultOf(handle.label, await revert(core, handle.set));
    } finally {
      this.count(); // also when the write failed: the step is off the stack (R-288)
    }
  }

  /**
   * Reverts the last command as one transaction ([CMD-16]), except the rows that changed since
   * ([CMD-15]). The redo entry holds only what was put back; a step that put back nothing leaves
   * the stack ([CMD-46]).
   */
  async undo(core: CoreContext): Promise<StepResult | undefined> {
    const entry = this.done.pop();
    if (!entry) return undefined;
    try {
      const out = await revert(core, entry.set);
      if (out.undone.length) this.undone.push({ label: entry.label, rows: out.undone });
      return resultOf(entry.label, out);
    } finally {
      this.count(); // also when the write failed: the step is off the stack (R-288)
    }
  }

  /** Re-applies the last undone command ([CMD-17]), except the rows that changed since the undo. */
  async redo(core: CoreContext): Promise<StepResult | undefined> {
    const entry = this.undone.pop();
    if (!entry) return undefined;
    try {
      const out = await reapply(core, entry.rows);
      if (out.applied.rows.length) this.done.push({ label: entry.label, set: out.applied });
      return resultOf(entry.label, out);
    } finally {
      this.count(); // also when the write failed (R-288)
    }
  }
}
