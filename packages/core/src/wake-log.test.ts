import { describe, expect, it } from 'vitest';
import { APP_DISPLAY_NAME } from './app-info';
import { readWakeLog, syncSeconds, WAKE_LOG_LIMIT, wakeLine, type WakeEntry } from './wake-log';

/** An entry as the shell writes it (`background.rs`'s `append`): one JSON line. */
const shellLine = (entry: WakeEntry): string => JSON.stringify(entry);

const timeOf = (at: number) => `t${at}`;

describe('the wake log (ADR 208’s amendment)', () => {
  it('[UI-113] reads back what was written, oldest first, a line that isn’t an entry passed over', () => {
    const written: WakeEntry[] = [
      { at: 1, step: 'asked' },
      { at: 2, step: 'synced', detail: '3.1' },
    ];
    const text = [
      'not json',
      shellLine(written[0]!),
      '{"at":"2","step":"woken"}',
      '{"at":3,"step":"nonsense"}',
      shellLine(written[1]!),
      '',
    ].join('\n');
    expect(readWakeLog(text)).toEqual(written);
  });

  it('[UI-113] keeps only the last entries', () => {
    const text = Array.from({ length: WAKE_LOG_LIMIT + 5 }, (_, i) => shellLine({ at: i, step: 'asked' })).join('\n');
    expect(readWakeLog(text).map((e) => e.at)).toEqual(Array.from({ length: WAKE_LOG_LIMIT }, (_, i) => i + 5));
  });

  it('[UI-113] [UI-108] each step in words, with its time and detail', () => {
    expect([
      wakeLine({ at: 1, step: 'asked' }, timeOf),
      wakeLine({ at: 2, step: 'refused', detail: 'Background App Refresh is off' }, timeOf),
      wakeLine({ at: 3, step: 'woken' }, timeOf),
      wakeLine({ at: 4, step: 'synced', detail: syncSeconds(3140) }, timeOf),
      wakeLine({ at: 5, step: 'unsynced' }, timeOf),
      wakeLine({ at: 6, step: 'expired' }, timeOf),
    ]).toEqual([
      't1 · Asked iOS for a background wake',
      't2 · iOS refused a background wake: Background App Refresh is off',
      `t3 · iOS woke ${APP_DISPLAY_NAME} in the background`,
      't4 · Up to date with the relay after 3.1\u00a0s',
      't5 · Not up to date after 20\u00a0s',
      't6 · iOS ended the wake before it was done',
    ]);
  });
});
