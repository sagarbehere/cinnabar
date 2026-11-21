import { describe, expect, it } from 'vitest';
import { latestAnswer } from './latest-answer';

describe('the latest answer (R-468)', () => {
  it('[UI-68] an answer to an older question arriving after a newer one’s is dropped; each latest one is taken', async () => {
    const latest = latestAnswer<string>();
    const taken: string[] = [];
    let release = (_: string) => {};
    const slow = latest(
      () => new Promise<string>((r) => (release = r)),
      (a) => taken.push(a),
    );
    await latest(
      async () => 'new',
      (a) => taken.push(a),
    );
    release('old');
    await slow;
    expect(taken).toEqual(['new']);
    await latest(
      async () => 'next',
      (a) => taken.push(a),
    );
    expect(taken).toEqual(['new', 'next']);
  });
});
