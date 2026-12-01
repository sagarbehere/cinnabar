// [UI-23] Setting sync up and joining (ADR 139, ADR 140): what joining checks first, and what it says.
import { describe, expect, it } from 'vitest';
import {
  accountSize,
  heldTaskCount,
  joinFields,
  joinPlan,
  joinReplacesText,
  joinText,
  normalizePhrase,
  readJoinText,
} from './account';
import { purgeTask } from './operations/trash';
import { inTx } from './tx';
import { deleteTaskTx } from './trash';
import { createTestCore } from './testing';

/** Evolu's check, faked: twelve words that start with "a". */
const isPhrase = (p: string) => p.split(' ').length === 12 && p.split(' ').every((w) => w.startsWith('a'));
const words = 'able about above absent absorb abstract absurd abuse access accident account accuse';

describe('joining an account', () => {
  it('[UI-23] a typed phrase is kept in one form: lower case, one space between words', () => {
    expect(normalizePhrase('  Able  about\nABOVE\t absent ')).toBe('able about above absent');
  });

  it('[UI-23] joins a phrase Evolu accepts, typed in any case and spacing, through a relay that is one', () => {
    expect(
      joinPlan(
        {
          phrase: ` ${words.toUpperCase().replaceAll(' ', '  ')} `,
          relay: ' wss://sync.example.com ',
          current: 'other words',
        },
        isPhrase,
      ),
    ).toEqual({ phrase: words, relay: 'wss://sync.example.com' });
  });

  it('[UI-23] refuses words that aren’t a phrase, this device’s own account, or a relay that isn’t one, before anything opens', () => {
    expect(() => joinPlan({ phrase: 'able about', relay: 'wss://sync.example.com', current: 'x' }, isPhrase)).toThrow(
      'That isn’t a recovery phrase',
    );
    expect(() =>
      joinPlan({ phrase: words, relay: 'wss://sync.example.com', current: words.toUpperCase() }, isPhrase),
    ).toThrow('This device already uses that account.');
    expect(() => joinPlan({ phrase: words, relay: 'ws://sync.example.com', current: 'x' }, isPhrase)).toThrow(
      'needs wss://',
    );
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

  it('[UI-113] the account’s size for the diagnostic log: its live tasks, how many done, its views (ADR 243 decision 13)', async () => {
    const t = createTestCore();
    const views = (await accountSize(t.ctx)).views;
    await t.task({ title: 'Open' });
    await t.task({ title: 'Done', status: 'done' });
    const trashed = await t.task({ title: 'In the Trash' });
    await inTx(t.ctx, (tx) => deleteTaskTx(tx, t.ctx, trashed));
    expect(await accountSize(t.ctx)).toEqual({ tasks: 2, done: 1, views });
  });

  it('[UI-23] says how many tasks joining replaces', () => {
    expect(joinReplacesText(1)).toBe(
      'This device holds 1 task. Joining replaces it with that account’s. Export it first to keep a copy.',
    );
    expect(joinReplacesText(12)).toBe(
      'This device holds 12 tasks. Joining replaces them with that account’s. Export them first to keep a copy.',
    );
  });
});

describe('the text an Add a device code holds (ADR 146)', () => {
  it('[UI-80] holds the phrase and the relay in the app’s own form, and reads back as both', () => {
    const text = joinText(` ${words.toUpperCase()} `, 'wss://sync.example.com/relay');
    expect(text).toBe(
      `cinnabar-join:1?relay=wss%3A%2F%2Fsync.example.com%2Frelay&phrase=${words.replaceAll(' ', '+')}`,
    );
    expect(readJoinText(`  ${text}\n`)).toEqual({ phrase: words, relay: 'wss://sync.example.com/relay' });
  });

  it('[UI-80] any other text isn’t one: a phrase, a link, another version, or one missing a part', () => {
    for (const other of [
      words,
      'https://example.com/?relay=x&phrase=y',
      'cinnabar-join:2?relay=x&phrase=y',
      'cinnabar-join:1?relay=wss%3A%2F%2Fx',
      'cinnabar-join:1?phrase=a+b',
    ]) {
      expect(readJoinText(other)).toBeNull();
    }
  });

  it('[UI-23] a code’s text pasted into either Join field fills both, its words and its relay; typing stays as typed (the owner, 2026-11-02)', () => {
    const code = joinText(words, 'wss://sync.example.com');
    expect(joinFields({ phrase: code, relay: 'wss://typed.example.com' }, 'phrase')).toEqual({
      phrase: words,
      relay: 'wss://sync.example.com',
    });
    expect(joinFields({ phrase: '', relay: code }, 'relay')).toEqual({
      phrase: words,
      relay: 'wss://sync.example.com',
    });
    expect(joinFields({ phrase: 'apple ban', relay: 'wss://sync.exa' }, 'relay')).toEqual({
      phrase: 'apple ban',
      relay: 'wss://sync.exa',
    });
  });

  it('[UI-23] [UI-80] joining takes a code’s text in the phrase field, with its relay in place of the field’s', () => {
    expect(
      joinPlan({ phrase: joinText(words, 'wss://sync.example.com'), relay: '', current: 'other words' }, isPhrase),
    ).toEqual({ phrase: words, relay: 'wss://sync.example.com' });
    expect(() =>
      joinPlan(
        { phrase: joinText(words, 'ws://sync.example.com'), relay: 'wss://ok.example.com', current: 'x' },
        isPhrase,
      ),
    ).toThrow('needs wss://');
  });
});
