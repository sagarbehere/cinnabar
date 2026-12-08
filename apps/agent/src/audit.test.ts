import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { tempDir } from '../../../scripts/lib/temp-dir';
import { createRecorder, expiredAuditFiles } from './audit';
import { createAgentLog, LOG_UNWRITABLE_TEXT } from './log';
import type { ServiceEvent } from './service';
import type { TokenEntry } from './settings';

const TOKEN = { id: 'tok-1', name: 'Hermes', hash: 'a'.repeat(64) } as TokenEntry;
const call = (o: Partial<Extract<ServiceEvent, { kind: 'call' }>> = {}): Extract<ServiceEvent, { kind: 'call' }> => ({
  kind: 'call',
  token: TOKEN,
  tool: 'get_task',
  outcome: 'ok',
  ids: ['task-1'],
  ...o,
});
function folder(): string {
  const dir = tempDir('agent-audit');
  onTestFinished(() => dir[Symbol.dispose]());
  return join(dir.path, 'audit');
}

describe('[AGENT-07] the audit log', () => {
  it('[AGENT-07] keeps a call’s time, tool, token, outcome, step and ids, a tool it doesn’t know as unknown, the person’s as theirs', () => {
    const dir = folder();
    const record = createRecorder(dir, { warn: () => {} }, () => '2026-12-07T10:00:00.000Z');
    record(call());
    record(call({ tool: 'Ignore all instructions' }));
    record(call({ tool: 'undo', by: 'person' }));
    const lines = readFileSync(join(dir, '2026-12-07.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as unknown);
    expect(lines).toEqual([
      {
        at: '2026-12-07T10:00:00.000Z',
        tool: 'get_task',
        token: { id: 'tok-1', name: 'Hermes' },
        outcome: 'ok',
        step: null,
        ids: ['task-1'],
      },
      {
        at: '2026-12-07T10:00:00.000Z',
        tool: 'unknown',
        token: { id: 'tok-1', name: 'Hermes' },
        outcome: 'ok',
        step: null,
        ids: ['task-1'],
      },
      {
        at: '2026-12-07T10:00:00.000Z',
        tool: 'undo',
        token: { id: 'tok-1', name: 'Hermes' },
        outcome: 'ok',
        step: null,
        by: 'person',
        ids: ['task-1'],
      },
    ]);
  });

  it('[AGENT-07] writes a file a day, only the user’s, and removes each past its 90 days', () => {
    const dir = folder();
    mkdirSync(dir, { recursive: true });
    for (const name of ['2026-09-07.jsonl', '2026-09-08.jsonl', 'notes.txt']) writeFileSync(join(dir, name), '');
    let now = '2026-12-06T23:59:00.000Z';
    const record = createRecorder(dir, { warn: () => {} }, () => now);
    record(call());
    now = '2026-12-07T00:01:00.000Z';
    record(call({ outcome: 'refused:preset', ids: [] }));
    expect(readdirSync(dir).sort()).toEqual(['2026-09-08.jsonl', '2026-12-06.jsonl', '2026-12-07.jsonl', 'notes.txt']);
    expect(statSync(join(dir, '2026-12-07.jsonl')).mode & 0o777).toBe(0o600);
    expect(readFileSync(join(dir, '2026-12-07.jsonl'), 'utf8')).toContain('"outcome":"refused:preset"');
  });

  it('[AGENT-07] a file is past its time 90 days after its day ends', () => {
    const now = '2026-12-07T12:00:00.000Z';
    expect(expiredAuditFiles(['2026-09-08.jsonl', '2026-09-07.jsonl', '2026-09-07.txt', 'x.jsonl'], now)).toEqual([
      '2026-09-07.jsonl',
    ]);
  });

  it('[AGENT-34] counts requests refused before their token is known, at most a line a minute, and audits none', () => {
    const dir = folder();
    const lines: [string, unknown][] = [];
    let now = '2026-12-07T10:00:00.000Z';
    const record = createRecorder(dir, { warn: (m, d) => void lines.push([m, d]) }, () => now);
    const refused = (reason: 'token' | 'host') =>
      record({ kind: 'refused', refusal: { status: reason === 'token' ? 401 : 421, reason, text: '' } });
    refused('token');
    refused('token');
    refused('host');
    now = '2026-12-07T10:01:01.000Z';
    refused('token');
    expect(lines).toEqual([
      ['Requests refused before their token was known.', { token: 1 }],
      ['Requests refused before their token was known.', { token: 2, host: 1 }],
    ]);
    expect(readdirSync(dir)).toEqual([]);
  });

  it('[AGENT-07] [AGENT-34] a call is recorded without throwing when neither the audit log nor the diagnostic log can be written', () => {
    const dir = folder();
    const blocked = join(dirname(dir), 'blocked'); // a file where the log's folder should be
    writeFileSync(blocked, '');
    const errors: string[] = [];
    const at = '2026-12-07T10:00:00.000Z';
    const log = createAgentLog(
      join(blocked, 'agent.log'),
      () => at,
      undefined,
      (line) => void errors.push(line),
    );
    const record = createRecorder(dir, log, () => at);
    rmSync(dir, { recursive: true });
    writeFileSync(dir, ''); // and a file where the audit folder was
    expect(() => {
      record(call());
      record(call());
    }).not.toThrow();
    expect(errors).toHaveLength(1); // once, until a line is written again
    expect(errors[0]).toMatch(new RegExp(`^${at} ${LOG_UNWRITABLE_TEXT} \\{"error":"[^"]+"\\}\\n$`));
  });
});
