// [AGENT-34] ADR 250 decision 24: the agent's diagnostic lines, in `agent.log` in its folder, readable only by its user.
// A line is its time, its words (code words, never task text: [SYNC-09]) and its data as JSON, which its callers keep to
// names, kinds and counts. Past 10 MB the file is moved aside once, so the log never grows without end.
import { systemClock } from '@cinnabar/core';
import { appendFileSync, renameSync, statSync } from 'node:fs';

/** [AGENT-34] The size past which the log is moved aside (`agent.log.1`, the one before it gone). */
const LOG_MAX_BYTES = 10 * 1024 * 1024;

/** [AGENT-34] One diagnostic line: its time (ISO 8601), its words, its data as JSON. */
const diagnosticLine = (at: string, message: string, data?: unknown): string =>
  `${at} ${message}${data === undefined ? '' : ` ${JSON.stringify(data)}`}`;

/** [AGENT-34] The agent's diagnostic log at `path`, which core's logger and the service's recorder write to. */
export function createAgentLog(path: string, now: () => string = systemClock.now, maxBytes = LOG_MAX_BYTES) {
  const write = (message: string, data?: unknown) => {
    const size = statSync(path, { throwIfNoEntry: false })?.size ?? 0;
    if (size > maxBytes) renameSync(path, `${path}.1`);
    appendFileSync(path, `${diagnosticLine(now(), message, data)}\n`, { mode: 0o600 });
  };
  return { warn: write, info: write };
}

/**
 * [AGENT-34] [SYNC-09] The logger the agent gives core: core's warnings may quote task text (a repair names the task it
 * moved, a property's key), so their words and data are never kept, only that one came. Core's runner reports a failed
 * job by its name through `jobFailed` instead ([AGENT-20]).
 */
export const coreLogger = (log: {
  warn: (message: string, data?: unknown) => void;
}): {
  warn: (message: string, data?: unknown) => void;
} => ({
  warn: () => log.warn('Core reported a warning; its words aren’t kept, as they may quote task text.'),
});
