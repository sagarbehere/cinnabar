// [AGENT-34] ADR 250 decision 24: the agent's diagnostic lines, in `agent.log` in its folder, readable only by its user.
// A line is its time, its words (code words, never task text: [SYNC-09]) and its data as JSON, which its callers keep to
// names, kinds and counts. Past 10 MB the file is moved aside once, so the log never grows without end.
import { systemClock } from '@cinnabar/core';
import type { RunnerReport } from '@cinnabar/core/agent';
import { failureKind } from '@cinnabar/storage/failure-words';
import { appendFileSync, renameSync, statSync } from 'node:fs';

/** [AGENT-34] The size past which the log is moved aside (`agent.log.1`, the one before it gone). */
const LOG_MAX_BYTES = 10 * 1024 * 1024;

/** [AGENT-34] One diagnostic line: its time (ISO 8601), its words, its data as JSON. */
const diagnosticLine = (at: string, message: string, data?: unknown): string =>
  `${at} ${message}${data === undefined ? '' : ` ${JSON.stringify(data)}`}`;

/**
 * [AGENT-34] The agent's diagnostic log at `path`, which core's logger and the service's recorder write to. A line that
 * can't be written (a disk full, the folder gone) never throws into what it reports, which may be a call already done:
 * the failure goes to standard error, once until a line is written again, by its kind alone.
 */
export function createAgentLog(
  path: string,
  now: () => string = systemClock.now,
  maxBytes = LOG_MAX_BYTES,
  stderr: (line: string) => void = (line) => void process.stderr.write(line),
) {
  let failing = false;
  const write = (message: string, data?: unknown) => {
    try {
      const size = statSync(path, { throwIfNoEntry: false })?.size ?? 0;
      if (size > maxBytes) renameSync(path, `${path}.1`);
      appendFileSync(path, `${diagnosticLine(now(), message, data)}\n`, { mode: 0o600 });
      failing = false;
    } catch (error) {
      if (!failing) stderr(`${diagnosticLine(now(), LOG_UNWRITABLE_TEXT, { error: failureKind(error) })}\n`);
      failing = true;
    }
  };
  return { warn: write, info: write };
}

/** [AGENT-34] What standard error says when the diagnostic log can't be written. */
export const LOG_UNWRITABLE_TEXT = 'The agent’s diagnostic log can’t be written; lines are lost until it can.';

/**
 * [AGENT-34] [SYNC-09] The logger the agent gives core: core's warnings may quote task text (a repair names the task it
 * moved, a property's key), so their words and data are never kept, only that one came. Core's runner reports its own
 * lines through `runnerReport` instead ([AGENT-20], [AGENT-27]).
 */
export const coreLogger = (log: {
  warn: (message: string, data?: unknown) => void;
}): {
  warn: (message: string, data?: unknown) => void;
} => ({
  warn: () => log.warn('Core reported a warning; its words aren’t kept, as they may quote task text.'),
});

/**
 * [AGENT-20] [AGENT-27] [SYNC-09] Where the agent's runner reports its own lines (a job failed, an answer not kept): in
 * their words, which are code words, with what they are about and the error's kind, never its message.
 */
export const runnerReport =
  (log: { warn: (message: string, data?: unknown) => void }): RunnerReport =>
  ({ line, ...about }, error) =>
    log.warn(line, { ...about, error: failureKind(error) });
