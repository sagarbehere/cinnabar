// [AGENT-28] ADR 250 decision 9: `undo`, the agent's ⌘Z: takes back the token's own last steps through core's runner,
// each in the app's words, or with `dry_run` lists the steps a call would reach.
import {
  agentToolNamed,
  ALREADY_DONE,
  ANSWERED_AGAIN_TEXT,
  UNDO_LINES_TEXT,
  undoPreviewHeading,
  type KeptUndo,
  type UndoResult,
} from '@cinnabar/core/agent';
import { z } from 'zod';
import { answerOf } from '../answer';
import type { ToolAnswer } from '../service';
import {
  agentTokenOf,
  CHANGED_OUTPUT,
  changedIds,
  changedOutput,
  refusalAnswer,
  REQUEST_ID_INPUT,
  writeHints,
  type WriteTool,
} from './write-tool';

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
  changed: CHANGED_OUTPUT,
  again: z.boolean().describe('Whether this is a retry’s answer, kept from the first call.'),
});

/** [AGENT-28] An undo call's result as the tool answers it, with the ids its reverts wrote for the audit log. */
export function undoAnswer(r: UndoResult): ToolAnswer {
  if (r.kind === 'refused') return refusalAnswer(r);
  const none = changedOutput({ tasks: [], views: [] });
  if (r.kind === 'preview')
    return {
      result: answerOf([undoPreviewHeading(r.steps)], { lines: [], steps: r.steps, changed: none, again: false }),
    };
  if (r.kind === 'answered' && r.kept === null)
    // [AGENT-26] its answer can't be read: in undo's own shape
    return {
      result: answerOf([ANSWERED_AGAIN_TEXT, ALREADY_DONE], { lines: [], steps: [], changed: none, again: true }),
    };
  const { lines, changed } = r.kind === 'answered' ? (r.kept as KeptUndo) : r;
  const again = r.kind === 'answered';
  return {
    result: answerOf(again ? [ANSWERED_AGAIN_TEXT, UNDO_LINES_TEXT] : [UNDO_LINES_TEXT], {
      lines,
      steps: [],
      changed: changedOutput(changed),
      again,
    }),
    ids: changedIds(changed),
  };
}

export const UNDO: WriteTool<typeof input> = {
  definition: {
    tool: agentToolNamed('undo'),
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
