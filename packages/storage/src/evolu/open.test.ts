import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { openEvoluNode } from './node';

describe('opening Evolu', () => {
  it('[UI-73] says whether the data lasts once the database closes: not in memory, yes in a file', async () => {
    const inMemory = await openEvoluNode({ appName: 'lasting-memory', relays: [], dir: tmpdir(), memoryOnly: true });
    onTestFinished(inMemory.dispose);
    expect(inMemory.lastingStorage).toBe(false);
    const inFile = await openEvoluNode({ appName: 'lasting-file', relays: [], dir: mkdtempSync(join(tmpdir(), 'lasting-')) });
    onTestFinished(inFile.dispose);
    expect(inFile.lastingStorage).toBe(true);
  });
});
