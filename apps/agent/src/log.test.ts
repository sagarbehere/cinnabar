import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { tempDir } from '../../../scripts/lib/temp-dir';
import { ANSWER_NOT_KEPT_LINE } from '@cinnabar/core/agent';
import { StorageWriteError } from '@cinnabar/storage/adapter';
import { coreLogger, createAgentLog, LOG_UNWRITABLE_TEXT, runnerReport } from './log';

const AT = '2026-12-07T10:00:00.000Z';
function folder(): string {
  const dir = tempDir('agent-log');
  onTestFinished(() => dir[Symbol.dispose]());
  return dir.path;
}

describe('[AGENT-34] the diagnostic lines', () => {
  it('[AGENT-34] are a time, the words and the data as JSON, in a file only the user can read', () => {
    const path = join(folder(), 'agent.log');
    const log = createAgentLog(path, () => AT);
    log.warn('A repair failed.', { job: 'Repair the account' });
    log.info('No data.');
    expect(readFileSync(path, 'utf8')).toBe(
      '2026-12-07T10:00:00.000Z A repair failed. {"job":"Repair the account"}\n2026-12-07T10:00:00.000Z No data.\n',
    );
    expect(statSync(path).mode & 0o777).toBe(0o600);
  });

  it('[AGENT-34] past its size, the file is moved aside once, the one before it gone', () => {
    const dir = folder();
    const path = join(dir, 'agent.log');
    writeFileSync(join(dir, 'agent.log.1'), 'the oldest\n');
    const log = createAgentLog(path, () => AT, 100);
    for (let i = 0; i < 5; i++) log.info(`Line ${i} of a log long enough to pass its limit.`);
    expect(readdirSync(dir).sort()).toEqual(['agent.log', 'agent.log.1']);
    expect(readFileSync(join(dir, 'agent.log.1'), 'utf8')).not.toContain('the oldest');
    expect(readFileSync(path, 'utf8')).toContain('Line 4');
  });
});

describe('[AGENT-34] a log that can’t be written', () => {
  it('[AGENT-34] says so on standard error once, and again only after a line was written since', () => {
    const dir = folder();
    const into = join(dir, 'logs');
    const errors: string[] = [];
    const log = createAgentLog(
      join(into, 'agent.log'),
      () => AT,
      undefined,
      (line) => void errors.push(line),
    );
    log.warn('One.');
    log.warn('Two.'); // its folder is missing: one report for both
    expect(errors).toHaveLength(1);
    mkdirSync(into);
    log.warn('Three.');
    expect(readFileSync(join(into, 'agent.log'), 'utf8')).toBe(`${AT} Three.\n`);
    rmSync(into, { recursive: true });
    log.warn('Four.');
    expect(errors).toHaveLength(2);
    expect(errors.every((e) => e.includes(LOG_UNWRITABLE_TEXT))).toBe(true);
  });
});

describe('[AGENT-34] [SYNC-09] core’s warnings in the agent’s log', () => {
  it('[AGENT-34] keep neither their words nor their data, which may quote task text', () => {
    const path = join(folder(), 'agent.log');
    coreLogger(createAgentLog(path, () => AT)).warn('Moved “Pick up the cinnamon” to the Trash.', {
      title: 'cinnamon',
    });
    expect(readFileSync(path, 'utf8')).toBe(
      '2026-12-07T10:00:00.000Z Core reported a warning; its words aren’t kept, as they may quote task text.\n',
    );
  });

  it('[AGENT-27] [AGENT-20] the runner’s own lines keep their words, what they are about and the error’s kind, never its message', () => {
    const path = join(folder(), 'agent.log');
    const error = new StorageWriteError(new RangeError('disk full while writing “Pick up the cinnamon”'));
    runnerReport(createAgentLog(path, () => AT))({ line: ANSWER_NOT_KEPT_LINE, tool: 'update_task' }, error);
    const line = readFileSync(path, 'utf8');
    expect(line).toMatch(
      /^2026-12-07T10:00:00\.000Z The agent couldn’t keep a step’s answer for its retry\. \{"tool":"update_task","error":"StorageWriteError ← RangeError"\}\n$/,
    );
    expect(line).not.toContain('cinnamon');
  });
});
