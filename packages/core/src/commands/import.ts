// The `data.import` command's work: one undo step ([EXP-07], ADR 063), labelled with what came in
// ([EXP-06]); its `imported` event says so even when nothing changed (a merge with nothing newer).
import { importProblem, importToastText, type ImportResult } from '../export';
import { importData } from '../operations/import';
import type { Tx } from '../tx';
import type { RunContext } from './registry';
import { undoable } from './undoable';

export async function runImport(ctx: RunContext, { file, mode }: { file: unknown; mode: 'empty' | 'merge' }): Promise<void> {
  let result: ImportResult | undefined;
  const work = async (tx: Tx) => void (result = await importData(tx, ctx.core, { file, mode }));
  await undoable(ctx, () => importToastText(result as ImportResult), work).catch((e: unknown) => Promise.reject(importProblem(e)));
  ctx.notify({ type: 'imported', ...(result as ImportResult) });
}
