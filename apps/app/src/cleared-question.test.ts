import { clearedStorageText } from '@cinnabar/core';
import { describe, expect, it } from 'vitest';
import type { ClearedPhrase } from './account-key';
import { createClearedQuestion } from './cleared-question';

/** A cleared phrase as `devicePhrases` finds it, its forgetting counted. */
function cleared(relay: string | null, forget: () => Promise<void> = async () => {}) {
  const forgot: number[] = [];
  const found: ClearedPhrase = {
    kind: 'cleared',
    phrase: 'words',
    mark: { relay },
    os: 'iOS',
    forget: () => (forgot.push(1), forget()),
  };
  return { found, forgot };
}

describe('the cleared storage’s question (ADR 211)', () => {
  it('[UI-111] asks with the screen’s words; *Open my account again* answers the phrase reopened through the mark’s relay, and the question goes', async () => {
    const q = createClearedQuestion();
    const { found, forgot } = cleared('wss://relay.example');
    const answered = q.ask(found);
    expect(q.shown.value?.text).toBe(clearedStorageText('iOS', { relay: 'wss://relay.example' }));
    q.shown.value?.reopen?.();
    await expect(answered).resolves.toEqual({ kind: 'reopened', phrase: 'words', relay: 'wss://relay.example' });
    expect([q.shown.value, forgot]).toEqual([null, []]);
  });

  it('[UI-111] with no relay in the mark it offers only a new account, which answers a first launch', async () => {
    const q = createClearedQuestion();
    const answered = q.ask(cleared(null).found);
    expect(q.shown.value?.reopen).toBeNull();
    q.shown.value?.startOver();
    await expect(answered).resolves.toEqual({ kind: 'none' });
  });

  it('[UI-111] *Start a new account* forgets the phrase and the mark, then answers a first launch; a second click runs nothing', async () => {
    const q = createClearedQuestion();
    const { found, forgot } = cleared('wss://relay.example');
    const answered = q.ask(found);
    const { startOver, reopen } = q.shown.value as { startOver: () => void; reopen: () => void };
    startOver();
    expect(q.shown.value).toBeNull(); // gone at the click, before the forgetting ends
    startOver(); // the same button clicked again, from the screen as it was drawn
    reopen(); // or the other one
    await expect(answered).resolves.toEqual({ kind: 'none' });
    expect(forgot).toEqual([1]);
  });

  it('[UI-111] a forgetting that fails stops the start with its error', async () => {
    const q = createClearedQuestion();
    const answered = q.ask(cleared('wss://relay.example', () => Promise.reject(new Error('Keychain refused'))).found);
    q.shown.value?.startOver();
    await expect(answered).rejects.toThrow('Keychain refused');
  });
});
