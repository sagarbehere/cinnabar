// The `data.import` command's work: one undo step ([EXP-07], ADR 063), labelled with what came in
// ([EXP-06]); its `imported` event says so even when nothing changed (a merge with nothing newer).
import { importProblem, importToastText, type ImportResult } from '../export';
import { fileTaskCount, importData } from '../operations/import';
import { plural } from '../plural';
import type { Tx } from '../tx';
import type { RunContext, WorkingText } from './registry';
import { undoable } from './undoable';

export async function runImport(
  ctx: RunContext,
  { text, mode }: { text: string; mode: 'empty' | 'merge' },
): Promise<void> {
  let result: ImportResult | undefined;
  const work = async (tx: Tx) => void (result = await importData(tx, ctx.core, { text, mode }));
  await undoable(ctx, () => importToastText(result as ImportResult), work).catch((e: unknown) =>
    Promise.reject(importProblem(e)),
  );
  ctx.notify({ type: 'imported', ...(result as ImportResult) });
}

/** [EXP-10] ADR 182: what the dialog says while an import runs. */
export function importingText({ text }: { text: string }): WorkingText {
  const tasks = fileTaskCount(text);
  return {
    text: tasks === undefined ? 'Importing…' : `Importing ${plural(tasks, 'task', 'tasks')}…`,
    note: 'This can take a minute. Keep the app open.',
  };
}
