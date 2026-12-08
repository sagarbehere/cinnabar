// [AGENT-07] [AGENT-34] ADR 250 decision 24: what the service keeps of each request, without task text ([SYNC-09]). A call
// made with a token the installation holds goes to the audit log, one JSON line in a file a day, each kept 90 days; a
// request refused before its token is known is counted in the diagnostic lines instead, at most a line a minute, as
// anyone can send one; a request the service couldn't answer is a diagnostic line by its error's kind.
import { instantMs, systemClock } from '@cinnabar/core';
import { isIsoDate } from '@cinnabar/filter';
import { AGENT_TOOLS, DAY_MS } from '@cinnabar/core/agent';
import { appendFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { failureKind } from '@cinnabar/storage/failure-words';
import type { AccessRefusal } from './access';
import type { ServiceEvent } from './service';

/** [AGENT-07] How long a day's audit file is kept. */
const AUDIT_KEEP_DAYS = 90;
/** [AGENT-34] How often requests refused before their token is known are reported, at most. */
const REFUSALS_EVERY_MS = 60_000;

/** [AGENT-07] A tool's name as the log keeps it: one of the agent's tools, or `unknown` (a client names it). */
const toolName = (name: string) => (AGENT_TOOLS.some((t) => t.name === name) ? name : 'unknown');

/** [AGENT-07] The most ids a record lists: past them it counts the rest, so an allowed large step is still one short line. */
const AUDIT_IDS_MAX = 100;

/** [AGENT-07] A call as the audit log keeps it: one JSON line. */
function auditLine(event: Extract<ServiceEvent, { kind: 'call' }>, at: string): string {
  return JSON.stringify({
    at,
    tool: toolName(event.tool),
    token: { id: event.token.id, name: event.token.name },
    outcome: event.outcome,
    step: event.step ?? null,
    ...(event.by ? { by: event.by } : {}),
    ids: event.ids.slice(0, AUDIT_IDS_MAX),
    ...(event.ids.length > AUDIT_IDS_MAX ? { more_ids: event.ids.length - AUDIT_IDS_MAX } : {}),
  });
}

/** [AGENT-07] A day's audit file: `YYYY-MM-DD.jsonl` (UTC). */
const fileOfDay = (at: string) => `${at.slice(0, 10)}.jsonl`;

/** [AGENT-07] The audit files kept 90 days past the end of their day at `now`, by name; a file of another name is not the log's. */
export function expiredAuditFiles(names: readonly string[], now: string): string[] {
  return names.filter((name) => {
    const day = name.endsWith('.jsonl') ? name.slice(0, -'.jsonl'.length) : '';
    return isIsoDate(day) && instantMs(now) - (instantMs(`${day}T00:00:00.000Z`) + DAY_MS) > AUDIT_KEEP_DAYS * DAY_MS;
  });
}

/** Where diagnostic lines go: a line's words are code words, its data no task text. */
interface DiagnosticLog {
  warn: (message: string, data?: unknown) => void;
}

/**
 * [AGENT-34] Counts requests refused before their token is known, by reason, and reports them at most once a minute:
 * the first at once, the rest with the next one past the minute.
 */
function refusalCounter(log: DiagnosticLog, now: () => string): (refusal: AccessRefusal) => void {
  const counts = new Map<string, number>();
  let reportedAt = -Infinity;
  return (refusal) => {
    counts.set(refusal.reason, (counts.get(refusal.reason) ?? 0) + 1);
    const at = instantMs(now());
    if (at - reportedAt < REFUSALS_EVERY_MS) return;
    reportedAt = at;
    log.warn('Requests refused before their token was known.', Object.fromEntries(counts));
    counts.clear();
  };
}

/**
 * [AGENT-07] [AGENT-34] The service's recorder: each call to the day's audit file in `dir` (made only its user's), every
 * other event to the diagnostic lines. Past-their-time audit files are removed when it is made and with each new day.
 */
export function createRecorder(dir: string, log: DiagnosticLog, now: () => string = systemClock.now) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  let day = '';
  const refused = refusalCounter(log, now);
  const prune = () => {
    for (const name of expiredAuditFiles(readdirSync(dir), now())) rmSync(join(dir, name), { force: true });
  };
  return (event: ServiceEvent): void => {
    if (event.kind === 'refused') return refused(event.refusal);
    if (event.kind === 'failed') return log.warn('A request couldn’t be answered.', { error: event.error });
    const at = now();
    try {
      if (fileOfDay(at) !== day) {
        day = fileOfDay(at);
        prune();
      }
      appendFileSync(join(dir, day), `${auditLine(event, at)}\n`, { mode: 0o600 });
    } catch (error) {
      // reported, never thrown: the call it records is done, and answering it an error would have it done again
      log.warn('A call couldn’t be written to the audit log.', { error: failureKind(error) });
    }
  };
}
