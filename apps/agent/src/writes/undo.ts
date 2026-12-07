// [AGENT-28] ADR 250 decision 9: `undo`, the agent's ⌘Z: takes back the token's own last steps through core's runner,
// each in the app's words, or with `dry_run` lists the steps a call would reach.
import { UNDO_LINES_TEXT, UNDO_PREVIEW_TEXT, type UndoResult } from '@cinnabar/core/agent';
import { z } from 'zod';
import { answerOf } from '../answer';
import { agentTool } from '../definition';
import type { ToolAnswer } from '../service';
import { agentTokenOf, refusalAnswer, REQUEST_ID_INPUT, stepAnswer, writeHints, type WriteTool } from './write-tool';

const input = z.strictObject({
  n: z.number().int().min(1).optional().describe('How many of this token’s last steps to take back: 1 unless given.'),
  dry_run: z.boolean().optional().describe('List the steps the call would reach, writing nothing.'),
  ...REQUEST_ID_INPUT,
});

const output = z.object({
  lines: z.array(z.string()).describe('A line per step reached, in the app’s words; none for a dry run.'),
  steps: z
    .array(z.object({ label: z.string().nullable(), kind: z.enum(['step', 'newer', 'unreadable']) }))
    .describe('For a dry run: the steps it would reach, newest first; else none.'),
  again: z.boolean().describe('Whether this is a retry’s answer, kept from the first call.'),
});

/** [AGENT-28] An undo call's result as the tool answers it. */
export function undoAnswer(r: UndoResult): ToolAnswer {
  if (r.kind === 'refused') return refusalAnswer(r);
  if (r.kind === 'preview')
    return { result: answerOf([UNDO_PREVIEW_TEXT], { lines: [], steps: r.steps, again: false }) };
  if (r.kind === 'undone') return { result: answerOf([UNDO_LINES_TEXT], { lines: r.lines, steps: [], again: false }) };
  const kept = r.answer.kind === 'answer' ? z.object({ lines: z.array(z.string()) }).safeParse(r.answer.value) : null;
  if (!kept?.success) return stepAnswer(r); // an answer it can't read: "already done", as any step's
  return { result: answerOf([UNDO_LINES_TEXT], { lines: kept.data.lines, steps: [], again: true }) };
}

export const UNDO: WriteTool<typeof input> = {
  definition: {
    tool: agentTool('undo'),
    title: 'Undo',
    description:
      'Take back this token’s own last step, or its last n, newest first, as the app’s ⌘Z does: only what is still as the step left it, so what the person or another device changed since stays (the answer says what was kept). Steps are kept for 24 hours. Use dry_run to see what it would reach.',
    input,
    output,
    hints: writeHints(true),
  },
  write: async (args, { token, runner }) =>
    undoAnswer(
      await runner.undo(
        agentTokenOf(token),
        { ...(args.request_id === undefined ? {} : { requestId: args.request_id }) },
        {
          ...(args.n === undefined ? {} : { n: args.n }),
          ...(args.dry_run === undefined ? {} : { dryRun: args.dry_run }),
        },
      ),
    ),
};
