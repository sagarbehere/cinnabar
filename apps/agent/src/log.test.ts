import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { tempDir } from '../../../scripts/lib/temp-dir';
import { coreLogger, createAgentLog } from './log';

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
});
