// [UI-23] Setting sync up and joining (ADR 139, ADR 140): what joining checks first, and what it says.
import { describe, expect, it } from 'vitest';
import { heldTaskCount, joinPlan, joinReplacesText, normalizePhrase } from './account';
import { purgeTask } from './operations/trash';
import { deleteTaskTx, inTx } from './tasks';
import { createTestCore } from './testing';

/** Evolu's check, faked: twelve words that start with "a". */
const isPhrase = (p: string) => p.split(' ').length === 12 && p.split(' ').every((w) => w.startsWith('a'));
const words = 'able about above absent absorb abstract absurd abuse access accident account accuse';

describe('joining an account', () => {
  it('[UI-23] a typed phrase is kept in one form: lower case, one space between words', () => {
    expect(normalizePhrase('  Able  about\nABOVE\t absent ')).toBe('able about above absent');
  });

  it('[UI-23] joins a phrase Evolu accepts, typed in any case and spacing, through a relay that is one', () => {
    expect(joinPlan({ phrase: ` ${words.toUpperCase().replaceAll(' ', '  ')} `, relay: ' wss://sync.example.com ', current: 'other words' }, isPhrase))
      .toEqual({ phrase: words, relay: 'wss://sync.example.com' });
  });

  it('[UI-23] refuses words that aren’t a phrase, this device’s own account, or a relay that isn’t one, before anything opens', () => {
    expect(() => joinPlan({ phrase: 'able about', relay: 'wss://sync.example.com', current: 'x' }, isPhrase)).toThrow('That isn’t a recovery phrase');
    expect(() => joinPlan({ phrase: words, relay: 'wss://sync.example.com', current: words.toUpperCase() }, isPhrase)).toThrow('This device already uses that account.');
    expect(() => joinPlan({ phrase: words, relay: 'ws://sync.example.com', current: 'x' }, isPhrase)).toThrow('needs wss://');
  });

  it('[UI-23] counts the tasks joining would replace: in the list and the Trash, not those gone for good', async () => {
    const t = createTestCore();
    expect(await heldTaskCount(t.ctx)).toBe(0);
    await t.task({ title: 'Kept' });
    const trashed = await t.task({ title: 'In the Trash' });
    const gone = await t.task({ title: 'Gone' });
    await inTx(t.ctx, (tx) => deleteTaskTx(tx, t.ctx, trashed));
    await inTx(t.ctx, (tx) => deleteTaskTx(tx, t.ctx, gone));
    await inTx(t.ctx, (tx) => purgeTask(tx, t.ctx, { id: gone }));
    expect(await heldTaskCount(t.ctx)).toBe(2);
  });

  it('[UI-23] says how many tasks joining replaces', () => {
    expect(joinReplacesText(1)).toBe('This device holds 1 task. Joining replaces it with that account’s. Export it first to keep a copy.');
    expect(joinReplacesText(12)).toBe('This device holds 12 tasks. Joining replaces them with that account’s. Export them first to keep a copy.');
  });
});
